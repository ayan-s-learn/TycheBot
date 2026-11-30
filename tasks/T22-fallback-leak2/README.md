# T22: The 1760 fallback and the second leak test

## Brief

- **Objective:** two pieces of the observation builder that v0-lite's training doesn't wait on. D7's 1760 fallback gives calcs to an opposing mon with no consistent library set, which happens on the held-out teams and never on the training teams or resampled sets. The second leak test, player stream against spectator stream, is a Phase 1 exit criterion (plan.md, Phase 1 exit: Leak tests). It runs with the Node tests, so features added later stay covered. Split out of T21 and pulled forward from the full observation (planning session's strategic review, 2026-11-29). Both can land while the v0-lite run trains.
- **Inputs:**
  - Setup (AGENTS.md, Conventions), including Layout and Tests.
  - D7: the 1760 fallback ("For a species with no library set, or none consistent with what has been revealed, the prior is its most common 1760 item, ability, spread and moves, with revealed attributes kept. ... A species with no 1760 stats gets no calcs.").
  - plan.md, Phase 1 exit, Leak tests, second bullet: opponent features built from the player stream match those built from the spectator stream, except where the player's own requests show more (a transformed mon's request lists the moves it copied; T08, Edge-case passes).
  - [observation-builder](../../docs/areas/observation-builder.md): Record version 2 (Prior, Calcs), Leak test, and `worker/obs/calcs.test.ts` as the model for checking calcs on a chosen set.
  - [team-pool](../../docs/areas/team-pool.md): species_sets.json's Coverage of held-out mons (27 of 60 aren't a library combination; 18 of those hold an item, ability or move no library set of their species holds), and Gotchas (how the stats count Megas and Greninja-Bond).
  - The Oct 2026 1760 chaos stats the library was weighted from (`stats.url` in `data/priors/v0/species_sets.json`).
  - The held-out teams: read `data/pool/v1/teams.jsonl` and `holdout.txt` directly, since `loadPool` returns only training teams. T21's held-out runner option, once T21 has merged.
- **Deliverables:**
  - **D7's 1760 fallback** in the builder, for an opposing mon with no consistent library set or a species with no library set:
    - A per-species table derived from the chaos stats: the most common item, ability, spread (nature and EVs) and moves. It is committed beside the library in `data/priors/v0/`, with `species_sets.json` unchanged, and with the script that builds it. It is loaded from the library's folder, with no new config key (T17 edits the entry points).
    - The fallback set keeps every revealed attribute and fills the rest from the table, moves by usage, skipping those already revealed. A species with no 1760 stats gets no calcs.
    - `noPrior` stays the flag for a mon on the fallback. Keep record version 2 (the planning session's call, 2026-11-29): the layout is unchanged, and the fallback fills only fields of mons `noPrior` flags, which the training teams and resampled sets shouldn't produce (0 in 11,206 random games, T16), so a run on version 2 can take it mid-run. Say so in observation-builder.md, as the exception to env-workers.md's Transport: Versions rule.
  - **The second leak test,** on version 2: on ≥100 random games, the opposing mons' fields built from the player's stream and requests equal those built from the spectator stream, except where the player's requests show more. Name each allowed difference and count it. It runs as a Node test.
  - **The held-out result with the fallback:** if T21 has merged, rerun its max-damage against random on the held-out teams. If not, report on ≥100 random held-out games, played in-process with a script in this folder over `worker/skeleton/drive.ts`, how many opposing mons went to the fallback and how many of those got no calcs, and the next replan assigns the rerun.
  - Notes in observation-builder.md: Prior, Leak test and Status. The table's format and build command go under For integration for team-pool.md, since T17 edits it in parallel.
- **Acceptance checks:**
  - The fallback, on ≥8 random games on the held-out teams: each opposing mon with no consistent library set gets the fallback set, keeping what it revealed, and each nonzero calc on it equals @smogon/calc run directly on that set.
  - On the training teams the fallback never fires (`noPrior` is 0, as `record.test.ts` checks).
  - The first leak test still passes, and its rebuilt-from-the-stream part also passes on held-out games, where the fallback fires.
  - The second leak test passes, and fails on a planted leak, for example the builder fed one line of the omniscient channel.
  - Tests (AGENTS.md, Conventions: Tests) and `tsc -p tsconfig.json` pass.
- **May change:** `worker/obs/prior.ts`, `prior.test.ts`, `builder.ts` and new test files in `worker/obs/`, `data/priors/v0/` (the new table and its script only), `docs/areas/observation-builder.md` (Prior, Leak test, Status), `tasks/T22-fallback-leak2/`.
  - T10 edits `worker/obs/tracker.ts`, may update expectations in `record.test.ts` and `calcs.test.ts`, and adds a Tracker layer section to observation-builder.md. Changes you need elsewhere go under For integration.
- **Limits:** up to two sessions, no paid services. No timed runs are needed.
- **Stop and report if:**
  - the fallback, or the spectator comparison, needs information the player isn't shown;
  - the second leak test finds a difference that isn't the player's own requests showing more, and fixing it needs changing D7;
  - the chaos stats can't be fetched.

## Progress

## Result

## Outputs

## For integration
