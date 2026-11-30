# T16: Observation, first cut

## Brief

- **Objective:** record version 2, the first cut of Network v0's observation. The Node env worker builds it (D7), with calcs and the opponents' assumed moves on T12's species-level prior rather than the skeleton's true sets. The Python side turns it into the net's token tensors. This is the observation the v0-lite run trains on (plan.md, Phase 1), and the start of the builder, Phase 1's long pole. It also passes the hidden-content leak test, which comes before v0-lite, and re-measures env decisions/s for D7's calc revisit trigger and D10's collection.
- **Inputs:**
  - Setup (AGENTS.md, Conventions), including Layout, Tests and Python entry points.
  - D7 (all of it, including the species-level prior and T12's file-order rule), D10 (the ~3× switch). plan.md: Network v0 (Tokens, Moves inside mon tokens, Damage calcs, Static dex features, Mega and Z flags, Action head); Compute (the M4 Max bullets, T09's budget); Phase 1 (v0-lite; Exit: Leak tests).
  - [env-workers](../../docs/areas/env-workers.md): T09's worker, record version 1, the transport, the calcs and Gotchas.
  - [team-pool](../../docs/areas/team-pool.md): `data/pool/v1/` (train on the training teams, which `loadPool` in `worker/sim/battles.ts` returns, leaving out `holdout.txt`'s) and `data/priors/v0/species_sets.json`, its format, and the Greninja-Bond key gotcha. Every v1 species has library sets. D7's 1760 fallback is left to later (below).
  - Tracking: T09's `Client` (@pkmn/client 0.7.4 as is). T10 builds its layer in parallel in `worker/tracker/`, and swapping to it is an import change in `env.ts`. Fields the raw client gets wrong are listed in env-workers.md, not worked around here.
  - T07's token stand-in (`tasks/T07-mps-throughput/tokens/`), to copy from.
- **Deliverables:**
  - **Record version 2,** built in the worker, beside version 1. Version 1 keeps working: T14's baselines and mask check use it.
    - Field: weather, terrain, hazards and screens per side, Trick Room, turn.
    - Own mons: species, item, ability, stats from the request, HP, status, boosts, a fixed list of volatiles you choose and document, and Mega and Z availability. Their four moves carry PP, disabled and Z eligibility (the request's `canZMove`).
    - Opposing mons: species as Team Preview shows them (`-*` formes unresolved until they switch in), and what the protocol has revealed: item, or that it is gone; ability; forme; moves. Unrevealed attributes are marked unknown. Their four moves are D7's prior-set moves, each flagged revealed or assumed.
    - Each opposing mon also carries the prior's confidence: the share of the species' library weight, among the sets consistent with what has been revealed, that the chosen set's combination holds. The first library set matches a training-team mon's item, ability and moves for only 51 of 240 mons (21%; planning session's check, 2026-11-27), so the net needs to see how sure the prior is. This feature is an addition to Network v0 (plan.md).
    - **The prior for a hidden forme** (`Urshifu-*`, `Zamazenta-*`), from D7's rule: the forme is unrevealed, so every library key of that base species is consistent. Take the consistent combination with the most summed weight across those keys, and its first set. Map the protocol's `Greninja` and `Greninja-*` to the library's `Greninja-Bond` key (team-pool.md, species_sets.json: Keys the protocol doesn't show).
    - **Consistent** means consistent with the set the mon started the game with, as far as the protocol has shown it: its own moves; its item once shown, not one gained by Trick or Switcheroo; its base ability, not a Mega's or one copied or swapped in; and a Mega forme as the stone that makes it. Library sets store a Mega's base ability and base species (team-pool.md), so a revealed Mega checked naively matches no set. A mon with no consistent set gets no calcs and is counted (D7's 1760 fallback is left to later). Every training-team set is a library set, and so is every resampled one, so on the 40 training teams the count should be 0, and any count is a bug to explain. Held-out teams can run out (team-pool.md, species_sets.json).
    - The 288 calcs (plan.md, Network v0: Damage calcs): own mons on their own sets, opposing mons on D7's prior. The opposing active keeps a fixed column. Field-wide effects (Ruin abilities, Auras) are passed as field flags, as plan.md says. Version 1 keeps its true-set calcs.
    - The last 16 events of the player's stream, in a fixed minimal schema: the event type from a fixed list you document, its side and slot, one id (move, item, ability or species), and the HP change. Richer events wait for the full observation.
    - The action mask, unchanged: T09's `mask.ts` and the queued-switch tracking in `env.ts`.
    - Left to later: the evidence features (speed order, damage against the calc), for the full observation, and D7's 1760 fallback, which v0-lite's held-out report needs first (checklist, For the v0-lite brief).
  - **Static dex tables:** base stats and types per species, and per move its base power, type, category, priority, flags and the effect fields Network v0 lists. They're exported from Showdown's Dex at the pin and keyed by the vocab ids, under the vocab hash.
  - **The Python side,** in `tyche/obs/`: record version 2 as a numpy dtype, and the tensorizer. It emits the 33-token input of T07's stand-in, `tasks/T07-mps-throughput/tokens/net.py` (the batch dict's keys and shapes, with the per-move inputs that the per-move MLP pools into each mon token), or a documented superset. Feature widths may differ from the stand-in's; document them. T19 builds the 5M net on that format in parallel.
  - **The hidden-content leak test** (plan.md, Phase 1 exit), in three parts:
    - The version 2 builder receives no opposing true sets. Enforce it in its constructor's types: own sets and the library only.
    - **Rebuilt from the stream:** on ≥100 full games, rebuild every decision's record from the logged player stream and requests, the player's own team and the library alone. Each must be bit-identical to the record the env produced. This catches leaks that switch on late in a game.
    - The tensorizer is a pure function of the record, so bit-identical records give bit-identical tensors (plan.md's wording). A test checks that.
    - **Paired games:** pairs share the seed, both teams and the inputs. They differ only in the opposing team's content: spread, nature, an unrevealed move, item or ability, Hidden Power's type, or a `-*` forme. At every decision before the first line where the two players' streams differ, the two records must be bit-identical. Report the decisions compared per variant.
  - **The cost:** the env with version 2 at 12 worker processes, as T09's `bench.py` measures it: 3 runs under the timing lock, with Python answering at random, and ms per decision per process by phase. Version 2's bench is a copy in `tyche/obs/`. In the same session and on the same teams, also run version 1 as the baseline: T09 timed v0's teams, and T02's medians moved by up to ~8% between sessions (plan.md, Compute). Compare version 2 with that baseline, with T09's 1.09 ms, and with the budget in plan.md, Compute: up to ~2.1 ms keeps D10's collection synchronous, and ~6.3 ms is where the env bounds the M4 Max at 33 tokens.
  - **The entry point** in `worker/obs/` accepts T14's game-schedule config, so v0-lite's eval can play duplicate games on version 2. Until T14 merges, follow its branch, and put any mismatch under For integration. `Worker(index, config)` in `tyche/transport/` already passes any config through; give `Workers` an entry-point parameter and extra config, so either entry point starts.
  - **docs/areas/env-workers.md** owns the record and tensor interface; T10's observation-builder.md owns the tracker layer. env-workers.md gets record version 2, its fields and their sources, the tensors, the static tables, the leak test, commands and gotchas. Version 2 is an interface, so record what each field holds as precisely as version 1 is recorded.
- **Acceptance checks:**
  - The leak test passes as a test (AGENTS.md, Conventions: Tests), with its per-variant counts in Result.
  - Version 2's records against the sim and the tracker on random games, as `record.test.ts` does for version 1. Every field holds what the player is shown, or the prior, never the opponents' true sets.
  - The calcs on the prior, on ≥8 random games: each nonzero calc equals @smogon/calc run directly on the prior set it names. Report the share of opposing mons whose prior set wasn't the true one.
  - The tensorizer: shapes, masks and ids are tested on real records. Records round-trip through the transport at version 2, and each end refuses another version.
  - The cost: 3 runs within 10% of their median, with load averages and the per-phase breakdown. Result gives the D7 and D10 verdicts against T07's learner estimate, both provisional as in T09.
  - `node --test 'worker/**/*.test.ts'`, `uv run pytest` and `tsc -p tsconfig.json` pass. Version 1's tests still pass.
- **May change:** `worker/skeleton/env.ts`, `worker/skeleton/record.ts`, `worker/skeleton/record.test.ts`, `worker/skeleton/vocab.ts`, `worker/skeleton/drive.ts`, `worker/skeleton/frames.ts`, `worker/calc/`, `worker/obs/`, `tyche/transport/`, `tyche/obs/`, `docs/areas/env-workers.md`, `tasks/T16-observation/`.
  - The worker's entry point, `worker/skeleton/main.ts`, is T14's. Give version 2 its own entry point in `worker/obs/`, and let `tyche/transport/` start either one. `frames.ts` takes the record version from `record.ts` today, so a version 2 entry point needs it to carry the version per pipe.
  - Keep `Env`'s public interface working for `main.ts` and T14's mask check: the constructor's config, including `games`; `collect`, `encode`, `apply`, `slots`, `ended`, `stats`, `resetStats`, `decisions` and `counts`; `drive.ts`'s `step` and `randomLegal`; and `frames.ts` as `main.ts` uses it.
  - Version 1's hello keeps its `vocab` (species, moves, hash) unchanged: `tyche/skeleton/eval.py` refuses T09's checkpoint on any other, and T14 runs that checkpoint. Items, abilities and anything else version 2 needs get ids of their own.
- **Limits:** up to six sessions, no paid services. Take the timed runs on the user's Mac, under the timing lock (AGENTS.md, Conventions: Timed runs); a cloud session can't take that lock.
- **Stop and report if:**
  - version 2 at 12 processes costs more than ~6.3 ms per decision per process (median of 3 runs), which fires D7's calc revisit trigger;
  - a field the observation needs can't be built without information the player isn't shown;
  - the leak test fails in a way that needs changing D7's prior rule.
- **Watch for** (final review of PR #12, 2026-11-28). Context, not added requirements; use your judgment:
  - Paired-game variants that change a spread or nature diverge at the first damage line, so they may compare little beyond Team Preview and turn 1. Variants on an unrevealed move, item or ability run deeper. The per-variant counts in Result show the difference.
  - `encode` in `env.ts` reads the turn from the sim (`d.slot.game.battle.turn`). It's public, but a rebuild from the logged stream has no sim to read, so version 2 takes its fields from the tracker and the request.
  - Prior sets change as an opponent reveals its set, and with them the calc cache keys. T09's calcs hit the cache on ~72% of lookups on v1's training teams (1,001 random games, 2026-11-28), so version 2's calc time may rise.
  - T19 builds against your tensor format in parallel. Putting its keys, shapes and widths in Progress once they're fixed saves it guessing.

## Progress

### 2026-11-29, session 1: reviewed

State: done
Verified: `tsc -p tsconfig.json`, `node --test 'worker/**/*.test.ts'` (24) and `uv run pytest` (14) pass on the branch head.
Fixes from review pass 2 (two Opus reviewers, one on leaks and one on the rest), each in Result: the leak test checks every fed request is the player's own and stops the paired comparison only at a differing stream line; the tensor purity test checks records one at a time; the Hidden Power variant changes the type; Flung and Bug Bitten berries are kept out of the prior. Docs: the Mega combination case is under For integration as a question for planning. A Sonnet pass on those fixes found only a misplaced comment, fixed.
Pending: none.
Next: a planning session integrates the PR (workflow.md, Stage 1).
Reviewed: user, passes 1 and 2 (2026-11-28 and 29), fixes in 55635e0, 56643b3 and the commit of this entry

### 2026-11-28, session 1: review pass 1 fixed

State: done
Verified: `tsc -p tsconfig.json`, `node --test 'worker/**/*.test.ts'` (23) and `uv run pytest` (14) pass on the branch head.
Fixes from review pass 1 (Opus, high), each in Result:
- Skill Swap: Showdown writes `-activate|SOURCE|Skill Swap|...` with no `move:` prefix, so the builder never saw it, and it looked only at an opposing subject. Now both mons are marked replaced and each one's pre-swap ability is taken as its base; Mummy and Lingering Aroma likewise. Scripted test, both directions, which fails without the fix.
- Leak test: the logged lines must match the player's channel extracted from the battle's full log. Before, a wrong channel fed by the env passed.
- `calcs.test.ts` asserts 0 differences, not under 0.1%.
- `record.test.ts` checks the field, side conditions, the actives' volatiles, types and boosts, and event HP signs against the sim.
- Docs: the bench plays the same seeds and teams at either version, not the same games; `EnvConfig.games` returning undefined now closes a slot; the constructor type can't tell own sets from the opponent's; Hidden Power types merge in combination keys (none in v0).
Pending: review pass 2.
Next: pass 2 when the user asks; then the `Reviewed:` line.

### 2026-11-28, session 1: done

State: done
Verified: the acceptance checks in Result, on the branch head: `tsc -p tsconfig.json`, `node --test 'worker/**/*.test.ts'` (22) and `uv run pytest` (14) pass, including the leak test; the timed runs are `results/bench-12.jsonl` (3 runs per version within 10% of their medians). Inputs: Showdown 29f2d99, pool v1, library v0.
Pending: none. The review passes (workflow.md, Task session, step 7).
Next: the user's review; fixes from it go on this branch.

### 2026-11-28, session 1: builder, tests and tensors

**Tensor format for T19**, fixed as of this entry: env-workers.md (Tensors) on this branch has the keys, shapes and features. In short: the stand-in's keys and shapes, plus `event_xids` (b, 16, 2: item, ability). Widths: `field` 83, mon tokens 129 (the first 24 are the mon's calcs, move j against each of the other side's 6 at 6j + k, as the stand-in's), moves 90 (the last 6 are its calcs), events 13. Embedding sizes: species 1,520, moves 940, items 590, abilities 324, event types 41 (`Tensorizer.widths()`). Opposing mons are ordered active first, so calcs keep the opposing active at k = 0; own mons are in the request's order (switch logit j is own mon j).

### 2026-11-28, session 1: claimed

Verified: inputs exist at 02a09d0 (pool v1, library v0, T09's worker, T07's tokens); D7 and D10 are decided. T14 has no branch on `origin` yet, so the entry point follows T14's brief for the game schedule.

## Result

**Record version 2 is built and passes the leak test, and no stop condition was hit.** At 12 worker processes the env runs **10,136 decisions/s on version 2, 1.19 ms per decision per process** (median of 3 runs within 0.6%), against 11,380 (1.06 ms; within 6.1%) on version 1 with the same seeds and teams. The difference, +0.13 ms, is mostly record building. That is ~5.3× T07's 33-token learner estimate: D7's calc revisit trigger (~6.3 ms) doesn't fire, and the env isn't within D10's ~3× (~2.1 ms), so collection stays synchronous. Both verdicts are provisional, as in T09 (Cost). On v1's training teams no opposing mon lacked a consistent library set once an Air Balloon bug was fixed, and 0 of 130,837 nonzero calcs differ from calcs on the prior set.

What was built is in [env-workers](../../docs/areas/env-workers.md) (Record, version 2; Tensors; Leak test). All figures: 2026-11-28, M4 Max, Showdown 29f2d99, Node 24.22.3, pool v1's 40 training teams, library v0, random legal actions.

### Leak test

All three parts pass, as tests (`worker/obs/leak.test.ts`, `tyche/obs/test_obs.py`). The counts here and below are what the test run on the branch head prints:

- **Constructor:** `Builder(side, own sets, library, tally)`; a call passing opposing sets fails `tsc` (`@ts-expect-error` in `leak.test.ts`).
- **Rebuilt from the stream:** 12,255 records from 100 full games, all bit-identical. Each game's logged lines match the player's channel extracted from the battle's full log (added after review pass 1).
- **Paired games,** one opposing mon changed, p1's records compared up to the first line where p1's streams differ (`|t:|` clock lines left out):

| Variant | Pairs | Decisions compared | Of them after turn 1 |
|---|---|---|---|
| Spread (two EVs swapped) | 6 | 81 | 68 |
| Nature | 6 | 382 | 334 |
| An unrevealed move | 6 | 238 | 213 |
| Item | 6 | 217 | 186 |
| Ability | 6 | 270 | 234 |
| Hidden Power's type | 6 | 247 | 213 |
| Urshifu's forme (Rapid-Strike to Single Strike) | 5 | 48 | 35 |

  The test caps it at 6 pairs per variant (5 for the forme, since v1's training teams have 5 Urshifu-Rapid-Strike), so this part is small. One Hidden Power pair used to change nothing (a set with the type only in the move's name); pairs whose sets come out equal are now skipped, and each variant must compare decisions after turn 1. The forme and spread changes diverge soonest, at about 10 and 13 decisions per pair; a spread change shows at the first damage line, as the brief expected.
- **Tensors:** bit-identical records give bit-identical tensors, record order doesn't leak between records, and the input isn't changed.
- **Power,** one-off edits, reverted:
  - Planting the true opposing item into the record made the rebuild fail at decision 0 and the paired item variant fail at its first decision.
  - Feeding p1 Showdown's omniscient channel (review pass 1's plant, in `worker/sim/battles.ts`) passed both stream parts before the channel check; with it, both fail.
  - Feeding each player the other's requests (review pass 2's plant) passed both before requests were checked; now both fail. The paired part also stopped at any differing input, requests included; it now stops only at a differing stream line.
  - A tensorizer scaling by the batch's maximum (review pass 2's plant) passed the purity test; tensorizing records one at a time now catches it.

### Records against the sim, and calcs on the prior

- **Records** (`worker/obs/record.test.ts`, 12 random games, 2,076 records): 7,348 PP checks, and 4,539 opposing items, 3,642 abilities and 17,613 moves the record calls revealed, all as the sim holds them; fainted opposing mons' abilities are skipped (env-workers.md, Gotchas: a fainted Mega reverts). Since review pass 1 it also checks weather, terrain, Trick Room, hazards and screens (387 records with weather or terrain, 1,473 hazards), the actives' volatiles, types and boosts (198 volatiles), and the sign of 7,174 damage and heal events. `noPrior` is 0. Scripted games cover an item handed over by Trick, Skill Swap from either side, and a berry Flung at a mon.
- **Calcs on the prior** (`worker/obs/calcs.test.ts`, 8 random games): **0 of 130,837 nonzero calcs differ** from calcs on the prior set the builder chose, with the sim's state for what the player sees, except opposing HP and which attributes count as revealed, which come from the tracker; the test asserts 0. Its expected values reuse the builder's prior and the tracker's HP and reveal flags, repeat the builder's fallbacks, and go through the same `Calcs.compute`, so it checks how the inputs reach the calc. The choice of set is tested apart (`prior.test.ts`).
- **The prior set isn't the true set** for 3,764 of 5,574 (opposing mon, decision) pairs (67.5%), counting spread and nature; its item, ability or moves differ for 2,916 (52.3%). At each mon's last decision of its game, 69 of 132 (52%).
- **No consistent set on training teams:** two of the first three timed version 2 runs counted one mon each. The cause: Showdown announces an Air Balloon (`-item` with no `[from]`) before the line that hands it over by Trick, so the builder took a tricked balloon as the mon's own item. Items shown without `[from]` now count only at the next build, unless a hand-over came first. After the fix: 0 in 11,206 random games (scratch runs of 3,203 and 8,003 games, not kept), 0 in the final timed runs, and a scripted Trick case in `record.test.ts` that fails without the fix.

### Cost

`tyche/obs/bench.py` (a copy of T09's with `--record`), 12 workers of 32 battles, Python answering at random, 10 s warm-up and a 30 s window, versions interleaved under the timing lock (`results/bench-12.jsonl`, `.log`). Runs with the same index use the same seeds and teams at either version; the random actions are drawn in batch-arrival order across workers, so the games themselves differ. PRI 31, no run flagged.

| Run | Version 1 decisions/s | Version 2 decisions/s | Other cores (v1, v2) | Load average, start of v1 → end of v2 |
|---|---|---|---|---|
| 0 | 11,714 | 10,172 | 0.7, 0.6 | 13.2 → 14.7 |
| 1 | 10,684 | 10,077 | 1.4, 0.8 | 14.7 → 16.4 |
| 2 | 11,380 | 10,136 | 0.7, 0.8 | 16.4 → 18.3 |
| Median | 11,380 (runs within 6.1%) | 10,136 (within 0.6%) | | |

ms per decision per process, the median over runs of the median over workers:

| Phase | Version 1 | Version 2 | T09, version 1 on v0's teams (2026-11-26) |
|---|---|---|---|
| Sim | 0.273 | 0.280 | 0.263 |
| Tracking (with version 2's reveal and event bookkeeping) | 0.048 | 0.058 | 0.047 |
| Calcs | 0.699 | 0.702 | 0.737 |
| Record building | 0.019 | 0.124 | 0.019 |
| Transfer | 0.017 | 0.023 | 0.017 |
| Total (window / decisions) | 1.056 | 1.187 | 1.085 |

- **Calcs barely moved:** 103 per decision on both, with 70.7% of lookups cached on version 2 against 72.0% on version 1 (medians). Why prior sets cost so little cache wasn't investigated.
- **The record costs 0.12 ms,** 10% of a decision. Version 2's record is 6,492 bytes against 1,912, which adds ~0.006 ms of transfer.
- **Against the budget** (plan.md, Compute): 1.19 ms is under the ~2.1 ms at which the env comes within D10's ~3× of T07's 33-token learner estimate (1,903 decisions/s), and far under the ~6.3 ms at which it would bound the M4 Max. 10,136 / 1,903 = 5.3×, against T09's 5.8×.
- **Provisional:** the learner rate is still T07's estimate (T11 measures it), the players are uniformly random, and the full observation (the evidence features) adds more.
- **Attempts:** five sets were taken. The first, on the code before the Air Balloon fix (`results/bench-12-prefix.*`), passed the 10% bar (8,881 and 10,349 decisions/s, within 1.2% and 1.0%) while 1.7–2.3 other cores were busy, and counted the 2 mons that led to the fix. Three sets on the final code each had one run off its median by more than 10%. In `-noisy` and `-straddle` (12.3% and 23%) a desktop app was using 2–3 cores (seen in `ps`, not in the result files, which show up to 3.5 other cores in a window); the user closed it during `-straddle`. In `-c`, one version 2 run was 10.6% off, with 1.8 other cores busy. The fifth set is the one above. Version 2's medians in the other three were 9,039, 9,921 and 9,822 (4.7–5.2× the learner estimate), so 5.3× is the quietest machine's figure; the verdicts hold for all four. No version 2 run on the final code counted a mon without a consistent set.

### Not done, and limits

- Left to later, per the brief: the evidence features, the second leak test (player against spectator stream), D7's 1760 fallback, and T10's tracker fixes. Held-out teams will count `noPrior` mons (team-pool.md).
- Fields the raw tracker gets wrong stay wrong (env-workers.md, Gotchas): a fainted Mega's ability, own PP during a locked move (the last recorded value), a hidden forme's types (its base species'). Opposing `stats` are 0: the prior's spread isn't turned into stats.
- Mechanics outside v1's training teams (review pass 2's scratch runs, ~300 random games on teams built for them): nothing threw, but with Zoroark and Imposter on the viewer's side the tracker misattributes moves (env-workers.md, Gotchas). Bug Bite and Pluck are handled by reading Showdown's code, not tested.
- The timed runs predate both review passes' fixes. Those change the builder only on lines that replace an ability or put another mon's berry on a mon, which no v1 training team produces.
- The tensor scalings (divisors in env-workers.md, Tensors) are first guesses, not tuned.
- The entry point's `games` list follows T14's brief; T14 had no branch to follow (For integration).

## Outputs

Setup as in AGENTS.md (Conventions), then from the root, with `nvm use` in the same command. The code and the record and tensor formats are in [env-workers](../../docs/areas/env-workers.md).

The acceptance tests (the leak test is `worker/obs/leak.test.ts` and the tensor half of `tyche/obs/test_obs.py`; the calcs on the prior and the prior-set share are `worker/obs/calcs.test.ts`, which prints them):

```bash
node --test 'worker/**/*.test.ts'
```

```bash
uv run pytest
```

```bash
node vendor/pokemon-showdown/node_modules/typescript/bin/tsc -p tsconfig.json
```

The static tables, if the pin or the vocab changes (`dex.test.ts` fails until they're rewritten):

```bash
node worker/obs/dex.ts
```

The cost, under the timing lock via this folder's `timed.sh` (a copy of T09's, owner T16), versions interleaved so both see the same load. `bench.py` appends to `--out`, so give a rerun a new file:

```bash
tasks/T16-observation/timed.sh zsh -c 'for i in 0 1 2; do for v in 1 2; do uv run python -m tyche.obs.bench --out tasks/T16-observation/results/bench-12.jsonl --record $v --workers 12 --runs 1 --start $i || exit 1; done; done' > tasks/T16-observation/results/bench-12.log 2>&1
```

## For integration

- **For a decision (D7, team-pool.md):** a Mega combination's sets can differ in base ability, so team-pool.md's "what the protocol reveals is fixed within a combination" doesn't hold for them. Once a Mega's base ability is shown, D7's file-order rule can pick a lighter consistent combination than "the consistent combination with the most summed weight" (8 of 2,053 single reveals in library v0, review pass 2). The code follows file order. Selecting on each combination's consistent weight would follow the other wording; a Mega's base ability is rarely shown in singles, so either is fine.
- **plan.md, Compute,** a bullet after the one on T09's skeleton ("The learner bounds the M4 Max. ..."):
  `- T16's record version 2 (the first cut of the observation, calcs on D7's prior) ran ~10.1k env decisions/s on 12 worker processes (median of 3 runs within 0.6%; 2026-11-28), with Python answering at random. Per decision per process: sim 0.28 ms, tracking 0.06, calcs 0.70, record 0.12, transfer 0.02, 1.19 ms in all, against 1.06 for version 1 with the same seeds and teams. That is ~5.3× T07's 33-token learner estimate.`
- **decisions.md, D7, Revisit:** after "(the skeleton: not env-bound, ~5.8× T07's 33-token learner estimate; T09, 2026-11-26)", add "; record version 2, the first cut: ~5.3×, 1.19 ms per decision per process (T16, 2026-11-28)".
- **decisions.md, D10:** replace "(not yet within 3×; the full observation builder is measured next)" with "(not yet within 3×: T16's first cut of the observation measured ~5.3×, 2026-11-28; the full observation is measured next)".

- **AGENTS.md, Current state,** append to the line's last sentence: "Record version 2, the first-cut observation with calcs on D7's prior, is merged ([T16](tasks/T16-observation/README.md)): its builder in `worker/obs/` and its tensors in `tyche/obs/` ([env-workers](docs/areas/env-workers.md))."
- **AGENTS.md, Areas,** the Env workers row:
  `| Env workers | Walking skeleton (record v1, 288 calcs on true sets) and record v2 (first-cut observation, calcs on D7's prior, leak test), transport for both | \`worker/sim/\`, \`worker/calc/\`, \`worker/skeleton/\`, \`worker/obs/\`, \`tyche/transport/\`, \`tyche/obs/\` | [env-workers](docs/areas/env-workers.md) |`
- **env-workers.md is ~200 lines,** past AGENTS.md's ~150. A split that keeps each part whole: `env-workers.md` (status, code, transport, record version 1, commands, gotchas) and a new `docs/areas/observation-record.md` (record version 2, tensors, static tables, leak test), linked from the row. Not done here, since the brief lists only env-workers.md.
- **The tracker swap moved.** Both versions now construct the tracker in `worker/obs/tracker.ts` (`newClient`), which `env.ts` imports. In checklist.md, Joining the parts (Later in Phase 1), replace "swap `env.ts` to T10's layer" with "swap `newClient` in `worker/obs/tracker.ts` to T10's layer", and in its Ready list, T10's "swapping to the layer is an import change" holds with `worker/obs/tracker.ts` for `env.ts`. T10's brief points at `env.ts` three times (Inputs: the NatDex `Generations` filter, now in `tracker.ts`; Deliverables and its constructor note: the swap): once T16 merges, those are `worker/obs/tracker.ts`, and `newClient(side)` is the one constructor call.
- **T14's game schedule:** T14 had no branch when this was built. `worker/obs/main.ts` takes `games: [{seed, teams}, ...]` (game i plays `games[i]`, then the worker plays nothing more), and `EnvConfig.games` may now return null to close a slot. If T14's schedule format differs, `worker/obs/main.ts` should take T14's. For max-damage on version 2, the opposing active is always calc column 0 (`calcs[0][0][j][0]`), and `active[6]` says whether there is one.
