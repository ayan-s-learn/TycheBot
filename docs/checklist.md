# Checklist

What's in flight. Only planning sessions edit this file ([workflow.md](workflow.md)).

Updated 2026-11-29 (T14 and T16 integrated).

## Milestone

Phase 1 exit ([plan.md](plan.md), Phases).

## Next replan

When any of T10, T11, T15, T17, T18, T19 or T21 has a `Reviewed:` line or stops on a stop condition (workflow.md, Task session). Once T10 is in, brief T20. Once T10, T11, T17, T19 and T21 are in, brief the batch env (Later in Phase 1). Once it has merged with its calibration run, brief the v0-lite run (For the v0-lite brief).

## Needs you

- **T18's provider account:** when you want T18 to run, set up the account and payment for a rented box and give the session access from your Mac (T18, Limits).
- **D7's prior on a Mega combination** (T16): the sets of a Mega combination can differ in base ability, since the weights ignore it. Once a Mega's base ability is shown, some of a combination's sets are inconsistent, and D7 doesn't say whether "the consistent combination with the most summed weight" counts its whole weight (what the code does) or only its consistent sets'. The two pick differently in 8 of 2,053 single reveals in library v0, and singles rarely shows a Mega's base ability. Recommendation: keep the code, and add to D7 "A combination's weight is its whole weight, even when a revealed base ability rules out some of a Mega combination's sets." With the answer, team-pool.md's "fixed within a combination" line gets the Mega exception too.

Answered 2026-11-27: T12's usage-matched selection is accepted (decisions.md, D4); Pokémon Champions content is out of scope, since the bot plays only `gen9nationaldex` as the pin defines it; the ~$5 rented benchmark is approved (T18).

Answered 2026-11-28: the held-out filter is code in PR #12 (`loadPool`); the calibration run moves from T16 to the batch env; T10 is split into the layer (T10) and ground truth (T20); the prior-confidence feature and v0-lite's scope (resampling in, aux heads deferred) are approved.

## Active

- T15: ladder-pool write-up. [Brief](../tasks/T15-ladder-writeup/README.md). Starts on or after 2026-12-10 22:52 UTC, on your Mac. T13's hourly job collects until then; any session can check it with `tasks/T13-ladder-monitor/job.sh status`.

## Ready

Five can start now, each in its own session (`/do-task T21` and so on); T18 waits for the provider account (Needs you). Their May change paths are disjoint, except that T10 and T21 both edit `docs/areas/observation-builder.md`: T10 adds a Tracker layer section, T21 edits Prior, and both may touch Status. T11 and T19 take timed runs on your Mac, under the timing lock, so start them early.

- T11: PPO learner, toy checks, and the learner's rate on MPS measured, replacing T07's estimate. [Brief](../tasks/T11-learner/README.md). Up to three sessions, the longest of these.
- T19: the 5M net, on T16's tensors. [Brief](../tasks/T19-net-v0/README.md). Policy, value and lead heads; the aux heads wait for a labels design.
- T10: tracker fix layer, swapped in through `newClient` in `worker/obs/tracker.ts`. [Brief](../tasks/T10-tracker-layer/README.md). Small, so it merges early; ground truth is T20 (Later in Phase 1).
- T17: D4's set resampling, wired into `drawGame` behind an option. [Brief](../tasks/T17-set-resampling/README.md). Small. A v0-lite prerequisite: without it Team Preview identifies each of the 40 training teams, and the net can memorize their sets instead of reading the prior.
- T21: max-damage and the eval runner on record version 2, held-out teams, and D7's 1760 fallback. [Brief](../tasks/T21-eval-v2/README.md). Moved out of the batch env's and v0-lite's briefs, since T14 and T16 are in.
- T18: rented env and learner benchmark, ≤$5. [Brief](../tasks/T18-rented-env-bench/README.md). It needs you to set up the provider account and payment, and runs from your Mac.

## Later in Phase 1

Briefed once their inputs exist (plan.md, Phase 1):

- **T20: ground truth,** moved out of T10's brief on 2026-11-28 (full text at 7d169b1). Briefed once T10 is in; not a v0-lite prerequisite. Phase 1's Ground truth exit (plan.md):
  - A harness that records games (its own copy of `Game` from `worker/sim/battles.ts`, to merge back later), replays them for the sim's state, and diffs the tracked state as T08's `compare.py` does, on the fields T08 compared plus own-side PP and the sleep and toxic counters.
  - On ≥10k random-player games from new seeds (not T08's 0–499): every mismatch class with its cause (tracker bug, unsupported content, or information the player isn't shown) and count, under 0.5% of decisions with a tracker-bug or unsupported-content mismatch, and for each class tied to one mechanic, the share of decisions where that mechanic is present. Also on max-damage games (T14's baseline). No mismatch beyond hidden information is the bar at Phase 2's online gate, not here.
  - No throws and no message type outside the layer's allowlist on those games and on T04's 1,100 replays, with the final layer. The harness reruns from Outputs on a clean checkout with identical counts, and `tsc -p tsconfig.json` passes.
  - A scripted-scenario suite passing as tests: Wish, Healing Wish and Lunar Dance; Future Sight into a faint; two-turn moves; Transform and Imposter on both sides; Illusion breaking, fainting in disguise, and the player's own; Mega Evolution and Z-Moves; Regenerator; Gastro Acid; Yawn; type changes; `-*` formes.
  - Illusion re-attribution at `|replace|` in T10's layer, and the harness commands and remaining mismatch classes in observation-builder.md.
- **The Python batch env,** joining T09's transport and T16's tensors to T11's learner interface, with T17's resampling on for training. It logs training's `[Invalid choice]` rate and decisions per game, since self-play game lengths are unmeasured and set games/day. The 1M-request fuzz is at Phase 2's online gate.
  - The parts arrive joined: T10 swaps its layer in, T17 wires resampling into `drawGame`, and T21 moves max-damage and the runner to version 2 (moved out of this brief, 2026-11-29). So the calibration run trains and evaluates as v0-lite will.
  - It ends with v0-lite's calibration run (moved from T16, your call, 2026-11-28): T19's net on T11's learner through record version 2, on v1's training teams, for a fixed number of training decisions (about 3 hours' worth on the M4 Max, so load from other sessions doesn't move the point), under the timing lock. It reports the curve and 1,000 duplicate games each against random, with ≥75% as a floor, and against version 2's max-damage (T21).
- **The v0-lite run** (plan.md, Phase 1), last. It needs T10, T11, T17, T19, T21, and the batch env with its calibration run. T16's leak test must pass on that observation, and T14's mask check must still hold: it carries across record versions, and reruns after any change to `mask.ts` or `env.ts`'s queued-switch tracking (eval.md, Mask check).
- **For the v0-lite brief** (raised by the strategic review of PR #12, 2026-11-27):
  - Set the bar from the batch env's calibration run and T14's skeleton-against-max-damage result, not only plan.md's default of 60%: T09's 10-minute checkpoint won 24.2% against version 1's max-damage, which reads true sets (T14). Also require the win rate against max-damage to rise over checkpoints, and report it on the held-out teams, with T21's runner option and 1760 fallback.
  - Whether eval games resample sets: T17 plays a `games` schedule as given.
  - Pre-register diagnostics before the run: value explained variance, entropy, KL and clip fraction, self-play turns per game, the cap-hit rate, and win rates against random and earlier snapshots. Pre-register one fallback rerun (for example, faint-differential reward shaping, or weaker regularization), so that a miss is read before Phase 1 goes back to planning.
  - Set D10's KL and entropy coefficients by a short sweep on NatDex with a small configuration of T19's net. T11's toy-tuned ones are provisional.
- The full observation: the evidence features, the second leak test (player against spectator stream), and D7's option of expected damage over the top few consistent combinations. After T20.
- The aux heads and their training labels: what labels the env emits, and how that channel stays out of the observation.
- The SPRT for the eval runner (plan.md, Evaluation: Tests), before Phase 2's comparisons. It reads T14's per-pair outcomes.
- Merging T20's copy of `worker/sim/`'s game driver back into it.

## For a later replan

Raised by the strategic review of PR #8 (2026-11-26), not yet planned:

- D4: grow the Phase 2 pool toward 200–300 teams, sized from T12's count of what the sources yield. mikumiku trained on ~1,260. T12 counted 650 distinct teams that validate as OU from the NatDex tour dumps and sample teams: 191 first posted in 2026, 147 since April, 97 of unknown date (T12, Result).
- D2: restate the gate so the Rust engine comes only after cheaper levers (the 68-calc set, fewer PPO epochs, a calc fork, a modest budget increase), and recalibrate it after the trial.
- Phase 2's experiments: ablate the calcs (288 against 68 against none) ahead of the token A/B, since mikumiku reached #1 with no calcs and they cost ~59% of a decision at 12 processes on record version 2 (0.70 of 1.19 ms; T16, plan.md, Compute). Consider running the token A/B rented.
- Play-time search cost on Showdown (`sim/state.ts` serialize and deserialize per rollout), D2's second trigger. A microbenchmark fits in Phase 1's slack.
- D9's open question on "held" (decisions.md, D9).
- Whether to register a bot account early and play ~100 rated games with a poke-env heuristic player, to measure queue times and the client before the online gate. Your call.

## Blocked

- T03: S2 server game replayed in-process. [Brief](../tasks/T03-server-replay/README.md). Waits for the online gate before Phase 2's rated games (plan.md, Phases); deferred 2026-11-25.

## Done

- T16: observation, first cut. Merged 2026-11-29 ([PR #13](https://github.com/ayan-s-learn/TycheBot/pull/13)): record version 2 with calcs on D7's prior, the first leak test passing; ~10.1k env decisions/s at 12 processes, 1.19 ms per decision per process, ~5.3× T07's learner estimate, so neither D7's calc revisit nor D10's switch fires. Notes in [observation-builder](areas/observation-builder.md).
- T14: baselines, eval runner and sampled mask check. Merged 2026-11-29 ([PR #14](https://github.com/ayan-s-learn/TycheBot/pull/14)): on record version 1, max-damage won 98.6% against random and T09's checkpoint 24.2% against max-damage; the mask check passed on 40,194 requests. Notes in [eval](areas/eval.md).
- T12: ~50-team pool and set library. Merged 2026-11-27 ([PR #11](https://github.com/ayan-s-learn/TycheBot/pull/11)): pool v1, 50 teams with 10 held out; library v0, 1063 sets over 103 species. Notes in [team-pool](areas/team-pool.md).
- T13: ladder-pool monitor, setup. Merged 2026-11-27 ([PR #10](https://github.com/ayan-s-learn/TycheBot/pull/10)). The hourly job has run since 2026-11-26; the write-up is T15.
- T09: walking skeleton. Merged 2026-11-27 ([PR #9](https://github.com/ayan-s-learn/TycheBot/pull/9)): ~11.1k env decisions/s at 12 processes, ~5.8× T07's learner estimate, so neither D7's calc revisit nor D10's asynchronous collection fires yet; the policy beat random in 982 of 1,000 games. Notes in [env-workers](areas/env-workers.md).
- T01: toolchain. Merged 2026-11-24 ([PR #1](https://github.com/ayan-s-learn/TycheBot/pull/1)) and recorded in AGENTS.md (Conventions).
- T05: stub pool. Merged 2026-11-25 ([PR #2](https://github.com/ayan-s-learn/TycheBot/pull/2)); notes in [team-pool](areas/team-pool.md).
- T04: replay corpus. Merged 2026-11-25 ([PR #3](https://github.com/ayan-s-learn/TycheBot/pull/3)); turns per game in plan.md (Compute).
- T02: S1 sim throughput. Merged 2026-11-25 ([PR #4](https://github.com/ayan-s-learn/TycheBot/pull/4)): `Battle` direct; env numbers in plan.md (Compute).
- T06: S3 damage-calc cost. Merged 2026-11-25 ([PR #5](https://github.com/ayan-s-learn/TycheBot/pull/5)): stop condition met; D7 now keeps all 288 calcs with a revisit trigger (decisions.md, D7).
- T07: S4 MPS throughput. Merged 2026-11-26 ([PR #6](https://github.com/ayan-s-learn/TycheBot/pull/6)): the learner bounds the M4 Max; 5M net under bf16; D9's threshold set at 7 days (decisions.md, D9).
- T08: S6 battle-state tracker. Merged 2026-11-26 ([PR #7](https://github.com/ayan-s-learn/TycheBot/pull/7)): @pkmn/client in the Node workers (decisions.md, D7); edge-case passes added to its README.
