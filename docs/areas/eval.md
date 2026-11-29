# Eval and baselines

The baselines (random, max-damage), the eval runner that plays them and checkpoints against each other in duplicate pairs (plan.md, Evaluation), and Phase 1's sampled mask check (plan.md, Phase 1 exit: Action masks). Built by [T14](../../tasks/T14-eval-baselines/README.md) on record version 1 ([env-workers](env-workers.md)).

## Status (2026-11-28)

- Works on record version 1, on v1's training teams. Results, 500 pairs each (T14, Result):

  | A against B | A's wins of 1,000 | 95% interval |
  |---|---|---|
  | random, random | 501 | 47.0–53.2% |
  | max-damage, random | 986 | 97.7–99.2% |
  | T09's checkpoint, random | 956 | 94.1–96.7% |
  | T09's checkpoint, max-damage | 242 | 21.6–27.0% |

- **On version 1, max-damage reads the opponents' true sets,** since the record's calcs do. The version 2 max-damage that v0-lite faces reads D7's prior, so it should be weaker.
- The mask check passes: on 10,000 requests from each of four sources, no legal action masked out, no masked-in action rejected as `[Invalid choice]` (Mask check, below).
- Not built: version 2 support, the SPRT (it will read `pairList`), and held-out teams in the runner (`--pool` takes a teams.jsonl, whose `holdout.txt` is always left out).

## Code

| Path | What it is |
|---|---|
| `tyche/baselines/policies.py` | The policy protocol, `Random`, `MaxDamage`, `Skeleton` (a T09 checkpoint) and `load` |
| `tyche/eval/run.py` | The eval runner |
| `tyche/eval/maskcheck.py` | The mask check |
| `tyche/eval/group.py` | `Group`: workers with a config each; `load_pool`, `seed_of`, `int_seed` |
| `tyche/eval/teams/` | The mask check's purpose-built pools, written by `tasks/T14-eval-baselines/make-teams.ts` |
| `worker/eval/probe.ts` | `MaskCheck`: each action tried on a copy of the battle, and the counts |
| `worker/skeleton/main.ts` | The worker's `games` and `maskCheck` config (Worker config, below) |

## Policies

A policy has `act(records) -> actions`: a batch of version 1 records (a numpy array of `tyche/transport/record.py`'s `RECORD`) in, one legal action per record out. Policies that draw at random hold their own generator, seeded when made, so the same batches give the same actions. `load(spec, hello, seed)` makes one from a name: `random`, `max-damage`, or `skeleton:<net.pt>`. A checkpoint's vocab must match the workers' hello.

- `Random`: uniform over the legal actions.
- `Skeleton`: samples from the checkpoint's policy, as T09's eval did.
- `MaxDamage`: reads `calcs` through `damage_vs_active`, own mon i's move j against the opposing active. For version 2, where the opposing active is column 0, that function is the one to change. Its rules:
  - Move decision: the legal plain move of the own active (mon 0) with the highest calc, Mega Evolving with it when that is legal. No Z-Moves: the calcs don't cover them. Ties, and all calcs 0, go to the lowest index. When the move list shrinks (a locked move, Recharge, Struggle), action 0 is the only legal move, so it takes it.
  - Forced switch: the bench mon whose best move has the highest calc against the opposing active, ties to the lowest index.
  - Team Preview: leads with team slot 1. It never switches voluntarily.

`tyche/baselines/test_policies.py` checks each rule on hand-built records, and that neither baseline picks a masked action on 5,000 random records. Every eval game also checks it: the worker throws on a masked action.

## Eval runner

A pair is two games with the same battle seed and the same team in each seat, with A in p1 in the first and p2 in the second. So each agent plays both teams from both seats, and the two games differ only in who holds which seat. Pair k's seed is `seed_of("eval", seed, k)`, and its p1 and p2 teams are drawn independently and uniformly from the pool's training teams with a generator seeded from (seed, k). The game list doesn't depend on the worker count. Worker w plays a contiguous share of the pairs as its game schedule, pair m of its share as games 2m and 2m + 1, with A in seat `game % 2`.

```bash
uv run python -m tyche.eval.run --a <policy> --b <policy> --out <file.json> [--pairs 500] [--workers 10] [--battles 32] [--seed 0] [--pool data/pool/v1/teams.jsonl] [--turn-cap 300]
```

It prints the output without `pairList`. The output, a JSON object:

| Key | Holds |
|---|---|
| `a`, `b`, `pairs`, `workers`, `battles`, `seed`, `pool`, `turnCap` | The arguments |
| `pin`, `vocab`, `record` | The Showdown pin, vocab hash and record version, from the workers' hello |
| `games`, `win`, `loss`, `tie`, `cutoff` | A's results. `cutoff`: still going at the turn cap |
| `winRate`, `ci95` | `win / games` (ties and cutoffs count as not won), and its Wilson 95% interval |
| `seats` | The same counts and `winRate` for A in `p1` and in `p2` |
| `pairOutcomes` | Pairs A won both games of (`wonBoth`), won one and lost one (`split`), lost both (`lostBoth`), or with a tie or cutoff (`other`) |
| `meanTurns` | Over the scheduled games |
| `invalid`, `unavailable` | The workers' `[Invalid choice]` and `[Unavailable choice]` counts, over every game they played |
| `pairList` | Per pair, in pair order: `pair`, `seed`, `teams` (the p1 and p2 team ids), `worker`, `outcome`, and `games`: for each, `aSide` (0 = p1), `result` (`win`, `loss`, `tie` or `cutoff`, for A) and `turns` |

The Wilson interval treats the 1,000 games as independent. A pair's two games tend to split, since the stronger team tends to win both: in random against random, 283 of 500 pairs split, against 250 for independent games. So the interval is likely wider than the true one.

Runs are deterministic: the game list follows from `--seed`, `--pairs` and the pool, and actions from the seeds and the order batches arrive in, which `gather` fixes. Each of T14's four results reran to an identical output.

## Mask check

At each decision, before any action is applied, the worker serializes the battle (`sim/state.ts`) and tries each of the 18 actions on a fresh copy with strictChoices on. A rejected choice then throws, naming `[Invalid choice]` or `[Unavailable choice]`; an accepted one is compared by the action it queues, since a locked move accepts `mega` and `zmove` and ignores them. Against the mask in the record the worker sent:

- `maskedOut`: the sim carries out an action the mask leaves out. Must be 0.
- `invalid`: a masked-in action the sim rejects as `[Invalid choice]`.
- `ignored`: a masked-in action the sim accepts but carries out as something else.
- `unavailable`: a masked-in action rejected as `[Unavailable choice]`, which comes with an updated request. Expected: a switch offered under `maybeTrapped`, when a hidden Magnet Pull traps the mon.

Request kinds counted: `preview`, `move`, `switch` (forced), `trapped`, `maybeTrapped`, `mega` (`canMegaEvo`), `zmove` (any `canZMove`), `locked` (the move list is shorter than the mon's moves: a locked move, Recharge or Struggle), and `queued` (a forced switch while the player's own switch is queued, which the env tracks in `Player.queued`).

```bash
uv run python -m tyche.eval.maskcheck --out <file.json> [--requests 10000] [--workers 10] [--battles 4] [--seed 0] [--checkpoint tasks/T09-skeleton/runs/train-0/net.pt]
```

Sources, each played until at least `--requests` decisions have been checked:

| Source | Pool | Actions | Turn cap |
|---|---|---|---|
| `random` | v1's training teams | uniform random | 300 |
| `skeleton` | v1's training teams | T09's checkpoint, both sides | 300 |
| `trap` | `tyche/eval/teams/trap.jsonl`: Magnet Pull's species, with and without it, and Steel types | uniform random | 300 |
| `eject` | `tyche/eval/teams/eject.jsonl`: Intimidate users holding Eject Pack, one move each | uniform random | 30 |

The output has `pass` (no `maskedOut` in any source), `failures` summed, `kinds` (the two sampled sources summed, then each built pool), `rare` (kinds under 100 in the sampled sources), and per source the counts, the workers' own `[Invalid choice]` count (`invalidChoices`), games finished, and up to 20 failure examples with their requests. A rerun gives identical output.

Scope:
- `maybeTrapped` and `queued` don't occur on v1's training teams (0 of 20,000 sampled requests): NatDex OU bans Arena Trap and Shadow Tag, v1 has no Magnet Pull species, and no Eject Pack. The built pools cover them.
- Ultra Burst has no action (env-workers, Actions), and no pool team holds Ultranecrozium Z, so it isn't checked.
- **The result holds while `worker/skeleton/mask.ts` and the queued-switch tracking in `env.ts` (`feed`, `apply`) are unchanged.** The mask depends on the request and that tracking, not on the record version, so it carries to v0-lite. Rerun the check after any change to either.

## Worker config

`worker/skeleton/main.ts` takes two more config keys, both off by default:

- `games`: a list of `{seed, teams}` (packed teams, p1's first). Game i plays `games[i]`. On main's `Env`, games past the list are drawn from `pool`; the runner answers them with random actions and ignores them. The hello reports the list's length, not the list.
- `maskCheck`: probe every decision as above, and add `maskCheck` (`MaskCheck.report()`) to the stats frame.

## Gotchas

- **The schedule travels in argv,** as JSON, about 1.3 KB per game on v1's teams. macOS caps argv and the environment together at 1 MB (`getconf ARG_MAX`), and `subprocess.Popen` then fails with `E2BIG`. 1,000 games on 10 workers is ~130 KB per worker.
- **Probing takes ~7 ms per request** (0.4 ms per action) in one process, against ~1.4 ms for the rest of the step, so a 10,000-request source takes under a minute at 10 workers (2026-11-28, untimed, at load average 22). With 32 battles per worker, 10,000 requests would stop most games before their middle, so the check runs 4 per worker: 59 random games and 132 skeleton games finished, with 40 cut short in each.
- **Eject Packs set each other off.** Every mon in `eject.jsonl` has Intimidate, so one switch-in can empty several packs in a turn. They are gone within a few turns, hence the 30-turn cap: at 300, 10,000 requests gave 70 `queued`, at 30 they gave 159.
- `Battle` doesn't validate teams, so the built pools needn't be legal; they aren't.
- T09's checkpoint was trained on v0's stub pool. On v1's training teams it beat random in 956 of 1,000 games, against 982 on v0 (T09, Result).
