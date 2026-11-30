# T14: Baselines, eval runner and sampled mask check

## Brief

- **Objective:** three of the v0-lite run's prerequisites that need only T09's worker (plan.md, Phase 1). They are the random and max-damage baselines, an eval runner that plays duplicate games as plan.md's Evaluation says, and Phase 1's sampled mask check, which passes before v0-lite. The baselines' results also give context for v0-lite's bar: ≥60% of 1,000 duplicate games against max-damage.
- **Inputs:**
  - Setup (AGENTS.md, Conventions), including Layout, Tests and Python entry points.
  - [env-workers](../../docs/areas/env-workers.md): the transport, record version 1, the actions, and Gotchas. T09's code, merged:
    - `tyche/skeleton/eval.py`: the fixed game list and the Wilson interval;
    - `net.py`: `random_policy`;
    - `worker/skeleton/mask.test.ts`: each action probed on a copy of the battle;
    - `worker/sim/battles.ts`: `drawGame`;
    - `worker/skeleton/env.ts`: `EnvConfig.games`, a hook that deals game i's seed and teams;
    - `tyche/transport/workers.py`: `Worker(index, config)`, which passes any config to the entry point.
    The skeleton's checkpoint is `tasks/T09-skeleton/runs/train-0/net.pt`.
  - plan.md: Evaluation (Opponents, Pairings); Phase 1 (v0-lite's bar; Exit: Action masks); Network v0 (Action head).
  - D7 (hidden information).
  - **Max-damage, decided by the user on 2026-11-27:** a Python policy over the record's `calcs`, so it sees what the record's calcs see. On record v1 that is the opponents' true sets, as in the skeleton. Once calcs move to the prior (T16's record version 2), it is the prior, and at v0-lite it has no hidden information. Read the calcs through one function, so switching to version 2 is a small change. Its rules, unless a test shows one is wrong (then say why in Result):
    - At a move decision, the legal move of the own active (mon 0) with the highest calc against the opposing active (the active one of mons 6–11): `calcs[0][0][j][k]`. Ties go to the lowest index.
    - It Mega Evolves whenever that is legal, and never uses a Z-Move, since the calcs don't cover Z-Moves.
    - When every legal move's calc is 0 (only status moves left, or an immunity), it takes the first legal move.
    - When the move list shrinks (a locked move, Recharge, Struggle), action 0 is the only legal one, while `calcs` slot 0 still describes the first base move (env-workers, Actions). It takes action 0.
    - At a forced switch, it takes the bench mon with the highest calc against the opposing active. At Team Preview, it leads with team slot 1.
    - It never switches voluntarily.
  - Teams: the v1 pool's 40 training teams (`data/pool/v1/teams.jsonl` less `holdout.txt`; team-pool.md), which `loadPool` returns. T09's worker plays them without errors: 2,000 random-player games, 0 `[Invalid choice]` (planning session, 2026-11-27). v1 has no Transform, Imposter or Illusion user, on which the skeleton's calcs throw (env-workers, Status).
- **Deliverables:**
  - `tyche/baselines/`: random (uniform over legal actions) and max-damage, each a policy that maps a batch of records to actions. They sit behind a small protocol that the eval runner, and later the learner's league, call. A T09 checkpoint is wrapped behind the same protocol.
  - **`tyche/eval/`, the eval runner.** It plays agent A against agent B in duplicate pairs (plan.md, Evaluation: Pairings).
    - A pair is two games with the same battle seed and the same team in each seat, with the agents swapped between seats. So each agent plays both teams and both seats, and the two games differ only in which agent holds which seat.
    - The game list is fixed by (seed, worker, game) before games start, as T09's eval does, so a rerun plays the same games.
    - It reports the win rate with a 95% interval, by seat, and the pair outcomes (A won both, split, A lost both). It also reports ties, cut-off games, mean turns, and the workers' `[Invalid choice]` and `[Unavailable choice]` counts.
    - The output is a JSON file whose format you document. The SPRT comes later (checklist, Later in Phase 1); keep the per-pair outcomes in the output, so it can read them.
  - **The worker support duplicate games need:** a game schedule passed through `main.ts`'s config to `EnvConfig.games`. Record version 1 is unchanged.
  - **The sampled mask check, as a rerunnable command.** It draws ≥10k requests from random games and ≥10k from games T09's skeleton policy plays.
    - Each of the 18 actions is probed with `strictChoices` on a clone of the battle (`sim/state.ts`). It reports every legal action the mask leaves out, which must be none, and every masked-in action the sim rejects as `[Invalid choice]`. `[Unavailable choice]` is expected (plan.md, Phase 2: online gate).
    - It counts the request kinds covered: Team Preview, move, forced switch, `trapped`, `maybeTrapped`, Mega, Z-Move, locked move, and the mid-turn queued switch.
    - Any kind with fewer than ~100 occurrences gets scripted requests, built as `mask.test.ts`'s are, or is reported as not covered. `maybeTrapped` likely needs scripting: NatDex OU bans Arena Trap and Shadow Tag (`config/formats.ts` at the pin), and v1 has no Magnet Pull user (2026-11-27).
    - Ultra Burst has no action (env-workers, Actions) and v1 holds no Ultranecrozium Z, so it is out of scope. Say so in the notes.
    - The mask depends on the request and on the queued-switch tracking in `env.ts` (`feed`, `apply`), not on the observation. So the result carries to v0-lite while `mask.ts` and that tracking are unchanged. Say so in the notes, so that any later change to either reruns the check.
  - **Results:** 1,000 duplicate games (500 pairs) each, on v1's training teams:
    - random against random;
    - max-damage against random;
    - the skeleton's checkpoint against random;
    - the checkpoint against max-damage.
  - **docs/areas/eval.md:** the policy protocol, the runner's commands and output format, the max-damage rules, the mask-check command, and gotchas. Propose the AGENTS.md Areas row, and the lines env-workers.md needs for the worker changes, under For integration.
- **Acceptance checks:**
  - Random against random lands within its 95% interval of 50%. A test checks that each pair's two games share the seed and the team in each seat, with the agents swapped.
  - Max-damage's rules are tested on hand-built records, case by case, and it never picks a masked action.
  - The sampled mask check passes: no legal action masked out, on ≥10k requests from each source, with each request kind covered or reported. A rerun from Outputs gives identical counts.
  - The four eval results are in Result, with their commands in Outputs, and a rerun gives identical game lists.
  - Tests (AGENTS.md, Conventions: Tests) and `tsc -p tsconfig.json` pass.
- **May change:** `tyche/baselines/`, `tyche/eval/`, `worker/eval/`, `worker/sim/`, `worker/skeleton/main.ts`, `worker/skeleton/mask.ts` and `mask.test.ts` (fixes the check finds), `docs/areas/eval.md`, `tasks/T14-eval-baselines/`.
  - T16 owns `worker/skeleton/env.ts`, `record.ts`, `record.test.ts`, `vocab.ts`, `drive.ts`, `frames.ts`, `worker/calc/` and `tyche/transport/`. Use them by import; changes you need there go under For integration. T16 keeps `Env`'s config (`games`), `collect`, `encode`, `apply`, `slots`, `ended`, `stats`, `resetStats`, `decisions` and `counts`, `drive.ts`'s `step` and `randomLegal`, and `frames.ts` as `main.ts` uses it, working for you.
  - A mask fix that needs the queued-switch tracking in `env.ts` changed is one of those. Say so in Progress early, since T16 edits `env.ts` in parallel.
- **Limits:** up to two sessions, no paid services. No timed runs are needed.
- **Stop and report if:**
  - a legal action is masked out and the fix needs information the player isn't shown;
  - max-damage wins under ~85% of its duplicate games against random (a planning session's estimate, not a measurement: T09's 10-minute policy won 98.2% against random). That would point to a bug in it or in the record's calcs.
- **Watch for** (final review of PR #12, 2026-11-28). Context, not added requirements; use your judgment:
  - On record version 1, max-damage's calcs read the opponents' true sets, so it's stronger than the version 2 max-damage v0-lite will face. Worth saying beside its results.

## Progress

### 2026-11-29, reviewed

```text
State: done
Verified: as in the entry below; the short independent pass on a602a30 found nothing.
Pending: none. A planning session merges.
Reviewed: user, passes 1 and 2 (2026-11-28, 2026-11-29), fixes in 551d595, e80119f, a602a30
```

### 2026-11-29, review pass 2 fixes

```text
State: done
Verified: review pass 2 (independent Opus agent, 2026-11-29) found no important bugs; it reran all four evals and
  the mask check (identical), and ran T14's tests and an eval on a clean merge with origin/task/T16-observation.
  Fixed since: a test that max-damage's wins are credited to it (fails if result attribution flips), a test that a
  hard-locked move counts as locked and not trapped (fails on pass 1's old rule), the plan.md and eval.md dates,
  and doc wording. Not changed: per-seat intervals (seats report counts and winRate, as before).
  tsc passes, node --test 20 pass, uv run pytest 30 pass. No result file changed.
Pending: a short independent pass on this commit, then the user's review and the Reviewed: line.
```


### 2026-11-29, review pass 1 fixes

```text
State: done
Verified: review pass 1 (independent Opus agent, 2026-11-28) found no important bugs and reproduced all four evals
  and the mask check. Fixed since: Revival Blessing in writeMask and the probe (the new revive test fails on the old
  mask), `trapped` counted apart from locked moves, maskcheck.py exits 1 on failure, an inverted-mask planted test,
  the damage_vs_active docstring, eval.md and README text. After the fixes: the mask check reran (pass; only the
  trapped counts changed, 130 to 28 sampled), the four evals reran identical to their committed files, tsc passes,
  node --test 19 pass, uv run pytest 29 pass.
Pending: review pass 2.
Next: apply pass 2's fixes, then add the Reviewed: line.
```

The Revival Blessing fix in `mask.ts` doesn't touch v1's games: no pool team has the move.


### 2026-11-28, session 1 (final)

```text
State: done
Verified: on origin/main 02a09d0 plus this branch, Showdown at the pin, record version 1, pool v1's 40 training
  teams: the four eval results (Result), each rerun to an identical output; the mask check passing on 4 x 10k
  requests, rerun identical; tsc -p tsconfig.json; node --test 'worker/**/*.test.ts' (17 pass); uv run pytest (29 pass).
Pending: the user's review and two review passes (workflow.md, Task session, step 7).
Next: apply review fixes, then add the Reviewed: line.
```


### 2026-11-28, session 1

```text
State: active
Verified: nothing yet; branched from origin/main at 02a09d0.
Pending: every acceptance check.
Next: the game schedule in main.ts, then tyche/baselines/ and tyche/eval/, then the mask check.
```

## Result

All on record version 1 and pool v1's 40 training teams, 500 duplicate pairs (1,000 games) each, seed 0, turn cap 300. Code and output formats: [eval.md](../../docs/areas/eval.md).

### Eval results

| A against B | A's wins | 95% interval | As p1, p2 (of 500) | Pairs won both, split, lost both | Mean turns |
|---|---|---|---|---|---|
| random, random | 501 | 47.0–53.2% | 259, 242 | 109, 283, 108 | 60.7 |
| max-damage, random | 986 | 97.7–99.2% | 494, 492 | 486, 14, 0 | 23.9 |
| T09's checkpoint, random | 956 | 94.1–96.7% | 480, 476 | 456, 44, 0 | 30.8 |
| T09's checkpoint, max-damage | 242 | 21.6–27.0% | 124, 118 | 21, 200, 279 | 21.6 |

No ties, no cutoffs, and 0 `[Invalid choice]` and 0 `[Unavailable choice]` in any run. Rerunning each command gave an identical output file: the same game list, and the same outcomes, since actions follow from the seeds too.

- Random against random: 50.1%, and the interval includes 50%. Max-damage wins 98.6% against random, above the brief's ~85% stop line.
- **Max-damage here reads the opponents' true sets** (record version 1's calcs), so it is stronger than the version 2 max-damage that v0-lite will face, which reads D7's prior.
- T09's checkpoint was trained on v0's stub pool. On v1's teams it wins 95.6% against random, against T09's 98.2% on v0. It wins 24.2% against max-damage. That is context for v0-lite's bar (≥60% against max-damage): a 10-minute skeleton is far below it, against a max-damage that sees true sets.
- In random against random, 283 of 500 pairs split, against 250 for independent games (about 3 SD), so a pair's games are negatively correlated and that interval is likely wider than the true one (eval.md, Eval runner). The checkpoint against max-damage split 200 against ~183 (about 1.5 SD), and the two runs against random match independent games.

### Mask check

Passes: on 40,194 requests, each of the 18 actions probed (723,492 probes), no legal action masked out, no masked-in action rejected as `[Invalid choice]`, and none accepted as something else.

| Kind | Sampled (random + skeleton) | trap | eject |
|---|---|---|---|
| Team Preview | 542 | 166 | 320 |
| move | 17,134 | 8,873 | 7,796 |
| forced switch | 2,421 | 998 | 1,944 |
| `trapped`, full move list | 28 | 572 | 0 |
| `maybeTrapped` | 0 | 3,203 | 0 |
| Mega | 648 | 0 | 0 |
| Z-Move | 809 | 0 | 0 |
| locked (move list shrank) | 108 | 0 | 0 |
| queued switch, mid-turn | 0 | 0 | 159 |

- Sources: 10,052 requests from random games and 10,045 from games T09's checkpoint plays on both sides, both on v1's training teams; then 10,037 and 10,060 from random games on two built pools (eval.md, Mask check, for them and the eject pool's 30-turn cap).
- `maybeTrapped` and the queued switch never occurred on v1's teams, as the brief expected, and trapping with the full move list came up 28 times, so the built pools cover all three. In `trap`, 4,450 masked-in switches were `[Unavailable choice]`, the hidden Magnet Pull case.
- A test with planted mask bugs shows the check catches them (`worker/eval/probe.test.ts`). Scope, and when to rerun the check: eval.md, Mask check.

### Limits

- Record version 1 only (eval.md, Status, for what version 2 needs).
- Held-out teams weren't played: the runner's `--pool` always leaves out the pool's `holdout.txt`.

## Outputs

From the root, after setup (AGENTS.md, Conventions), with `nvm use` in the same command. Each writes the file named, and prints it without `pairList` (the mask check without `sources`):

```bash
uv run python -m tyche.eval.run --a random --b random --out tasks/T14-eval-baselines/results/random-random.json
uv run python -m tyche.eval.run --a max-damage --b random --out tasks/T14-eval-baselines/results/max-damage-random.json
uv run python -m tyche.eval.run --a skeleton:tasks/T09-skeleton/runs/train-0/net.pt --b random --out tasks/T14-eval-baselines/results/skeleton-random.json
uv run python -m tyche.eval.run --a skeleton:tasks/T09-skeleton/runs/train-0/net.pt --b max-damage --out tasks/T14-eval-baselines/results/skeleton-max-damage.json
uv run python -m tyche.eval.maskcheck --out tasks/T14-eval-baselines/results/maskcheck.json
```

Defaults: 500 pairs on 10 workers of 32 battles, seed 0, for the runner; 10,000 requests per source on 10 workers of 4 battles, seed 0, for the check. `node tasks/T14-eval-baselines/make-teams.ts` rewrites `tyche/eval/teams/`.

## For integration

- **AGENTS.md, Areas,** a new row after Env workers:

  ```markdown
  | Eval and baselines | Random and max-damage on record v1, duplicate-pair runner, mask check passing | `tyche/baselines/`, `tyche/eval/`, `worker/eval/` | [eval](docs/areas/eval.md) |
  ```

- **docs/areas/env-workers.md, Code:** the `frames.ts`, `main.ts` row becomes "The Node end of the transport, and the worker process. `main.ts` also takes a game schedule (`games`) and `maskCheck` ([eval](eval.md), Worker config)", and the `showdown.ts` row "Showdown's `dist/` at the pin (`sim/index`, `battle` and `state`), loaded with `require`".
- **docs/areas/env-workers.md, Transport,** after the sentence ending "`[Invalid choice]` lines.": "`worker/skeleton/main.ts` also takes `games`, a list of `{seed, teams}` that game i plays in order, and `maskCheck` ([eval](eval.md), Worker config)." T16's version 2 config takes `games` in the same format.
- **When T16's `env.ts` merges,** `games` returning undefined closes the slot instead of drawing from the pool. Then the comment above `games` in `worker/skeleton/main.ts` becomes "Past the list, games[id] is undefined, and the slot closes"; eval.md's Worker config says the same; and `extra` in `tyche/eval/run.py`, which plays the pool games, can go. Rerun `tyche/eval/test_eval.py` after the merge.
- **docs/areas/env-workers.md, Actions,** after the sentence ending "is masked (Gotchas).": "After Revival Blessing, the forced switch allows only fainted mons (the request marks the active mon `reviving`)."
- **AGENTS.md, Conventions, Re-pin Showdown monthly:** after "rerun the tests that exist", add "and the mask check (`uv run python -m tyche.eval.maskcheck --out <file>`, docs/areas/eval.md)", since a re-pin can change the requests the mask reads.
- **plan.md, Phase 1 exit, Action masks:** append "The sampled check passed on 2026-11-29 on record version 1 (T14; eval.md, Mask check). Rerun it after any change to `mask.ts` or to `env.ts`'s queued-switch tracking."
- **For the v0-lite brief** (checklist): T09's checkpoint wins 24.2% against version 1's max-damage (Result: Eval results).
- `Workers` (`tyche/transport/workers.py`, T16's) could take a config per worker, which would replace `Group` in `tyche/eval/group.py`.
