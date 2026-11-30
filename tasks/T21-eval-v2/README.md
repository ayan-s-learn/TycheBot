# T21: Eval on record version 2

## Brief

- **Objective:** move the baselines and the eval runner to record version 2, the observation v0-lite trains on (plan.md, Phase 1), and let them play the held-out teams. T14 built them on version 1, whose max-damage reads the opponents' true sets; on version 2 it reads D7's prior, as v0-lite's opponent will. The held-out report needs D7's 1760 fallback, which T16 left out. Both were planned for the batch env's and v0-lite's briefs; their inputs exist now that T14 and T16 have merged, so they run in parallel with T10, T11, T17 and T19 (planning session, 2026-11-29).
- **Inputs:**
  - Setup (AGENTS.md, Conventions), including Layout, Tests and Python entry points.
  - [eval](../../docs/areas/eval.md): the policies, the runner, its output and Worker config, and Status, which lists what version 2 needs. T14's README: Result.
  - [observation-builder](../../docs/areas/observation-builder.md): record version 2 (the opposing active in calc column 0; Prior: `noPrior`, `priorConfidence`), the leak test, and `tyche/obs/`. [env-workers](../../docs/areas/env-workers.md), Transport: `Workers` for version 2 (`main`, `record`, `extra`), and `worker/obs/main.ts`'s `games`.
  - [team-pool](../../docs/areas/team-pool.md): `holdout.txt`, and species_sets.json's Coverage of held-out mons: 27 of the 60 held-out mons aren't a library combination, and 18 of those 27 have an item, ability or move no library set of their species holds.
  - D7: the 1760 fallback ("For a species with no library set, or none consistent with what has been revealed, the prior is its most common 1760 item, ability, spread and moves, with revealed attributes kept. ... A species with no 1760 stats gets no calcs.").
  - The Oct 2026 1760 chaos stats the library was weighted from (`stats.url` in `data/priors/v0/species_sets.json`).
  - Max-damage's rules, decided by the user on 2026-11-27 (T14's brief): on version 2 it reads the prior, with no hidden information.
- **Deliverables:**
  - **The baselines on version 2:** `Random` and `MaxDamage` act on version 2 records with the same rules (eval.md, Policies). The checkpoint policy stays on version 1.
  - **The runner on version 2:** a record option that starts `worker/obs/main.ts` with the library, and a held-out option that draws both seats' teams from `holdout.txt`'s teams instead of the training teams. Defaults stay as they are, so T14's commands reproduce.
  - **D7's 1760 fallback** in the builder, for an opposing mon with no consistent library set or a species with no library set:
    - A per-species table derived from the chaos stats: the most common item, ability, spread (nature and EVs) and moves. It is committed beside the library in `data/priors/v0/`, with `species_sets.json` unchanged, and with the script that builds it, and loaded from the library's folder, with no new config key (T17 edits the entry points).
    - The fallback set keeps every revealed attribute and fills the rest from the table: moves by usage, skipping those already revealed. A species with no 1760 stats gets no calcs.
    - `noPrior` stays the flag for a mon on the fallback. If the fallback changes what a field means, bump the record version on both ends (env-workers.md, Transport: Versions), and say so under For integration, since T19 tests on version 2 records.
  - **Results,** 500 duplicate pairs (1,000 games) each on version 2, seed 0:
    - random against random, and max-damage against random, on the training teams;
    - max-damage against random, on the held-out teams.
    - For each, the stats' `noPrior` count, and how many of those mons got no calcs because their species has no 1760 stats.
  - Notes: eval.md (Status, Policies, runner options) and observation-builder.md (Prior, Status). The table's format and build command go under For integration for team-pool.md, since T17 edits it in parallel.
- **Acceptance checks:**
  - Max-damage's rules are tested on hand-built version 2 records, and it never picks a masked action. Random against random on version 2 lands within its 95% interval of 50%.
  - The fallback, on ≥8 random games on the held-out teams: each opposing mon with no consistent library set gets the fallback set, keeping what it revealed, and each nonzero calc on it equals @smogon/calc run directly on that set, as `worker/obs/calcs.test.ts` checks the prior.
  - On the training teams the fallback never fires (`noPrior` is 0, as `record.test.ts` checks).
  - The leak test passes, and a variant of its rebuilt-from-the-stream part passes on held-out games, where the fallback fires.
  - The three results are in Result with their commands in Outputs, and a rerun gives an identical output.
  - Tests (AGENTS.md, Conventions: Tests) and `tsc -p tsconfig.json` pass.
- **May change:** `tyche/baselines/`, `tyche/eval/`, `worker/obs/prior.ts`, `prior.test.ts`, `builder.ts` and new test files in `worker/obs/`, `worker/obs/record.ts` and `tyche/obs/record.py` (a version bump only), `data/priors/v0/` (the new table only), `docs/areas/eval.md`, `docs/areas/observation-builder.md` (Prior, Status), `tasks/T21-eval-v2/`.
  - T10 edits `worker/obs/tracker.ts` and adds a section to observation-builder.md; T17 edits `worker/sim/battles.ts`, `worker/skeleton/env.ts`, both entry points and team-pool.md. Changes you need there go under For integration.
- **Limits:** up to two sessions, no paid services. No timed runs are needed.
- **Stop and report if:**
  - max-damage on version 2 wins under ~85% of its duplicate games against random on the training teams (a planning session's guess: on version 1 it won 98.6%, T14). That would point to a bug in it or in version 2's calcs;
  - the fallback needs information the player isn't shown;
  - the chaos stats can't be fetched.
- **Watch for:** context, not added requirements; use your judgment.
  - `Group` in `tyche/eval/group.py` gives each worker its own config, which `Workers` doesn't (T14). Folding it into `Workers` is an option if the version 2 runner needs `Workers` changed anyway.
  - The chaos stats count Megas under their Mega forme and Greninja-Bond as Greninja (team-pool.md, Gotchas), as the library's weights do.
  - T09's checkpoint reads only version 1, so the checkpoint against max-damage (24.2%, T14) has no version 2 counterpart until v0-lite.

## Progress

## Result

## Outputs

## For integration
