# T18: Rented env benchmark

## Brief

- **Objective:** an early read on D2's gate. plan.md's estimate of $5.40–9 per million games (Compute, Rented) straddles the gate's $8, and the Phase 2 trial that measures it is months away. This task measures the env's decisions/s on one rented many-vCPU box, converts that to an env-only $ per million games, and says how much room it leaves under $8. The user approved it on 2026-11-27, as an exception to D9's budget rule (decisions.md, D9).
- **Inputs:**
  - Setup (AGENTS.md, Conventions) on the rented box: Linux x86. T12 and the planning session of 2026-11-27 ran the setup and tests in a Linux cloud container, so it works there.
  - T16's `tyche/obs/bench.py` (a copy of T09's with `--record`) and T16's Outputs: the end-to-end env, with tracking, the cached 288 calcs, record version 1 or 2 and transfer, and Python answering at random, on v1's training teams by default. Version 2 is what v0-lite trains on. On Linux, `bench.py`'s load and CPU readings (`sysctl -n vm.loadavg`, BSD `iostat -n0 -C`) and `sweep.ts`'s `sysctl` call don't work, and `ps -o pri=` means something else. Copy the scripts into this folder and read `/proc/loadavg` and `/proc/stat` instead; that port is expected, not a stop. A copied `bench.py` runs from the root with `PYTHONPATH=.`. A copied `sweep.ts` must still spawn T02's `bench.ts`, whose `sim.ts` reads T02's own teams relative to itself, as plan.md's sim-only figures used.
  - T02's `tasks/T02-sim-throughput/sweep.ts`: the sim alone, for a like-for-like comparison with the M4 Max's figures in plan.md, Compute.
  - plan.md, Compute (Env, M4 Max, Rented) and D2's gate.
- **Deliverables,** in this folder:
  - The box: provider, instance type, CPU model, vCPU count, physical cores, RAM, $ per hour, and the date. Prefer a GPU listing with ≥48 vCPUs, since that is what a training run would rent (plan.md, Compute: Rented). The GPU sits idle here.
  - **The env bench** at record version 2, at several worker counts: 1, the physical cores, the vCPUs, and two points between. Run each 3 times, with its median and spread. At the best count, also 3 runs at version 1, interleaved with version 2's as T16 ran them. Give ms per decision per process by phase, against the M4 Max's: T16's runs on v1's training teams at 12 workers are the like-for-like figure (version 1 11,380 decisions/s and 1.06 ms, version 2 10,136 and 1.19 ms, 2026-11-28; T16, Result: Cost), so no Mac runs are needed.
  - **T02's sim sweep** at the same counts.
  - **The learner on the same box's GPU:** T07's `tasks/T07-mps-throughput/tokens/bench.py` ported to `cuda` (in this folder), for the 5M net at 33 tokens and at 53 with the per-move encoder. Give training and inference decisions/s. Then give a combined $ per million games at whichever of the env or the learner bounds the box.
  - **$ per million games,** env only first: $ per hour ÷ (decisions/s at the best count × 3,600) × decisions per game × 10⁶. State the decisions per game you use. Give T09's random games' figure and one derived from T04's human game lengths (plan.md, Compute: Env and Turns per game). Say what the figure leaves out: the learner (the trial's box runs it on the GPU), the full observation's evidence features (version 2 is the first cut), and self-play game lengths.
  - Result: the figures, and what they suggest for D2's gate, stated as provisional.
- **Acceptance checks:**
  - Each count's 3 runs are within 10% of their median, or the spread is reported with its cause (noisy neighbours, throttling).
  - Load and CPU share are recorded with each run, as `bench.py` does.
  - The box is terminated, and its total cost is recorded from the provider's billing.
- **May change:** `tasks/T18-rented-env-bench/` only.
- **Limits:**
  - Spend: aim for ≤$5, and stop at $6 total (the user approved ~$5).
  - The user creates the account and payment, and gives the session access to the box. Run from the user's Mac.
  - No credentials, account details or hostnames in the repo, which is public.
  - One session.
  - The shared timing lock is for this Mac's runs; the box needs no lock, but run nothing else on it.
- **Stop and report if:**
  - the spend would pass $6;
  - setup fails on the box in a way that needs changing project code;
  - the env-only figure alone exceeds ~$4 per million games, half the gate, at the best count.
- **Watch for** (final review of PR #12, 2026-11-28). Context, not added requirements; use your judgment:
  - Random-player games average ~108 decisions on v1's training teams (107,867 in 1,001 games, 2026-11-28).
  - Many-vCPU listings count hyperthreads. Per-process ms against the M4 Max's 1.19 ms (version 2) shows what they're worth.

## Progress

## Result

## Outputs

## For integration
