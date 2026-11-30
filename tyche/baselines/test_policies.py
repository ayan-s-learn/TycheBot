import numpy as np
import pytest

from tyche.baselines.policies import MaxDamage, Random, damage_vs_active
from tyche.transport.record import KIND_MOVE, KIND_PREVIEW, KIND_SWITCH, RECORD


def record(kind, legal, own=None, opp_active=2):
    """A hand-built record: `legal` actions, and own[i][j][k] as the calc of own mon i's move j against opposing k."""
    r = np.zeros(1, RECORD)
    r["kind"] = kind
    r["mask"][0, legal] = 1
    if kind != KIND_PREVIEW:
        r["active"][0, 0] = 1
        r["active"][0, 6 + opp_active] = 1
    for (i, j, k), v in (own or {}).items():
        r["calcs"][0, 0, i, j, k] = v
    return r


PLAIN = [0, 3, 6, 9]
CASES = {
    # The highest calc against the opposing active (k = 2), not against the others.
    "highest": (record(KIND_MOVE, PLAIN, {(0, 0, 2): 0.3, (0, 1, 2): 0.6, (0, 2, 2): 0.5, (0, 3, 0): 1.5}), 3),
    "tie to lowest": (record(KIND_MOVE, PLAIN, {(0, 1, 2): 0.6, (0, 3, 2): 0.6}), 3),
    "mega when legal": (record(KIND_MOVE, PLAIN + [1, 4, 7, 10], {(0, 1, 2): 0.6}), 4),
    "no z-move": (record(KIND_MOVE, PLAIN + [2], {(0, 0, 2): 0.9, (0, 1, 2): 0.4}), 0),
    # Move 1 is disabled but its Z-Move isn't: the next best plain move.
    "disabled, z legal": (record(KIND_MOVE, [2, 3, 6], {(0, 0, 2): 0.9, (0, 2, 2): 0.4}), 6),
    "all zero: first legal": (record(KIND_MOVE, [3, 6, 13, 14]), 3),
    # A locked move: action 0 only, while calc slot 0 is the first base move's.
    "shrunk list": (record(KIND_MOVE, [0], {(0, 2, 2): 1.0}), 0),
    "no voluntary switch": (record(KIND_MOVE, PLAIN + [13, 14], {(1, 0, 2): 2.0}), 0),
    # Bench mons 1 and 2 tie at 0.7, mon 5 is masked.
    "forced switch": (record(KIND_SWITCH, [13, 14, 16], {(1, 0, 2): 0.2, (1, 1, 2): 0.7, (2, 3, 2): 0.7, (4, 0, 2): 0.3,
                                                         (5, 0, 2): 1.9, (1, 0, 0): 2.0}), 13),
    "forced switch, all zero": (record(KIND_SWITCH, [15, 17]), 15),
    "team preview": (record(KIND_PREVIEW, list(range(12, 18)), {(3, 0, 2): 1.0}), 12),
}


@pytest.mark.parametrize("name", CASES)
def test_max_damage_rules(name):
    rec, want = CASES[name]
    assert MaxDamage().act(rec).tolist() == [want]


def test_max_damage_batched_rows_are_independent():
    recs = np.concatenate([rec for rec, _ in CASES.values()])
    assert MaxDamage().act(recs).tolist() == [want for _, want in CASES.values()]


def test_damage_vs_active_reads_the_opposing_active_column():
    rec = record(KIND_MOVE, PLAIN, {(3, 1, 2): 0.5, (3, 1, 0): 0.9}, opp_active=2)
    dmg = damage_vs_active(rec)
    assert dmg.shape == (1, 6, 4) and dmg[0, 3, 1] == pytest.approx(0.5) and dmg.sum() == pytest.approx(0.5)
    rec = record(KIND_PREVIEW, list(range(12, 18)), {(3, 1, 2): 0.5})
    assert damage_vs_active(rec).sum() == 0  # no active mon at Team Preview


def random_records(n, rng):
    """Records shaped like the worker's: a move decision has a plain move, a forced switch has a switch."""
    recs = np.zeros(n, RECORD)
    recs["kind"] = rng.integers(0, 3, n)
    recs["mask"] = rng.random((n, 18)) < 0.4
    recs["calcs"] = rng.random(recs["calcs"].shape) * (rng.random(recs["calcs"].shape) < 0.5)
    recs["active"][np.arange(n), 6 + rng.integers(0, 6, n)] = 1
    for r in recs:
        if r["kind"] == KIND_PREVIEW:
            r["mask"][:] = 0
            r["mask"][12:] = 1
        elif r["kind"] == KIND_MOVE:
            r["mask"][3 * rng.integers(0, 4)] = 1
        else:
            r["mask"][:12] = 0
            r["mask"][12 + rng.integers(0, 6)] = 1
    return recs


@pytest.mark.parametrize("policy", [MaxDamage(), Random(0)], ids=["max-damage", "random"])
def test_never_a_masked_action(policy):
    recs = random_records(5000, np.random.default_rng(1))
    actions = policy.act(recs)
    assert recs["mask"][np.arange(len(recs)), actions].all()
    move = recs["kind"] == KIND_MOVE
    if isinstance(policy, MaxDamage):
        assert (actions[move] < 12).all() and (actions[move] % 3 != 2).all()  # no voluntary switch, no Z-Move


def test_random_is_uniform_over_legal_actions():
    recs = record(KIND_MOVE, [0, 3, 13])
    counts = np.bincount(Random(0).act(np.repeat(recs, 30000)), minlength=18)
    assert counts[[0, 3, 13]].sum() == 30000 and counts[[0, 3, 13]].min() > 9500
