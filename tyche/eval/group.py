"""Env workers with a config each, for the eval runner's game schedules and the mask check. Workers
(tyche/transport/workers.py) gives every worker the same config."""

import hashlib
import json
import selectors
from pathlib import Path

from tyche.transport.workers import ROOT, Worker, WorkerError, Workers


class Group(Workers):
    def __init__(self, configs, node="node"):
        self.workers = []
        try:
            for i, config in enumerate(configs):
                self.workers.append(Worker(i, config, node))
        except BaseException:
            self.close()
            raise
        self.hello = self.workers[0].hello
        want = (ROOT / ".nvmrc").read_text().strip()
        if self.hello["node"].lstrip("v").split(".")[0] != want:
            self.close()
            raise WorkerError(f"workers run Node {self.hello['node']}, .nvmrc wants {want}: run nvm use first")
        self._sel = selectors.DefaultSelector()
        for w in self.workers:
            self._sel.register(w._r, selectors.EVENT_READ, w)


def load_pool(path):
    """A pool's training teams, as worker/sim/battles.ts's loadPool reads them: every line of the teams.jsonl except
    the ids its holdout.txt lists. Each is a dict with `id` and `team` (packed)."""
    path = Path(path)
    holdout = path.parent / "holdout.txt"
    held = set(holdout.read_text().split()) if holdout.exists() else set()
    teams = [json.loads(line) for line in path.read_text().splitlines() if line.strip()]
    return [t for t in teams if t["id"] not in held]


def seed_of(*parts):
    """A Showdown PRNG seed from any parts, as battles.ts's seedOf derives it."""
    return "sodium," + hashlib.sha256("/".join(map(str, parts)).encode()).hexdigest()


def int_seed(*parts):
    """A 64-bit int seed for numpy and torch from any parts."""
    return int.from_bytes(hashlib.sha256("/".join(map(str, parts)).encode()).digest()[:8], "little")
