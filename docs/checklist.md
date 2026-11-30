# Checklist

What's in flight. Only planning sessions edit this file ([workflow.md](workflow.md)).

Updated 2026-11-29 (T14 and T16 integrated; strategic review taken).

## Milestone

Phase 1 exit ([plan.md](plan.md), Phases).

## Next replan

When T11 or T10 has a `Reviewed:` line, or any task stops on a stop condition (workflow.md, Task session). Other PRs with a `Reviewed:` line merge at that replan: the next step on the v0-lite path, the batch env, waits on T11 anyway, and T20 waits on T10. Once T11 is in, brief the batch env (Later in Phase 1). If T17, T19 and T21 aren't all in by then, replan again once they are, since its calibration run needs them. Once T10 is in, brief T20. Once the batch env has merged with its calibration run, brief the v0-lite run (For the v0-lite brief).

## Needs you

- **T18's provider account:** when you want T18 to run, set up the account and payment for a rented box and give the session access from your Mac (T18, Limits).

- **v0-lite's bar, proposed now** (strategic review, 2026-11-29). plan.md's default is ≥60% of 1,000 duplicate games against max-damage, and this checklist said to set the bar from the calibration run, which puts a decision between that run and v0-lite. Version 2's max-damage reads D7's prior, whose item, ability or moves are wrong for 52% of opposing mon-decisions (T16), so it is weaker than version 1's, and the 3-hour calibration run may clear 60% without showing whether PPO keeps improving over days. Recommendation: pre-register now that v0-lite passes if its final checkpoint wins ≥60% against version 2's max-damage on the training teams and beats its own checkpoint from 24 hours in, by a one-sided test on 500 duplicate pairs scored as pairs (α = 0.05). This changes plan.md's Phase 1 text.
- **D10 during v0-lite.** If T11 measures the learner above ~3,400 decisions/s, version 2's env is within D10's ~3×, and D10 says to switch to asynchronous collection: more work in the batch env to save ~15% of wall time at the env's current ~5.3× (D10), and up to ~25% at 3×. Recommendation: v0-lite runs synchronous whatever T11 measures, and the switch comes after it. That edits D10.
- **D7's allowlist in training.** D7 says the builder fails on any message type outside the allowlist; with T10's layer in every training worker, one unexpected type would end the run. Recommendation: in training, the game that hits one is dropped and counted and its worker restarted; tests and T20's harness fail on it. That makes D7's wording concrete.

Answered 2026-11-27: T12's usage-matched selection is accepted (decisions.md, D4); Pokémon Champions content is out of scope, since the bot plays only `gen9nationaldex` as the pin defines it; the ~$5 rented benchmark is approved (T18).

Answered 2026-11-28: the held-out filter is code in PR #12 (`loadPool`); the calibration run moves from T16 to the batch env; T10 is split into the layer (T10) and ground truth (T20); the prior-confidence feature and v0-lite's scope (resampling in, aux heads deferred) are approved.

Answered 2026-11-29: a Mega combination's weight is its whole weight, as the code does (decisions.md, D7).

## Active

- T15: ladder-pool write-up. [Brief](../tasks/T15-ladder-writeup/README.md). Starts on or after 2026-12-10 22:52 UTC, on your Mac. T13's hourly job collects until then; any session can check it with `tasks/T13-ladder-monitor/job.sh status`.

## Ready

Six can start now, each in its own session (`/do-task T11` and so on); T18 waits for the provider account (Needs you). Their May change paths are disjoint, except that T10 and T22 both edit `docs/areas/observation-builder.md`: T10 adds a Tracker layer section, T22 edits Prior and Leak test, and both may touch Status. If you run fewer at once, take them in this order: the first four are on the v0-lite path, and T11 and T19 take timed runs on your Mac under the timing lock.

- T11: PPO learner, toy checks, and the learner's rate on MPS measured, replacing T07's estimate. [Brief](../tasks/T11-learner/README.md). Up to three sessions, the longest; the batch env's brief waits on it.
- T19: the 5M net, on T16's tensors. [Brief](../tasks/T19-net-v0/README.md). Policy, value and lead heads; the aux heads wait for a labels design.
- T17: D4's set resampling, wired into `drawGame` behind an option. [Brief](../tasks/T17-set-resampling/README.md). Small. A v0-lite prerequisite: without it Team Preview identifies each of the 40 training teams, and the net can memorize their sets instead of reading the prior.
- T21: max-damage and the eval runner on record version 2, and held-out teams. [Brief](../tasks/T21-eval-v2/README.md). One session; the calibration run evaluates against its max-damage.
- T10: tracker fix layer, swapped in through `newClient` in `worker/obs/tracker.ts`. [Brief](../tasks/T10-tracker-layer/README.md). Small. v0-lite takes it if it has merged before the calibration run starts; T20 waits on it.
- T22: D7's 1760 fallback and the second leak test (Phase 1 exit). [Brief](../tasks/T22-fallback-leak2/README.md). Off the v0-lite path: it can land while v0-lite trains.
- T18: rented env and learner benchmark, ≤$5. [Brief](../tasks/T18-rented-env-bench/README.md). It needs you to set up the provider account and payment, and runs from your Mac. Nothing before Phase 2 waits on it.

## Later in Phase 1

Briefed once their inputs exist (plan.md, Phase 1):

- **T20: ground truth,** moved out of T10's brief on 2026-11-28 (full text at 7d169b1). Briefed once T10 is in; not a v0-lite prerequisite. Phase 1's Ground truth exit (plan.md):
  - A harness that records games (its own copy of `Game` from `worker/sim/battles.ts`, to merge back later), replays them for the sim's state, and diffs the tracked state as T08's `compare.py` does, on the fields T08 compared plus own-side PP and the sleep and toxic counters.
  - On ≥10k random-player games from new seeds (not T08's 0–499): every mismatch class with its cause (tracker bug, unsupported content, or information the player isn't shown) and count, under 0.5% of decisions with a tracker-bug or unsupported-content mismatch, and for each class tied to one mechanic, the share of decisions where that mechanic is present. Also on max-damage games (T14's baseline). No mismatch beyond hidden information is the bar at Phase 2's online gate, not here.
  - No throws and no message type outside the layer's allowlist on those games and on T04's 1,100 replays, with the final layer. The harness reruns from Outputs on a clean checkout with identical counts, and `tsc -p tsconfig.json` passes.
  - A scripted-scenario suite passing as tests: Wish, Healing Wish and Lunar Dance; Future Sight into a faint; two-turn moves; Transform and Imposter on both sides; Illusion breaking, fainting in disguise, and the player's own; Mega Evolution and Z-Moves; Regenerator; Gastro Acid; Yawn; type changes; `-*` formes.
  - Illusion re-attribution at `|replace|` in T10's layer, and the harness commands and remaining mismatch classes in observation-builder.md.
- **The Python batch env,** briefed once T11 is in, against its env protocol. It joins T09's transport and T16's tensors to T11's learner, with T17's resampling on for training. It logs training's `[Invalid choice]` rate and decisions per game, since self-play game lengths are unmeasured and set games/day. The 1M-request fuzz is at Phase 2's online gate.
  - The parts arrive joined: T10 swaps its layer in, T17 wires resampling into `drawGame`, and T21 moves max-damage and the runner to version 2. So the calibration run trains and evaluates as v0-lite will.
  - It also owns what a multi-day run needs (strategic review, 2026-11-29): a worker that throws is restarted and its game dropped and counted, rather than ending the run; a policy that evaluates T19's checkpoints on version 2 through T21's runner; and resuming the run from T11's saved learner state.
  - Before the calibration run, it sets D10's KL and entropy coefficients by a short sweep on NatDex with a small configuration of T19's net. T11's toy-tuned ones are provisional.
  - It ends with v0-lite's calibration run (moved from T16, your call, 2026-11-28), which waits for T17, T19 and T21 to merge but not T10: T19's net on T11's learner through record version 2, on v1's training teams, for a fixed number of training decisions (about 3 hours' worth on the M4 Max, so load from other sessions doesn't move the point), under the timing lock. It reports the curve and 1,000 duplicate games each against random, with ≥75% as a floor, and against version 2's max-damage (T21).
- **The v0-lite run** (plan.md, Phase 1), last. It needs T11, T17, T19, T21, and the batch env with its calibration run. It takes T10's layer if T10 has merged before the calibration run starts (plan.md: the tracker layer as it stands), and T22 can land while it trains. T16's leak test must pass on that observation, and T14's mask check must still hold: it carries across record versions, and reruns after any change to `mask.ts` or `env.ts`'s queued-switch tracking (eval.md, Mask check).
- **For the v0-lite brief** (raised by the strategic review of PR #12, 2026-11-27):
  - The bar: Needs you (v0-lite's bar, proposed now). Report the win rate against max-damage over checkpoints, and on the held-out teams with T21's runner option and T22's fallback. For context, T09's 10-minute checkpoint won 24.2% against version 1's max-damage, which reads true sets (T14).
  - Eval games play the pool's teams as given, not resampled: resampling is a training device, and the bar is about real teams (planning session, 2026-11-29).
  - Pre-register diagnostics before the run: value explained variance, entropy, KL and clip fraction, self-play turns per game, the cap-hit rate, and win rates against random and earlier snapshots. Pre-register a 24-hour early read with a stop rule (for example, no rise against max-damage over the first day's checkpoints, or diagnostics out of range), so a broken run costs a day rather than five. Pre-register one fallback rerun (for example, faint-differential reward shaping, or weaker regularization), so that a miss is read before Phase 1 goes back to planning.
  - Set the run's length in training decisions, not days. Say whether it holds the timing lock (holding it blocks every other timed run for its length), keep the Mac awake, and say which sessions may run beside it: T20's 10k-game harness is CPU-heavy.
- The full observation: the evidence features, and D7's option of expected damage over the top few consistent combinations. After T20. The second leak test moved to T22 (2026-11-29).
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
