# T17: Set resampling

## Brief

- **Objective:** D4's per-game set resampling, so that Team Preview stops identifying a pool team's sets. Training and the eval runner call it when they deal a game. It is a v0-lite prerequisite (plan.md, Phase 1): without it, Team Preview identifies each training team and the net can memorize its sets. It is small and self-contained.
- **Inputs:**
  - Setup (AGENTS.md, Conventions), including Layout and Tests.
  - D4, Decided: "Resample sets every game", including T12's weight refinements, and Keep team structure.
  - [team-pool](../../docs/areas/team-pool.md): `data/pool/v1/` and `data/priors/v0/species_sets.json` (format, weights, tags, the Greninja-Bond key). The validator and the gotchas are in the same notes.
  - Dealing a game: `drawGame` in `worker/sim/battles.ts`, called by `Env` (`worker/skeleton/env.ts`) unless a `games` schedule gives the game; the entry points' configs ([env-workers](../../docs/areas/env-workers.md), Transport).
- **Deliverables:**
  - `worker/pool/`: a pure function from (packed team, library, seed) to a packed team. On both teams, each mon is replaced with probability ~0.5 by a set of its species, drawn by weight; the draw may return the same set. The result keeps D4's team structure: Mega and Z-Crystal counts, a Stealth Rock setter and hazard removal, using the library's tags. You define how (for example, drawing only among sets whose tags keep the counts) and document it. It is deterministic in the seed, so the two games of a duplicate pair (T14) can share one draw.
  - A note in team-pool.md: the function, how structure is kept, and how far its draws move from the library's weights because of that.
  - **Wired into dealing a game** (moved here from the batch env's joining work on 2026-11-29, since T14 has merged): `drawGame` resamples both teams when `Env`'s config asks, and both entry points (`worker/skeleton/main.ts`, `worker/obs/main.ts`) pass the option through. Off by default, so existing tests and results reproduce; the batch env turns it on for training. Games from a `games` schedule (the eval runner's) are played as given.
- **Acceptance checks:**
  - On ≥100k resampled v1 training teams: the structure counts are kept on every team, and the share of mons replaced is ~0.5.
  - On ≥10k of them: each validates for `gen9nationaldex` at the pin, as `validate-pool.ts` checks teams. The library's sets all validate alone (T12), so this checks the combinations.
  - Draw frequencies per species match the library's weights within sampling error, after the structure constraint. Where the constraint skews them, Result says by how much (total variation per species).
  - The same seed gives the same team. Tests (AGENTS.md, Conventions: Tests) cover these, and `tsc -p tsconfig.json` passes.
  - Random-player games on resampled teams, dealt through `Env` with the option on, end without errors, as `tasks/T12-pool-v1/smoke-battles.ts` checks (≥200 games). At record version 2 they count no `noPrior` mon: every resampled set is a library set, so any count is a bug (observation-builder.md, Prior).
  - With the option off, the existing tests pass unchanged.
- **May change:** `worker/pool/`, `worker/sim/battles.ts`, `worker/skeleton/env.ts`, `worker/skeleton/main.ts` and `worker/obs/main.ts` (the option only), `docs/areas/team-pool.md` (a section on resampling), `tasks/T17-set-resampling/`. Lines for env-workers.md (Transport: the new config key) go under For integration.
- **Limits:** one session, no paid services.
- **Stop and report if:**
  - keeping the structure leaves some species with no eligible set often enough to matter (say over 5% of its draws), which would need a D4 decision on what to do instead.
- **Watch for** (final review of PR #12, 2026-11-28). Context, not added requirements; use your judgment:
  - Keeping Mega and Z-Crystal counts exact can pull the realized share of replaced mons below ~0.5. Result can give the share you get.

## Progress

```text
State: done
Verified: every acceptance check passes (Result), rerun after the review fixes: 37 of 37 Node tests, tsc, stats.ts and games.ts with output unchanged but timings. The user accepted the structure pins under D4 as written (2026-11-30)
Pending: nothing
Next: a planning session integrates it (For integration)
Reviewed: user, passes 1 and 2 (Opus, high, 2026-11-30), neither found a code bug; fixes in 620f21a, 075f4ab and 922e905. A delta pass on those fixes found the code clean; its doc fixes are in 56cf193
```

```text
State: blocked (stop condition: keeping structure leaves Excadrill, Skarmory and Iron Valiant only their own set on over 5% of their draws; needs the user's or a replan's call on D4, Result)
Verified: every acceptance check passes at 4353847 + this branch, Showdown 29f2d99, pool v1, library v0 (Result)
Pending: nothing, unless D4's structure rule changes
Next: if the pins are accepted, set State to done and open the PR. If D4 changes, change `structure` in worker/pool/resample.ts, rerun the four scripts under Outputs, and update Result and team-pool.md (Resampling)
```

## Result

**Stop condition met.** Keeping structure leaves a mon only its own set, so Team Preview still identifies it, on more than 5% of draws for three species: Excadrill on every draw (the Z count: its only non-Z library set is its own), Skarmory on 25% (the hazard flags) and Iron Valiant on 8.3% (the Z count: its own set is the library's only Z set). Counting only species with more than one library set as pinned, it is 0.78% of all marked draws; Aerodactyl, Thundurus-Therian and Blaziken never change because each has one set. On v1's training teams this design never runs out of eligible sets, since a mon's own set keeps the structure (held-out teams can: Limits, below), but these three get the outcome the condition was meant to catch. Everything else is done. The user accepted the pins under D4 as written (2026-11-30), rather than loosening D4's structure rule. Neither half of the rule alone removes all the pins (`constraints.ts`, below).

**Design** (team-pool.md, Resampling). Conditioning on the whole team skews the draws less than requiring each mon to keep its own tags, under which a team's only Stealth Rock setter would always keep Stealth Rock. Marking comes first, so the share marked isn't pulled below 1/2, which was the brief's Watch-for. `drawGame`'s signature is unchanged because `worker/obs/leak.test.ts`, outside this task's paths, calls it with variadic parts. `resampleGame` sits beside it, and `Env` applies it when `resample` is set.

**Acceptance checks** (Node 24.22.3, Showdown `29f2d99`, pool v1's 40 training teams, library v0):

| Check | Result | Command |
|---|---|---|
| Structure kept, share marked | 100,000 teams: structure changed on 0. Marked 0.5006 of mons, and the set changed on 0.4254 (0.8498 of marked) | `node tasks/T17-set-resampling/stats.ts` |
| Validation | 10,000 teams: 0 failed, with `validate-pool.ts`'s checks (`problems` in `scripts/pool/showdown.ts`) | `node tasks/T17-set-resampling/validate.ts` |
| Frequencies against the conditional | Each draw is compared with D4's conditional, enumerated by brute force per (team, marked mons) independently of the forward pass. Summed over the 73 species, the total variation is 1.185, against 1.123 for one multinomial sample of the same sizes (1.06×). Per species it is in the range of the multinomial figures, each a single draw; the largest absolute gap is Victini, 0.029 against 0.010. No threshold was set, so this is a weak check on its own; review pass 1 ran its own chi-square against an exact enumeration over actual sets and found no departure | `stats.ts` |
| Skew from the library's weights | Per species, from the marked subsets the 100,000 draws had: median 0.0015, over 0.05 on 29 species and over 0.10 on 25. The largest: Tornadus-Therian 0.547, Sinistcha 0.499, Skarmory 0.404, Heatran 0.369, Excadrill 0.362, Volcarona 0.329, Tapu Lele 0.308, Pelipper 0.302. The full table is in `evidence/stats.txt` | `stats.ts` |
| Which constraint skews | Exact, with every marked subset equally likely: the full rule gives a draw-weighted mean of 0.104. Mega and Z counts alone: 14 species, 0.057. Hazard flags alone: 13 species, 0.059. Share of all marked draws that leave a mon of a several-set species only its own set: 0.78%, 0.57% and 0.10% | `node tasks/T17-set-resampling/constraints.ts` |
| Same seed, same team; option off unchanged | `worker/pool/resample.test.ts` (4 tests). In this session, `node --test 'worker/**/*.test.ts'` passed 37 of 37 (the 33 from before unchanged) and `uv run pytest` 35 of 35. `tsc -p tsconfig.json` passes | as given |
| Games through `Env` | 200 random-player games at record version 2 with `resample` on: 0 truncated, 29,195 decisions, 0 `[Invalid choice]`, 0 `[Unavailable choice]`, 0 other errors sent to a player, and 0 `noPrior` | `node tasks/T17-set-resampling/games.ts` |

Resampling took about 0.04 ms per team in a one-off loop of 20,000 calls in this session (one process, normal priority, not under the timing lock, not committed), negligible beside a game's decisions.

**Limits.** The skew figures are for pool v1 and library v0, and change with either. `resample` throws when some marked subset has no draw that keeps the structure: never on v1's training teams, but on 50% and 62.5% of seeds for two held-out teams (team-pool.md, Resampling), so held-out teams can't be resampled with library v0. `noPrior` is 0 in 200 games, which shows that resampled sets are library sets, not that D7's prior is right.

## Outputs

From the root, after setup (AGENTS.md, Conventions), with `nvm use` in the same command:

- `node tasks/T17-set-resampling/stats.ts [N]`: N resampled teams (default 100,000), seeds `seedOf('T17 stats', n)`. Writes `evidence/stats.txt`. It exits 1 if any team's structure changes. It takes about 10 s.
- `node tasks/T17-set-resampling/validate.ts [N]`: the first N of those teams (default 10,000). Writes `evidence/validate.txt` and exits 1 on a failure.
- `node tasks/T17-set-resampling/games.ts [N]`: N games through `Env` (default 200). Writes `evidence/games.txt` and exits 1 on an error, an `[Invalid choice]` or a `noPrior`.
- `node tasks/T17-set-resampling/constraints.ts`: the exact skew and pins per structure variant. Writes `evidence/constraints.txt`.

Each `evidence/*.txt` is the output of these commands at this branch's head, redirected.

## For integration

- **env-workers.md, Transport,** after "Version 2's takes `library` (a `species_sets.json`), and `pool` only when there is no `games`.", add: "Either config takes `resample`, a `species_sets.json`: both teams of every game drawn from the pool are then resampled from it (D4; [team-pool](team-pool.md), Resampling). Games from `games` play as given. Off when absent. Python passes it in `extra`."
- **env-workers.md, Code:** in the `worker/sim/battles.ts` row, after "`drawGame`: seeds and teams from (run seed, worker, game).", add "`resampleGame`: a game's two teams resampled (D4), each from a seed from the same parts." In the `worker/skeleton/env.ts` row, add "`resample` (a library from `worker/pool/resample.ts`'s `loadSets`) resamples pool games' sets."
- **AGENTS.md, Areas,** the Team pool row. Status: "v1: 50 teams, 10 held out; library v0: 1063 sets; per-game resampling (T17)". Code: add `worker/pool/`.
- **decisions.md, D4.** After "Keep team structure: Mega/Z count, Stealth Rock setter, hazard removal.", add: "Structure is kept on the whole team, not per mon: Mega and Z-Crystal counts, and whether some mon sets Stealth Rock and whether some mon removes hazards. Where that leaves a mon of a species with several library sets only its own set (0.8% of marked draws in pool v1; Excadrill on every draw), the set stays (the user's call, 2026-11-30; T17)."
