# T21: Eval on record version 2

## Brief

- **Objective:** move the baselines and the eval runner to record version 2, the observation v0-lite trains on (plan.md, Phase 1), and let the runner play the held-out teams. T14 built them on version 1, whose max-damage reads the opponents' true sets; on version 2 it reads D7's prior, as v0-lite's opponent will. The batch env's calibration run evaluates against this max-damage, so this task is on the v0-lite path. D7's 1760 fallback, which the held-out teams need for full calcs, is T22's.
- **Inputs:**
  - Setup (AGENTS.md, Conventions), including Layout, Tests and Python entry points.
  - [eval](../../docs/areas/eval.md): the policies, the runner, its output and Worker config, and Status, which lists what version 2 needs. T14's README: Result.
  - [observation-builder](../../docs/areas/observation-builder.md): record version 2 (the opposing active in calc column 0; Prior: `noPrior`) and `tyche/obs/`. [env-workers](../../docs/areas/env-workers.md), Transport: `Workers` for version 2 (`main`, `record`, `extra`), and `worker/obs/main.ts`'s `games`.
  - [team-pool](../../docs/areas/team-pool.md): `holdout.txt`, and species_sets.json's Coverage of held-out mons: 27 of the 60 held-out mons aren't a library combination, so without the fallback some lose their calcs mid-game.
  - Max-damage's rules, decided by the user on 2026-11-27 (T14's brief): on version 2 it reads the prior, with no hidden information.
- **Deliverables:**
  - **The baselines on version 2:** `Random` and `MaxDamage` act on version 2 records with the same rules (eval.md, Policies). The checkpoint policy stays on version 1.
  - **The runner on version 2:** a record option that starts `worker/obs/main.ts` with the library, and a held-out option that draws both seats' teams from `holdout.txt`'s teams instead of the training teams. Defaults stay as they are, so T14's commands still run; their outputs reproduce unless T10's layer has merged first.
  - **Results,** 500 duplicate pairs (1,000 games) each on version 2, seed 0:
    - random against random, and max-damage against random, on the training teams;
    - max-damage against random on the held-out teams, with the stats' `noPrior` count (no fallback yet: T22 reruns it with one).
  - Notes in eval.md: Status, Policies and the runner's options.
- **Acceptance checks:**
  - Max-damage's rules are tested on hand-built version 2 records, and it never picks a masked action. Random against random on version 2 lands within its 95% interval of 50%.
  - The three results are in Result with their commands in Outputs, and a rerun gives an identical output.
  - Tests (AGENTS.md, Conventions: Tests) and `tsc -p tsconfig.json` pass.
- **May change:** `tyche/baselines/`, `tyche/eval/`, `docs/areas/eval.md`, `tasks/T21-eval-v2/`. Changes you need elsewhere go under For integration.
- **Limits:** one session, no paid services. No timed runs are needed.
- **Stop and report if:**
  - max-damage on version 2 wins under ~85% of its duplicate games against random on the training teams (a planning session's guess: on version 1 it won 98.6%, T14). That would point to a bug in it or in version 2's calcs.
- **Watch for:** context, not added requirements; use your judgment.
  - `Group` in `tyche/eval/group.py` gives each worker its own config, which `Workers` doesn't (T14). Folding it into `Workers` is an option if the version 2 runner needs `Workers` changed anyway.
  - A policy for T19's checkpoints on version 2 comes with the batch env (checklist, Later in Phase 1); `load`'s spec names leave room for it.

## Progress

## Result

## Outputs

## For integration
