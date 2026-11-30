"""Env decisions/s end to end, at record version 1 or 2: a copy of tyche/skeleton/bench.py with `--record`. Node
workers play battles with tracking and the 288 calcs (version 2: on D7's prior, with the full first-cut record), and
this process answers every batch with random legal actions, so no learner bounds the rate. Runs with the same
`--start` use the same seeds and teams at either version; the actions come from one generator in batch-arrival order
across workers, so the games themselves differ.

Each run starts fresh workers, warms up, then opens a window: each worker resets its counters on its next actions
frame, and the run stops after `seconds`. It writes one JSON line per run:
- decisionsPerSecond: the sum over workers of decisions over that worker's window;
- perDecision: one process's ms per decision by phase (median over workers): sim, track, calc, record, transfer
  (writing the batch and waiting for the actions, which includes this process's time), and wall (window over decisions);
- cpuShare: each worker's CPU time over its window; otherCores: the rest of the machine's busy cores during the
  window, from iostat, less the workers' and this process's CPU;
- the load averages before and after, and this process's scheduling priority.
- calcs and cache hits per decision, and (version 2) opposing mons with no consistent library set.
A run is flagged if this process runs at background priority (PRI 4 in ps), where the same in-process run took ~5x
as long on 2026-11-26, or if the median worker got under 0.9 of a core.

Usage: python -m tyche.obs.bench --out <file.jsonl> [--record 2] [--workers 12] [--battles 32] [--seconds 30]
       [--warmup 10] [--runs 3] [--start 0] [--pool data/pool/v1/teams.jsonl] [--library data/priors/v0/species_sets.json]
Take timings under the timing lock (AGENTS.md, Conventions: Timed runs).
"""

import argparse
import json
import os
import statistics
import subprocess
import time

import numpy as np

from tyche.obs import record as record_v2
from tyche.transport import record as record_v1
from tyche.transport.workers import MAIN, ROOT, Workers, random_actions

POOL = ROOT / "data" / "pool" / "v1" / "teams.jsonl"
LIBRARY = ROOT / "data" / "priors" / "v0" / "species_sets.json"
OBS_MAIN = ROOT / "worker" / "obs" / "main.ts"

CORES = os.cpu_count()


def loadavg():
    return subprocess.run(["sysctl", "-n", "vm.loadavg"], capture_output=True, text=True).stdout.strip()


def priority():
    return int(subprocess.run(["ps", "-o", "pri=", "-p", str(os.getpid())], capture_output=True, text=True).stdout)


def run(args, index):
    rng = np.random.default_rng(index)
    load0 = loadavg()
    pri = priority()
    v2 = args.record == 2
    version = dict(main=OBS_MAIN, record=record_v2, extra={"library": args.library}) if v2 else dict(main=MAIN, record=record_v1)
    with Workers(args.workers, battles=args.battles, seed=f"bench-{index}", pool=args.pool, **version) as ws:
        start = time.perf_counter()
        opened = set()
        window0 = None
        batches = records = 0
        py = 0.0
        while True:
            for b in ws.recv():
                t = time.perf_counter()
                reset = t - start >= args.warmup and b.worker not in opened
                if reset:
                    if not opened:
                        # The rest of the machine's load over the window: iostat's second sample.
                        iostat = subprocess.Popen(["iostat", "-n0", "-C", "-w", str(args.seconds), "-c", "2"],
                                                  stdout=subprocess.PIPE, text=True)
                        cpu0 = time.process_time()
                        window0 = t
                    opened.add(b.worker)
                ws.send(b.worker, random_actions(b.records["mask"], rng), reset_stats=reset)
                if b.worker in opened:
                    batches += 1
                    records += len(b.records)
                    py += time.perf_counter() - t
            if window0 is not None and len(opened) == args.workers and time.perf_counter() - window0 >= args.seconds:
                break
        py_cpu = (time.process_time() - cpu0) / (time.perf_counter() - window0)
        stats = ws.stop()
    load1 = loadavg()
    us, sy = (int(x) for x in iostat.communicate()[0].strip().splitlines()[-1].split()[:2])

    per = {k: [] for k in ("sim", "track", "calc", "record", "transfer", "wall")}
    share = []
    for s in stats:
        d = s["counts"]["decisions"]
        for k in ("sim", "track", "calc", "record"):
            per[k].append(s.get("times", {}).get(k, 0) / d)
        per["transfer"].append(s["transfer"] / d)
        per["wall"].append(s["windowMs"] / d)
        share.append(s["cpuMs"] / s["windowMs"])
    counts = {k: sum(s["counts"].get(k, 0) for s in stats) for k in stats[0]["counts"]}
    rate = sum(s["counts"]["decisions"] / s["windowMs"] * 1000 for s in stats)
    decisions = counts["decisions"]
    return {
        "run": index, "record": args.record, "workers": args.workers, "battles": args.battles, "seconds": args.seconds,
        "pool": args.pool, "library": args.library if v2 else None,
        "decisionsPerSecond": rate,
        "calcsPerDecision": counts["calcs"] / decisions, "calcHitRate": counts["calcHits"] / max(1, counts["calcs"]),
        "perDecision": {k: statistics.median(v) for k, v in per.items()},
        "cpuShare": {"min": min(share), "median": statistics.median(share)},
        "otherCores": (us + sy) / 100 * CORES - sum(share) - py_cpu,
        "python": {"msPerBatch": py / batches * 1000, "recordsPerBatch": records / batches, "cpuShare": py_cpu},
        "counts": counts,
        "loadavg": [load0, load1],
        "priority": pri,
        "flagged": pri == 4 or statistics.median(share) < 0.9,
        "node": ws.hello["node"], "pin": ws.hello["pin"],
    }


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--out", required=True)
    p.add_argument("--workers", type=int, default=12)
    p.add_argument("--battles", type=int, default=32)
    p.add_argument("--seconds", type=int, default=30)
    p.add_argument("--warmup", type=int, default=10)
    p.add_argument("--runs", type=int, default=3)
    p.add_argument("--start", type=int, default=0, help="run i plays the games of seed bench-<start + i>")
    p.add_argument("--record", type=int, choices=(1, 2), default=2)
    p.add_argument("--pool", default=str(POOL.relative_to(ROOT)), help="a teams.jsonl, relative to the repo root; its training teams are played")
    p.add_argument("--library", default=str(LIBRARY.relative_to(ROOT)), help="version 2's set library")
    args = p.parse_args()
    results = []
    for i in range(args.start, args.start + args.runs):
        r = run(args, i)
        results.append(r)
        with open(args.out, "a") as f:
            f.write(json.dumps(r) + "\n")
        pd = r["perDecision"]
        print(f"run {i}, record {args.record}: {r['decisionsPerSecond']:,.0f} decisions/s; per decision ms: "
              + ", ".join(f"{k} {v:.3f}" for k, v in pd.items())
              + f"; cpu share {r['cpuShare']['median']:.2f} (min {r['cpuShare']['min']:.2f});"
              f" other cores {r['otherCores']:.1f}; {r['calcsPerDecision']:.0f} calcs/decision, {r['calcHitRate']:.0%} cached;"
              f" load {r['loadavg'][0]} -> {r['loadavg'][1]}"
              + (f"; FLAGGED (priority {r['priority']})" if r["flagged"] else ""), flush=True)
    rates = [r["decisionsPerSecond"] for r in results]
    med = statistics.median(rates)
    print(f"median {med:,.0f} decisions/s; runs within {max(abs(x / med - 1) for x in rates):.1%} of it")


if __name__ == "__main__":
    main()
