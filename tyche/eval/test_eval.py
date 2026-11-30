import numpy as np

from tyche.eval import run
from tyche.eval.group import load_pool
from tyche.transport.workers import ROOT

POOL = load_pool(ROOT / run.POOL)


def test_schedule_is_fixed_by_seed_and_pair():
    pairs = run.schedule(POOL, 0, 40)
    assert pairs == run.schedule(POOL, 0, 40)
    assert pairs[:10] == run.schedule(POOL, 0, 10)  # pair k doesn't depend on how many are played
    assert pairs != run.schedule(POOL, 1, 40)
    assert len({p["seed"] for p in pairs}) == 40
    assert len(POOL) == 40  # v1's training teams, without the 10 held out
    # Shares are contiguous and cover every pair once, whatever the worker count.
    for workers in (1, 3, 7):
        shares = run.split(pairs, workers)
        assert [p for s in shares for p in s] == pairs


def test_a_pair_is_one_game_twice_with_the_agents_swapped():
    share = run.schedule(POOL, 0, 5)
    games = run.games_of(share, POOL)
    assert len(games) == 10
    for m, p in enumerate(share):
        assert games[2 * m] == games[2 * m + 1] == {"seed": p["seed"], "teams": [POOL[i]["team"] for i in p["teams"]]}
        assert (run.a_side(2 * m), run.a_side(2 * m + 1)) == (0, 1)


class FirstLegal:
    """Takes the lowest legal action, and keeps every record it sees."""

    def __init__(self, name, seen):
        self.name, self.seen = name, seen

    def act(self, records):
        self.seen.append((self.name, records.copy()))
        return records["mask"].argmax(1)


def test_played_pairs_share_seed_and_teams_with_the_agents_swapped(monkeypatch):
    seen = []
    monkeypatch.setattr(run, "load", lambda spec, hello, seed: FirstLegal(spec, seen))
    out = run.play("a", "b", pairs=4, workers=1, battles=4)
    assert out["games"] == 8 and [p["pair"] for p in out["pairList"]] == [0, 1, 2, 3]
    for name, seat in (("a", 0), ("b", 1)):
        r = np.concatenate([r for n, r in seen if n == name])
        r = r[r["game"] < 8]
        assert (r["side"] == (r["game"] + seat) % 2).all()
    # Both agents play alike, so with the same seed and teams a pair's two games are one game played twice:
    # each seat's records match, game id aside, and the seat that wins the first wins the second.
    records = np.concatenate([r for _, r in seen])
    fields = [f for f in records.dtype.names if f != "game"]
    for m in range(4):
        for side in (0, 1):
            first, second = (records[(records["game"] == g) & (records["side"] == side)] for g in (2 * m, 2 * m + 1))
            assert len(first) == len(second) > 1
            assert all(first[f].tobytes() == second[f].tobytes() for f in fields)
    for p in out["pairList"]:
        assert [g["aSide"] for g in p["games"]] == [0, 1]
        assert p["outcome"] == "split" or {g["result"] for g in p["games"]} <= {"tie", "cutoff"}
        assert p["games"][0]["turns"] == p["games"][1]["turns"]


def test_max_damage_plays_real_records_and_reruns_play_the_same_games():
    out = run.play("max-damage", "random", pairs=4, workers=2, battles=4)
    again = run.play("max-damage", "random", pairs=4, workers=2, battles=4)
    assert out["invalid"] == 0
    assert [(p["seed"], p["teams"]) for p in out["pairList"]] == [(p["seed"], p["teams"]) for p in again["pairList"]]
    assert out["pairList"] == again["pairList"]  # and the same outcomes: actions follow from the seed too
    assert sum(out["pairOutcomes"].values()) == 4
    assert out["win"] + out["loss"] + out["tie"] + out["cutoff"] == 8
    # Credited to the right agent: max-damage won 986 of 1,000 against random (T14, Result).
    assert out["win"] >= 6 and out["seats"]["p1"]["win"] + out["seats"]["p2"]["win"] == out["win"]


def test_result_is_from_a_side():
    def e(winner, truncated=0):
        return {"winner": winner, "truncated": truncated}

    assert [run.result(e(0), 0), run.result(e(1), 0), run.result(e(0), 1), run.result(e(1), 1)] == ["win", "loss", "loss", "win"]
    assert (run.result(e(-1), 0), run.result(e(-1, 1), 1)) == ("tie", "cutoff")
