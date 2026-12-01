# T10: Tracker fix layer

## Brief

- **Objective:** the tracking core of the observation builder (D7): a layer over @pkmn/client 0.7.4 with the fixes T08 and its edge-case passes found. v0-lite's observation takes it as it stands (plan.md, Phase 1), so it is kept small to merge early. Narrowed on 2026-11-28: the ground-truth harness, the 10k-game mismatch counts, the full scenario suite and Illusion re-attribution moved to T20 (checklist, Later in Phase 1), since v1 and the set library have no Illusion or Transform user.
- **Inputs:**
  - Setup (AGENTS.md, Conventions), including Layout and Tests.
  - D7. plan.md: Format facts; Network v0 (the fields the observation uses: Tokens, Mega and Z flags); Phase 1 exit (Ground truth, Robustness).
  - T08's README: Result (the mismatch classes, and Fixes each tracker needs) and Edge-case passes. The passes add `-prepare`, plain Wish, Gastro Acid, Yawn and `addedType`.
  - Code to copy from, not import: `tasks/T08-tracker/edge-red/layer.ts` as the starting layer, and T08's edge-case scenario scripts (`edge-red/`, `edge-blue/gen.ts` and `scenarios.ts`) as the seed of the tests, with the T08 files they import (`pkmn.ts`, `sim.ts`, `truth.ts`, and the `teams/` files `sim.ts` reads).
  - T09's merged `worker/sim/battles.ts` (`Game`, `drawGame`) and `worker/skeleton/drive.ts` (`randomLegal`), to import for the random-player games.
  - `worker/obs/tracker.ts` (T16, merged 2026-11-29): `newClient(side)`, the one place both record versions construct the tracker, with the NatDex `Generations` filter. [observation-builder](../../docs/areas/observation-builder.md) (Gotchas) lists the raw client's errors that T16's builder works around or keeps.
  - T04's replays (`data/replays/v0/`), for the parse check.
  - Teams: all 50 v1 teams, `data/pool/v1/teams.jsonl` (team-pool.md). Read the file directly: `loadPool` returns only the 40 training teams, and the 10 held-out ones add 7 species.
- **Deliverables,** in `worker/tracker/`:
  - The layer: a subclass of the client's `Battle`, as `layer.ts` is, swapped in by `newClient` in `worker/obs/tracker.ts`. The swap moved here from the batch env's joining work on 2026-11-29, since T16 has merged.
    - It carries every fix in T08's list for @pkmn/client and the edge-case passes, apart from Illusion re-attribution (T20). That includes the Regenerator estimate for species with only one possible ability. Keep `layer.ts`'s partial Illusion handling as it is, untested here; T20 completes and tests it.
    - It keeps an allowlist of the message types the client may ignore. Any other type throws, naming it; in training the batch env drops and counts that game and restarts the worker (D7).
    - It tracks the sleep and toxic counters, which the client doesn't (plan.md, Phase 1 exit: Ground truth).
  - A test per fix: a fixed-seed game, scripted where random play won't produce the case, in which the raw client's field differs from the sim's state at a chosen decision and the layer's matches it.
  - In `docs/areas/observation-builder.md` (T16's notes, split out of env-workers.md on 2026-11-29): a Tracker layer section with what the layer fixes, what it leaves to T20, and gotchas, and the Status and Gotchas lines the layer makes stale. Propose the AGENTS.md Areas rows' updates, and env-workers.md's Status line on tracking, under For integration.
- **Acceptance checks:**
  - The per-fix tests pass (AGENTS.md, Conventions: Tests).
  - No throws and no message type outside the allowlist on T04's 1,100 replays and on ≥1,000 random-player games between v1 teams.
  - With the layer swapped in, the existing tests pass, T16's leak test and record tests among them (AGENTS.md, Conventions: Tests). The swap also changes what version 1 records track, so T14's committed eval outputs may no longer rerun identical; Result says whether they do.
  - `tsc -p tsconfig.json` passes.
- **May change:** `worker/tracker/`, `worker/obs/tracker.ts`, `docs/areas/observation-builder.md` (as above), `tasks/T10-tracker-layer/`.
  - An expectation in `worker/obs/record.test.ts` or `calcs.test.ts` that encodes a raw-client error the layer fixes may be updated; say which in Result. T22 edits `worker/obs/prior.ts`, `builder.ts` and observation-builder.md's Prior and Leak test sections in parallel.
- **Limits:** up to two sessions, no paid services. No timing is needed: T08 measured tracking at 0.018 ms per decision.
- **Stop and report if:**
  - a fix needs changing @pkmn/client's own code or forking it, which D7 says the layer avoids;
  - the observation needs a field that can't be tracked without information the player isn't shown.
- **Watch for** (final review of PR #12, 2026-11-28). Context, not added requirements; use your judgment:
  - A per-fix test that also passes on the raw client doesn't show the fix.
  - Keeping the client's constructor keeps the swap to one line in `newClient`.

## Progress

### 2026-11-30, review pass 2 (final)

State: done
Verified: pass 2 (an independent Opus agent) found one regression: a charging mon that hit itself in confusion kept the layer's charge volatiles (the sim aborts the charge with no `cant` line). Fixed, with a test from its seed. Also fixed: a Z-Wish wasn't a pending Wish; the README's reason for T14's skeleton reruns (record version 1 reads tracked HP, not PP). Its rarer misses are listed in observation-builder.md (Tracker layer). A short independent pass on that commit (93f2392) found no code bug and one wrong doc sentence on turn 256, fixed here. `layer.test.ts` 24 of 24, `mutate.py` 26 removals each caught, Node tests 57 of 57, pytest 35 of 35, tsc, and `check.ts 1000` identical to `check.json`.
Pending: none.
Next: none; a planning session merges it.
Reviewed: passes 1 and 2 (2026-11-30), fixes in 9d99e22, 93f2392 and this entry's commit; the user's own review isn't recorded here.

### 2026-11-30, review pass 1

State: done
Verified: pass 1 (an independent Opus agent) found no regressions, leaks or failing checks. Its findings, applied: three fixes had no test (clearing a pending Healing Wish, Lunar Dance or Wish at its heal; the Pressure PP cap; Regenerator's suppression check), now tested, with Lunar Dance's path as well; with both sides' Future Sight due and one target fainted, the hint removed the first side's, now the side whose target's slot is empty; the notes overstated the PP cap, now reworded. `layer.test.ts` 22 of 22, `mutate.py` 24 removals each caught, all Node tests, pytest, tsc and `check.ts 1000` rerun (Result).
Pending: review pass 2.
Next: apply pass 2's fixes, then the final entry with the `Reviewed:` line.

### 2026-11-29, session 1 (end)

State: done
Verified: every acceptance check, on this branch at Showdown 29f2d99 and @pkmn/client 0.7.4 (Result, Acceptance checks).
Pending: the user's review and the two review passes (workflow.md, Task session, step 7).
Next: apply the review passes' fixes; rerun `node --test 'worker/**/*.test.ts'` and `node tasks/T10-tracker-layer/check.ts 1000` after any change to `worker/tracker/`.

### 2026-11-29, session 1

State: active
Verified: nothing yet
Pending: all acceptance checks
Next: build `worker/tracker/` from `tasks/T08-tracker/edge-red/layer.ts` and the remaining T08 fixes, with per-fix tests

## Result

`worker/tracker/layer.ts` is the layer: `Tracker`, a subclass of the client's `Battle` that keeps its constructor's first two arguments, so the swap in `newClient` is one line. Its `Pokemon` subclass goes in through the client's `Side` provider. No stop condition was met: nothing needed the client's own code changed, and every fix reads only the player's stream and requests. What it fixes, and what it leaves to T20, is in [observation-builder](../../docs/areas/observation-builder.md) (Tracker layer).

Beyond T08's list:
- **Pressure's extra PP,** found by `check.ts`'s comparison with the sim (below). `getPressurePP` is private in the client's types, so the layer defines it on its `Pokemon` subclass with `Object.defineProperty` rather than overriding it.
- **Rest after toxic:** the client's heal reset was also what cleared the toxic counter when Rest replaced toxic, so fixing the heal reset alone left a stale counter on a sleeping mon. Found reviewing the heal fix.
- `-nothing` (Splash), which the allowlist threw on in the first test run.

On "tracks the sleep and toxic counters, which the client doesn't" (brief): the client counts both (`cant ... slp`, and `|upkeep|` for toxic). The errors were the heal reset and the missing cap, both T08's, plus the Rest case above. The layer's counters match the sim's (`startTime - time`, `stage`) at every decision of `check.ts`'s 1,000 games.

Tests (`worker/tracker/layer.test.ts`, 24): fixed-seed scripted games. For each fix, the raw client's field differs from the sim's at a chosen decision and the layer's matches; three more guard the layer's own logic (Regenerator suppressed, both sides' Future Sight due, a charge aborted by confusion). Removing each fix in turn from `layer.ts` (`mutate.py`, 26 removals) failed that fix's test every time. The Wish's removal at its heal line has no test of its own: the end-of-turn removal clears it before the next decision anyway. The layer's partial Illusion handling is T08's `edge-red/layer.ts` logic, kept untested (brief).

### Acceptance checks

- **Per-fix tests pass:** `node --test 'worker/**/*.test.ts'`, 57 of 57 (51 before the review passes), including T16's leak test and record tests. No expectation in `record.test.ts` or `calcs.test.ts` needed changing.
- **No throws and no type outside the allowlist:** `node tasks/T10-tracker-layer/check.ts 1000` (`check.json`): 0 games with a throw on T04's 1,100 replays (spectator view) and on 1,000 random-player games between all 50 v1 teams, each player's view (2,000 player-games, 141,700 decisions). Ignored types seen: hit results (`-supereffective`, `-resisted`, `-crit`, `-miss`, `-hitcount`, `-zbroken`), `-message`, `-fieldactivate`, `win`, timestamps, blank lines and room lines (`j`, `l`, `n`, `raw`, `badge`, `uhtml`).
- On the same games, `check.ts` compares fields the fixes touch with the sim at each decision (observation-builder, Tracker layer): 7 mismatches for the layer, all own bench PP after a Z-Move user was forced out (T20), against 395,956 for the raw client, 363,592 of them duplicate or misnamed own move slots.
- **Existing tests with the layer swapped in:** the Node tests above, and `uv run pytest`, 35 of 35.
- **T14's committed eval outputs:** reran with T14's commands (T14, Outputs) into a scratch folder. `random-random` and `max-damage-random` are identical. `skeleton-random` won 954 of 1,000 (committed 956) and `skeleton-max-damage` 238 (committed 242), each inside the other's 95% interval. T09's checkpoint reads record version 1, whose HP comes from the tracker; the Regenerator estimate is the likely change (review pass 2; not confirmed by turning it off). The mask check still passes (0 masked out, 0 invalid, 0 ignored); its sampled requests differ slightly (17,148 move requests against 17,134), since the skeleton policy is one of its sources. The committed files are T14's and were not changed.
- **`tsc -p tsconfig.json` passes.**

Limits: not timed (brief); the layer adds a split and a few lookups per line to T08's 0.018 ms per decision. Illusion, Transform and the Z-Move PP case are T20's. The allowlist holds only types seen or that carry no battle state; a rare stateless type it lacks will throw until added.

## Outputs

From the root, after setup (AGENTS.md, Conventions), with `nvm use` in the same command:

```bash
node --test worker/tracker/layer.test.ts
node tasks/T10-tracker-layer/check.ts 1000 > tasks/T10-tracker-layer/check.json
```

`check.ts` takes the game count and an optional seed (default `t10-check`), prints JSON (replays, then random games: throws, line counts by type, mismatches against the sim for `raw` and `layer`) and exits 1 on any throw. `check.json` is the committed run; a rerun gave identical output. `python3 tasks/T10-tracker-layer/mutate.py` reruns the removals (Result).

## For integration

- **AGENTS.md, Areas,** the Observation builder row. Status:
  > Record v2, the first cut: calcs on D7's prior, tensors, leak test passing, on T10's tracker layer

  Code:
  > `worker/obs/`, `worker/tracker/`, `tyche/obs/`
- **docs/areas/env-workers.md, Status:** replace "Tracking is @pkmn/client 0.7.4 as is, constructed in one place: `newClient` in `worker/obs/tracker.ts`, for both versions." with
  > - Tracking is T10's layer over @pkmn/client 0.7.4 ([observation-builder](observation-builder.md), Tracker layer), constructed in one place: `newClient` in `worker/obs/tracker.ts`, for both versions.

  and, in Code, the `worker/obs/tracker.ts` row's "`newClient`: the tracker for one player, @pkmn/client as is" with
  > `newClient`: the tracker for one player, or null for the spectator's stream: T10's layer
- **docs/areas/observation-builder.md, Record, version 2:** the `types` row's Holds with
  > The tracker's types as shown (type changes included, and a type added by Forest's Curse or Trick-or-Treat, which a dual-type mon has no slot for; a hidden forme has its base species' types); 0 for no second type

- **docs/areas/observation-builder.md** is at 150 lines with the Tracker layer section, the split point AGENTS.md sets, so that section can move to notes of its own.
- **worker/obs/builder.ts:** with the layer in, its `pp` map (own PP when a locked move emptied the slots) no longer matters for that case, and its `megaUsed` and `zUsed` repeat the layer's. They could go, the flags read from the layer instead; T10 left them, since the file isn't in its brief.
- **decisions.md, D7,** in the bullet on fixes: replace "The builder keeps an allowlist" with
  > The layer (`worker/tracker/`) keeps an allowlist
- **plan.md, Phase 1, Exit, Ground truth:** replace "This includes sleep and toxic counters, which the builder must track itself." with
  > This includes sleep and toxic counters. @pkmn/client counts both; T10's layer fixes the errors in them that T08 and T10 found.
- **checklist.md, T20:** T10's `check.ts` compares a few fields with the sim at each decision and can seed the harness's diff. The own Z-Move PP case (observation-builder, Tracker layer) is a class for its list.
