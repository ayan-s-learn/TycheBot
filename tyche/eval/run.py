"""The eval runner: agent A against agent B in duplicate pairs (plan.md, Evaluation: Pairings).

A pair is two games with the same battle seed and the same team in each seat; A holds p1 in the first and p2 in the
second, so each agent plays both teams and both seats, each team from its own seat. Pair k's seed and teams follow from (--seed, k), drawn
uniformly from the pool's training teams, so the game list doesn't depend on the worker count. Worker w plays its
share of the pairs as games 0, 1, 2, ... of a fixed schedule (worker/skeleton/main.ts, `games`), A in seat g % 2 of
game g. docs/areas/eval.md documents the output.

Usage: python -m tyche.eval.run --a <policy> --b <policy> --out <file.json> [--pairs 500] [--workers 10] [--seed 0]
Policies (tyche/baselines/policies.py, load): random, max-damage, skeleton:<net.pt>.
"""

import argparse
import json
import sys

import numpy as np

from tyche.baselines.policies import Random, load
from tyche.eval.group import Group, int_seed, load_pool, seed_of
from tyche.skeleton.eval import wilson
from tyche.transport.workers import ROOT

POOL = "data/pool/v1/teams.jsonl"


def schedule(pool, seed, pairs):
    """Pair k: its battle seed and the pool indices of the p1 and p2 teams, each seat drawn independently (D4)."""
    out = []
    for k in range(pairs):
        rng = np.random.default_rng(int_seed("eval-teams", seed, k))
        out.append({"pair": k, "seed": seed_of("eval", seed, k), "teams": rng.integers(len(pool), size=2).tolist()})
    return out


def split(pairs, workers):
    """Each worker's share of the pairs, in contiguous blocks."""
    n = len(pairs)
    return [pairs[w * n // workers : (w + 1) * n // workers] for w in range(workers)]


def games_of(share, pool):
    """A worker's game list: each pair's seed and teams twice in a row, as games 2m and 2m + 1."""
    return [{"seed": p["seed"], "teams": [pool[i]["team"] for i in p["teams"]]} for p in share for _ in (0, 1)]


def a_side(game):
    """The seat A holds in a worker's game: p1 (0) in the first game of each pair, p2 (1) in the second."""
    return game % 2


def result(e, a_side):
    """Game `e` (an ENDED row) from A's side: win, loss, tie, or cutoff (truncated at the turn cap)."""
    if e["truncated"]:
        return "cutoff"
    return "tie" if e["winner"] < 0 else "win" if e["winner"] == a_side else "loss"


def play(a_spec, b_spec, *, pairs=500, workers=10, battles=32, seed=0, pool=POOL, turn_cap=300, node="node"):
    teams = load_pool(ROOT / pool)
    shares = split(schedule(teams, seed, pairs), workers)
    configs = [
        {"battles": battles, "seed": f"eval-{seed}", "pool": str(ROOT / pool), "turnCap": turn_cap, "games": games_of(s, teams)}
        for s in shares
    ]
    n_games = 2 * pairs
    ended = {}  # (worker, game) -> ENDED row
    with Group(configs, node) as ws:
        a = load(a_spec, ws.hello, int_seed("agent", seed, "a"))
        b = load(b_spec, ws.hello, int_seed("agent", seed, "b"))
        # On main's Env a worker draws pool games once its schedule is done (main.ts); they get random actions.
        extra = Random(int_seed("agent", seed, "extra"))
        hello = ws.hello
        while True:
            batches = ws.gather()
            for bt in batches:
                for e in bt.ended:
                    if e["game"] < 2 * len(shares[bt.worker]):
                        ended[(bt.worker, int(e["game"]))] = e
            if len(ended) == n_games:
                break
            records = np.concatenate([bt.records for bt in batches])
            worker = np.concatenate([np.full(len(bt.records), bt.worker) for bt in batches])
            scheduled = records["game"] < 2 * np.array([len(s) for s in shares])[worker]
            is_a = scheduled & (records["side"] == a_side(records["game"]))
            actions = np.zeros(len(records), np.int64)
            for policy, rows in ((a, is_a), (b, scheduled & ~is_a), (extra, ~scheduled)):
                if rows.any():
                    actions[rows] = policy.act(records[rows])
            at = 0
            for bt in batches:
                ws.send(bt.worker, actions[at : at + len(bt.records)])
                at += len(bt.records)
        stats = ws.stop()
    return summarize(a_spec, b_spec, shares, teams, ended, stats, hello,
                     {"pairs": pairs, "workers": workers, "battles": battles, "seed": seed, "pool": pool, "turnCap": turn_cap})


def summarize(a_spec, b_spec, shares, teams, ended, stats, hello, args):
    pair_list = []
    for w, share in enumerate(shares):
        for m, p in enumerate(share):
            games = []
            for g in (2 * m, 2 * m + 1):
                e = ended[(w, g)]
                games.append({"aSide": a_side(g), "result": result(e, a_side(g)), "turns": int(e["turns"])})
            wins = sum(g["result"] == "win" for g in games)
            losses = sum(g["result"] == "loss" for g in games)
            outcome = {(2, 0): "wonBoth", (1, 1): "split", (0, 2): "lostBoth"}.get((wins, losses), "other")
            pair_list.append({"pair": p["pair"], "seed": p["seed"], "teams": [teams[i]["id"] for i in p["teams"]],
                              "worker": w, "outcome": outcome, "games": games})
    pair_list.sort(key=lambda p: p["pair"])
    games = [g for p in pair_list for g in p["games"]]

    def tally(gs):
        n = len(gs)
        out = {"games": n, **{r: sum(g["result"] == r for g in gs) for r in ("win", "loss", "tie", "cutoff")}}
        out["winRate"] = out["win"] / n
        return out

    total = tally(games)
    return {
        "a": a_spec, "b": b_spec, **args,
        "pin": hello["pin"], "vocab": hello["vocab"]["hash"], "record": hello["layout"]["version"],
        **total, "ci95": wilson(total["win"], total["games"]),
        "seats": {f"p{s + 1}": tally([g for g in games if g["aSide"] == s]) for s in (0, 1)},
        "pairOutcomes": {o: sum(p["outcome"] == o for p in pair_list) for o in ("wonBoth", "split", "lostBoth", "other")},
        "meanTurns": float(np.mean([g["turns"] for g in games])),
        # Over every game the workers played, scheduled or not.
        "invalid": sum(s["counts"]["invalid"] for s in stats),
        "unavailable": sum(s["counts"]["unavailable"] for s in stats),
        "pairList": pair_list,
    }


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--a", required=True)
    p.add_argument("--b", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--pairs", type=int, default=500)
    p.add_argument("--workers", type=int, default=10)
    p.add_argument("--battles", type=int, default=32)
    p.add_argument("--seed", type=int, default=0)
    p.add_argument("--pool", default=POOL)
    p.add_argument("--turn-cap", type=int, default=300)
    args = p.parse_args()
    out = play(args.a, args.b, pairs=args.pairs, workers=args.workers, battles=args.battles, seed=args.seed,
               pool=args.pool, turn_cap=args.turn_cap)
    with open(args.out, "w") as f:
        json.dump(out, f, indent=1)
    summary = {k: v for k, v in out.items() if k != "pairList"}
    json.dump(summary, sys.stdout, indent=1)
    print()


if __name__ == "__main__":
    main()
