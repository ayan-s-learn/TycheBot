"""The sampled mask check (plan.md, Phase 1 exit: Action masks). Workers run with `maskCheck` (worker/skeleton/main.ts),
so before applying any action they try each of the 18 actions of every decision on a copy of the battle with
strictChoices (worker/eval/probe.ts), and count legal actions the mask leaves out, masked-in actions the sim rejects as
[Invalid choice], and the request kinds seen.

Sources, each played until at least --requests decisions have been checked:
- random: v1's training teams, uniform random actions;
- skeleton: v1's training teams, T09's checkpoint on both sides;
- trap, eject: random actions on pools built for kinds v1 rarely or never produces (tyche/eval/teams/, written by
  tasks/T14-eval-baselines/make-teams.ts): maybeTrapped, and the forced switch while the player's switch is queued.
  Eject's games are cut off at turn 30: each Eject Pack goes off once, mostly in the first turns.

Every source's counts follow from --seed, so a rerun gives the same ones. docs/areas/eval.md documents the output.

Usage: python -m tyche.eval.maskcheck --out <file.json> [--requests 10000] [--workers 10] [--seed 0] [--checkpoint <net.pt>]
"""

import argparse
import json
import sys

import numpy as np

from tyche.baselines.policies import load
from tyche.eval.group import Group, int_seed
from tyche.transport.workers import ROOT

V1 = "data/pool/v1/teams.jsonl"
CHECKPOINT = "tasks/T09-skeleton/runs/train-0/net.pt"
SAMPLED = ("random", "skeleton")
MIN_KIND = 100  # fewer than this many of a kind in the sampled sources: covered by the purpose-built ones, if at all
EXAMPLES = 20


def check(name, pool, policy, turn_cap, *, requests, workers, battles, seed, node="node"):
    config = {"battles": battles, "seed": f"maskcheck-{seed}-{name}", "pool": str(ROOT / pool), "turnCap": turn_cap,
              "maskCheck": True}
    sent = 0
    with Group([config] * workers, node) as ws:
        agent = load(policy, ws.hello, int_seed("maskcheck", seed, name))
        while True:
            batches = ws.gather()
            records = np.concatenate([b.records for b in batches])
            sent += len(records)  # each was checked before the worker sent it
            if sent >= requests:
                break
            actions = agent.act(records)
            at = 0
            for b in batches:
                ws.send(b.worker, actions[at : at + len(b.records)])
                at += len(b.records)
        stats = ws.stop()
    reports = [s["maskCheck"] for s in stats]
    out = {"pool": pool, "policy": policy, "turnCap": turn_cap}
    for key in ("requests", "probes", "maskedIn", "legal", "unavailable"):
        out[key] = sum(r[key] for r in reports)
    for key in ("kinds", "failures"):
        out[key] = {k: sum(r[key][k] for r in reports) for k in reports[0][key]}
    # The workers' own [Invalid choice] count: choices the policy made that the sim rejected.
    out["invalidChoices"] = sum(s["counts"]["invalid"] for s in stats)
    out["games"] = sum(s["counts"]["games"] for s in stats)
    out["examples"] = [e for r in reports for e in r["examples"]][:EXAMPLES]
    assert out["requests"] == sent
    return out


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--out", required=True)
    p.add_argument("--requests", type=int, default=10_000)
    p.add_argument("--workers", type=int, default=10)
    # Few battles per worker, so most games are played to the end before the sample is full: probing, not the
    # sim, sets the pace.
    p.add_argument("--battles", type=int, default=4)
    p.add_argument("--seed", type=int, default=0)
    p.add_argument("--checkpoint", default=CHECKPOINT)
    args = p.parse_args()
    sources = {  # pool, policy, turn cap
        "random": (V1, "random", 300),
        "skeleton": (V1, f"skeleton:{args.checkpoint}", 300),
        "trap": ("tyche/eval/teams/trap.jsonl", "random", 300),
        "eject": ("tyche/eval/teams/eject.jsonl", "random", 30),
    }
    results = {
        name: check(name, *source, requests=args.requests, workers=args.workers, battles=args.battles, seed=args.seed)
        for name, source in sources.items()
    }
    kinds = results["random"]["kinds"]
    sampled = {k: sum(results[s]["kinds"][k] for s in SAMPLED) for k in kinds}
    out = {
        "args": vars(args),
        "pass": all(r["failures"]["maskedOut"] == 0 for r in results.values()),
        "failures": {f: sum(r["failures"][f] for r in results.values()) for f in results["random"]["failures"]},
        "kinds": {k: {"sampled": sampled[k], **{s: results[s]["kinds"][k] for s in sources if s not in SAMPLED}} for k in kinds},
        "rare": [k for k in kinds if sampled[k] < MIN_KIND],
        "sources": results,
    }
    with open(args.out, "w") as f:
        json.dump(out, f, indent=1)
    json.dump({k: v for k, v in out.items() if k != "sources"}, sys.stdout, indent=1)
    print()
    if not out["pass"]:
        sys.exit("mask check failed: a legal action was masked out")


if __name__ == "__main__":
    main()
