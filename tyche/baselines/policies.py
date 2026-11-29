"""Policies the eval runner (tyche/eval/run.py), and later the learner's league, play: each maps a batch of records
(record version 1, tyche/transport/record.py) to one legal action per record. docs/areas/eval.md has the rules.

A policy has `act(records) -> int array`. Ones that draw at random hold their own generator, seeded when made, so a
run that sends them the same batches gets the same actions."""

from typing import Protocol

import numpy as np
import torch

from tyche.skeleton.net import Net, random_policy, tensors
from tyche.transport.record import KIND_MOVE, KIND_SWITCH

SWITCH = 12


class Policy(Protocol):
    def act(self, records: np.ndarray) -> np.ndarray: ...


class Random:
    """Uniform over the legal actions."""

    def __init__(self, seed):
        self.rng = np.random.default_rng(seed)

    def act(self, records):
        return random_policy(records["mask"], self.rng)


def damage_vs_active(records):
    """[b, 6, 4]: own mon i's move j against the opposing active, as the record's calcs give it (0 with none active).

    It weights the calcs' defender axis by the `active` flags, so it doesn't depend on the opposing mons' order.
    Version 2 has the same `calcs` and `active` fields, in its own order (docs/areas/env-workers.md); untested there."""
    return (records["calcs"][:, 0] * records["active"][:, None, None, 6:]).sum(-1)


class MaxDamage:
    """The highest calc against the opposing active, from the record's calcs. Record version 1's calcs use the
    opponents' true sets, so on version 1 this sees what the player isn't shown (D7).

    - Move decision: the own active's (mon 0) legal move with the highest calc, Mega Evolving when that is legal.
      No Z-Moves, which the calcs don't cover. Ties, and all calcs 0, go to the lowest index; when the move list
      shrinks (a locked move, Recharge, Struggle), action 0 is the only legal move.
    - Forced switch: the bench mon whose best move has the highest calc. Ties to the lowest index.
    - Team Preview: leads with team slot 1. It never switches voluntarily."""

    def act(self, records):
        mask = records["mask"].astype(bool)
        dmg = damage_vs_active(records)
        rows = np.arange(len(records))
        j = np.where(mask[:, 0:12:3], dmg[:, 0], -np.inf).argmax(1)
        move = 3 * j + mask[rows, 3 * j + 1]
        switch = SWITCH + np.where(mask[:, SWITCH:], dmg.max(-1), -np.inf).argmax(1)
        kind = records["kind"]
        return np.where(kind == KIND_MOVE, move, np.where(kind == KIND_SWITCH, switch, SWITCH))


class Skeleton:
    """A T09 checkpoint (tyche/skeleton/train.py), sampling from its policy as T09's eval did."""

    def __init__(self, path, seed):
        ckpt = torch.load(path)
        self.vocab = ckpt["vocab"]
        self.net = Net(self.vocab["species"], self.vocab["moves"])
        self.net.load_state_dict(ckpt["net"])
        self.net.eval()
        self.gen = torch.Generator().manual_seed(seed)

    def act(self, records):
        with torch.no_grad():
            logits, _ = self.net(tensors(records))
        return torch.multinomial(logits.softmax(1), 1, generator=self.gen).squeeze(1).numpy()


def load(spec, hello, seed):
    """The policy `spec` names: `random`, `max-damage`, or `skeleton:<net.pt>`. `hello` is the workers' hello
    frame, which a checkpoint's vocab must match."""
    if spec == "random":
        return Random(seed)
    if spec == "max-damage":
        return MaxDamage()
    kind, _, path = spec.partition(":")
    if kind == "skeleton" and path:
        policy = Skeleton(path, seed)
        if policy.vocab != hello["vocab"]:
            raise ValueError(f"{path} was trained on vocab {policy.vocab['hash']}, the workers run {hello['vocab']['hash']}")
        return policy
    raise ValueError(f"unknown policy {spec!r}")
