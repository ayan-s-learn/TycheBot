# Env workers

Components 1 and 2 of plan.md: Node processes that run battles, track each player's view, run the damage calcs and write a numeric record per decision, and the Python end that receives the records and sends actions back. T09's walking skeleton built them with record version 1; T16 added record version 2, the first cut of Network v0's observation, and the tensors the net reads. D7 owns the design.

## Status (2026-11-28)

- Works end to end: 12 workers at ~11k decisions/s on the M4 Max with Python answering at random, and a PPO policy trained through it beats random ([T09](../../tasks/T09-skeleton/README.md), Result).
- **Record version 1** is the skeleton's minimal stand-in: no events, items, abilities, field or side conditions. Its calcs use both sides' true sets, which leaks hidden information. T09's checkpoint and T14's baselines read it.
- **Record version 2** ([T16](../../tasks/T16-observation/README.md)) carries the field, items, abilities, volatiles, PP, Mega and Z availability, the last 16 events, and calcs on D7's prior instead of the opponents' true sets. It passes the hidden-content leak test (Leak test, below). At 12 workers it ran ~10.1k decisions/s, 1.19 ms per decision per process, against 1.06 ms for version 1 with the same seeds and teams (T16, Result: Cost). Not in it yet: the evidence features, the second leak test (player against spectator stream), D7's 1760 fallback (a mon with no consistent library set gets no calcs), and T10's tracker fixes.
- Tracking is @pkmn/client 0.7.4 as is, constructed in one place: `newClient` in `worker/obs/tracker.ts`, for both versions.
- An opposing Transform or Illusion stops a version 1 worker: the calcs check each tracked opposing species against its set's (`calcs.ts`) and throw. T09's review pass 2 hit it with a scripted Ditto game. Version 2 doesn't throw on them: T16's review pass 2 ran ~300 random games on teams built for such mechanics (Illusion, Imposter, Transform, Trace, Mummy, Skill Swap, Entrainment, Fling and more) without an error (scratch runs, not kept). It does misattribute moves with Zoroark and Imposter on the viewer's side (Gotchas).

## Code

| Path | What it is |
|---|---|
| `worker/sim/showdown.ts` | Showdown's `dist/` at the pin, loaded with `require` |
| `worker/sim/battles.ts` | `Game`: one `Battle` driven directly, each player's chunks and requests kept until taken, `[Invalid choice]` counted and the request posed again. `drawGame`: seeds and teams from (run seed, worker, game). `loadPool`: a pool's training teams, leaving out those its `holdout.txt` lists |
| `worker/calc/calcs.ts` | `Calcs`: the 288 calcs for one player over one game, cached. `compute` takes plain `MonState`s, so the sim's state can be calced the same way (`calcs.test.ts`) |
| `worker/skeleton/env.ts` | `Env`: many games, a tracker per player, `collect` / `encode` / `apply` per step. `record: 2` (with `library`) writes version 2 through a `Builder` per player. `games` returning null or undefined closes the slot, and `slots` shrinks (before T16, undefined fell back to the pool) |
| `worker/skeleton/mask.ts` | The 18 actions, the mask from a request, and the choice string for an action |
| `worker/skeleton/record.ts`, `vocab.ts` | The record layout and the species and move ids |
| `worker/skeleton/frames.ts`, `main.ts` | The Node end of the transport, and the worker process |
| `worker/skeleton/drive.ts` | Steps an `Env` in-process at either version (tests, `tasks/T09-skeleton/inproc.ts`) |
| `worker/obs/tracker.ts` | `newClient`: the tracker for one player, @pkmn/client as is |
| `worker/obs/builder.ts` | `Builder`: version 2 for one player over one game. Fed the player's lines and requests; takes its own sets and the library, never the opponent's |
| `worker/obs/prior.ts` | `Library`: D7's prior from a `species_sets.json` |
| `worker/obs/record.ts`, `vocab.ts` | Version 2's layout and code lists, and its ids |
| `worker/obs/dex.ts` | The static dex tables, written to `tyche/obs/dex/<vocab hash>.json` |
| `worker/obs/main.ts` | The version 2 worker process |
| `tyche/transport/record.py`, `workers.py` | The Python end: version 1's numpy dtype, and `Workers` for either version |
| `tyche/obs/record.py`, `tensor.py` | Version 2's dtype, and the tensorizer |
| `tyche/obs/bench.py` | The env benchmark at either version |
| `tyche/skeleton/` | The skeleton's net, PPO, eval and env benchmark |

## Transport

Python starts each worker as `node worker/skeleton/main.ts '<config JSON>'` (version 1) or `node worker/obs/main.ts '<config JSON>'` (version 2) with two pipes from `os.pipe()`, whose fd numbers the config names (`fds`: the worker's read end, then its write end). Both ends read and write them with blocking calls. stdout is unused; stderr carries the worker's errors and `[Invalid choice]` lines. Version 2's config also takes `library` (a `species_sets.json`) and, instead of `pool`, `games`: a list of `{seed, teams}`, where game i plays `games[i]` and the worker plays nothing once the list is done. Its hello's `vocab` adds `items`, `abilities` and `types` sizes, and its `hash` names all five lists.

Frames are a 12-byte header, magic `0x54594348` (u32), record version (u16), type (u16), payload length (u32), then the payload, all little-endian:

| Type | Direction | Payload |
|---|---|---|
| 1 hello | worker → Python | JSON: `layout` (as below), `vocab` (`species`, `moves` sizes and a `hash`; version 2's above), `pin`, `node`, `config` |
| 2 batch | worker → Python | records (u32), ended games (u32), each ended game as 4 i32 (`game`, `winner` 0/1 or -1 for a tie or a cutoff, `truncated` 0/1, `turns`), then the records |
| 3 stats | worker → Python | JSON: counts and ms by phase since the last reset |
| 16 actions | Python → worker | flags (u32; 1 = reset the counters), count (u32), one i32 action per record of the last batch, in order |
| 17 stop | Python → worker | empty. The worker answers with stats and exits |

After the hello the two alternate: a batch, then its actions (or a stop). A batch holds every open decision across the worker's games and the games that ended in its previous step. The worker checks each action against the mask it sent and throws on a masked one.

**Versions:** every frame carries the record version, one per pipe (`Pipe(read, write, version)`). The worker refuses a frame with another version, and Python refuses a hello whose version or layout differs from its record module, or a frame with another version. Bump `VERSION` on both ends whenever a field or the meaning of its values changes (codes, action indices, axis order). For version 1 the layout check catches only the first; version 2's layout also carries its code lists (`codes`), so the check covers those lists too, though not the protocol messages each event type stands for, nor `STATUS` and `BOOSTS`.

`Workers(n, battles=32, seed=..., pool=..., turn_cap=300, echo=0, node="node", main=MAIN, record=<version 1's module>, extra=None)` starts n workers. For version 2 pass `main=ROOT / "worker/obs/main.ts"`, `record=tyche.obs.record` and `extra={"library": ...}`. `pool` defaults to v0's stub pool, so pass v1's `teams.jsonl` for its training teams. `recv()` returns the batches ready now, `gather()` one from every worker, `send(worker, actions)` answers one, and `stop()` returns every worker's stats. It refuses workers on a Node major other than `.nvmrc`'s.

## Record, version 1

One per decision: a request that isn't a wait. Every field is 4 bytes, so a record is 478 words (1,912 bytes). Mons are 0–5 own, in the request's order (the active first once the battle starts), and 6–11 opposing, in Team Preview order, which is their team order.

| Field | Type, shape | Holds |
|---|---|---|
| `game` | i4 | The worker's game counter. A game is (worker, game) |
| `side` | i4 | 0 = p1, 1 = p2 |
| `turn` | i4 | `Battle.turn` |
| `kind` | i4 | 0 Team Preview, 1 move, 2 forced switch |
| `species` | i4 [12] | Species ids, as shown: a hidden forme (`Zamazenta-*`) is its base id until it switches in |
| `moves` | i4 [6, 4] | Own mons' move ids, in their request order. Hidden Power's type and Return's power are dropped |
| `status` | i4 [12] | 0 none, 1 brn, 2 par, 3 slp, 4 frz, 5 psn, 6 tox |
| `mask` | i4 [18] | 1 = legal (Actions, below) |
| `hp` | f4 [12] | Fraction of max HP. Opposing: as the protocol rounds it; 1 for a mon not yet seen |
| `fainted`, `active` | f4 [12] | 0/1. No mon is active at Team Preview |
| `boosts` | f4 [12, 7] | Stages: atk, def, spa, spd, spe, accuracy, evasion |
| `calcs` | f4 [2, 6, 4, 6] | [0][i][j][k]: own mon i's move j against opposing mon k. [1][k][j][i]: opposing k's move j against own mon i. Mean damage over the rolls as a fraction of the defender's max HP, capped at 2. 0 for a status move, a fainted mon or an empty slot |

**Ids** (`vocab.ts`): every species and move id in Showdown's Dex at the pin, sorted, from 2; 0 is an empty slot and 1 an id outside the vocab. The hello's `vocab.hash` names the list.

**Calcs** (`worker/calc/calcs.ts`): own mons from the request and the tracker (boosts, volatiles), with nature, EVs and IVs from the true sets. Opposing mons from the tracker (species, HP, status, boosts, volatiles), and from their true sets:
- nature, EVs, IVs and Hidden Power's type;
- the item, unless the tracker saw it or saw it go;
- the ability, unless the tracker saw it or the mon changed forme (a Mega takes the calc's default for the new forme);
- all four moves;
- a forme Team Preview hides, until the mon switches in: the pool's `Urshifu-*` is calced as Urshifu-Rapid-Strike from Team Preview on.

These are what the skeleton's calcs leak. The record's other fields hold only what the player is shown. The field comes from the tracker. Each player has a cache per game, keyed on every input. Fainted mons and status moves get no calcs, as in T06.

**Actions** (`mask.ts`): action 3i + v is move i (the request's current index) plain, Mega Evolving (v = 1) or as a Z-Move (v = 2); action 12 + j switches to own mon j. At Team Preview, 12 + j leads with mon j (`team j+1`). A Z-Move is legal when the request lists one for that slot, even if the base move is disabled. Switches are masked when the request says `trapped`, and offered when it says `maybeTrapped`. At a forced switch mid-turn, the mon the player chose to switch to this turn is masked (Gotchas). When the request's move list shrinks (a locked move, Recharge, Struggle), action 0 is that one move, while `moves` and `calcs` slot 0 still describe the mon's first move: review pass 2 counted 48 such decisions in 17,506 move decisions. Action 0 is then the only legal one. There is no Ultra Burst action; no pool team has one.

## Record, version 2

One per decision, as version 1. 1,623 words (6,492 bytes): the i4 fields first, then the f4 fields from `fieldNum` on. The code lists named below (`WEATHERS`, `VOLATILES`, `EVENTS` and the rest) are in `worker/obs/record.ts`, mirrored in `tyche/obs/record.py`. Mons are 0–5 own, in the request's order, and 6–11 opposing: the opposing active first if there is one, then the rest in Team Preview order. So calcs keep the opposing active in column 0.

| Field | Type, shape | Holds |
|---|---|---|
| `game`, `side`, `kind`, `mask`, `hp`, `fainted`, `active`, `boosts`, `status` | | As version 1 |
| `turn` | i4 | The tracker's turn, which is `Battle.turn` (`record.test.ts`) |
| `oppSlot` | i4 [6] | Team Preview slot of opposing mon 6 + i |
| `weather`, `terrain` | i4 | 1 + the index of the tracker's name in `WEATHERS` or `TERRAINS`; 0 for none |
| `species` | i4 [12] | Own: the request's. Opposing: the tracker's current forme (the Mega once it Mega Evolves), a hidden forme as its base species until it switches in |
| `item` | i4 [12] | Own: the request's, 0 for none. Opposing: the tracker's, 0 once it is known gone, 2 until revealed |
| `ability` | i4 [12] | Own: the request's current ability. Opposing: the tracker's current ability, else its base ability, 2 until revealed |
| `types` | i4 [12, 2] | The tracker's types as shown (type changes included; a hidden forme has its base species' types); 0 for no second type |
| `moves` | i4 [12, 4] | Own: the request's, as version 1. Opposing: the prior set's moves in library order (`moveNum` flags which were revealed), or its revealed moves if no library set is consistent |
| `events` | i4 [16, 6] | The last 16 events, newest first (Events, below) |
| `fieldNum` | f4 [17] | `FIELD_NUM`: turns left for weather, terrain and Trick Room, 1 for Trick Room, Gravity, Magic Room and Wonder Room, and 1 for each of `FIELD_ABILITIES` an active mon has (Calcs, below). Turns left are the tracker's minimum and maximum, 5 and 8 while the extending item is unknown |
| `sideNum` | f4 [2, 24] | Own side, then opposing, `SIDE_NUM`: layers of each of `HAZARDS`; 1 for each of `SCREENS`, then their min and max turns left; `megaUsed` and `zUsed` (the side has Mega Evolved or used a Z-Move, from `-mega` and `-zpower`) |
| `stats` | f4 [12, 6] | Own: max HP (the last seen before it fainted), then the request's atk, def, spa, spd, spe. Opposing 0 |
| `level` | f4 [12] | The tracker's |
| `statusTurns` | f4 [12, 2] | The tracker's sleep and toxic turns |
| `volatiles` | f4 [12, 43] | 1 for each of `VOLATILES` the tracker holds. `partiallytrapped` is any binding move's volatile, `fallen` the Supreme Overlord count / 5, `stockpile` its layers / 3 |
| `monFlags` | f4 [12, 6] | `canMega` (own active: the request's `canMegaEvo`; others: holds the Mega Stone for its species, by the request's item or the revealed one, and its side hasn't Mega Evolved), `isMega`, `holdsZ`, `formeHidden` (opposing, still `-*`), `priorConfidence`, `noPrior` (Prior, below). Own mons: confidence 1 |
| `moveNum` | f4 [12, 4, 4] | Per move: `revealed` (own 1), `pp` (the fraction left as the tracker counts it, PP Ups assumed; 1 for an unseen opposing move), `disabled` and `zEligible` (own active: the request's; own bench: `zEligible` if it holds a matching Z-Crystal and its side hasn't used a Z-Move) |
| `calcs` | f4 [2, 6, 4, 6] | As version 1, with opposing mons in this record's order, on D7's prior (Calcs, below) |
| `eventHp` | f4 [16] | Per event: the HP change of its mon as a fraction of max HP (damage, heal, sethp), or the stages (boost, unboost) |

**Ids** (`worker/obs/vocab.ts`): species and moves are version 1's. Items and abilities: 0 none, 1 outside the vocab, 2 not revealed, then every id in the Dex at the pin, sorted, from 3. Types: 0 none, 1 outside, from 2. The hello's `vocab.hash` names all five lists.

**Prior** (`worker/obs/prior.ts`, D7). Per opposing mon, the builder keeps what it has shown of the set it started with, by Team Preview slot:
- the library keys its species allows: a `-*` forme allows every key of its base species until it switches in; a battle-only forme (a Mega, Palafin-Hero) maps to the forme it changes from; Greninja maps to Greninja-Bond (team-pool.md);
- its revealed moves: the tracker's own move slots, without Z-Moves and Max Moves, Hidden Power without its type;
- its first item shown, unless it was given one first (Trick, Thief, Pickpocket, Magician, Bestow, Pickup, Recycle), including a Mega Stone or a Z-Crystal shown by its use. An item shown counts only at the next build, and not if the mon was given an item by then (Gotchas: Air Balloon), so an item shown and handed over in one turn is lost. A berry Flung at it, or one it ate with Bug Bite or Pluck, never counts (Gotchas: Flung berries);
- its first ability shown, except after a forme change for good (`detailschange`: a Mega), or while it holds a copied or swapped ability until it leaves the field. The line that replaces it shows what it had, taken as its base ability if none was known: Skill Swap and Wandering Spirit (`-activate|SOURCE|Skill Swap|TARGET'S|SOURCE'S|[of] TARGET`, no `move:` prefix), Mummy and Lingering Aroma (`[ability]`), and `-ability` with another effect's `[from]` (its old ability; Trace's holder gets Trace). Transform marks it changed;
- the Mega forme it Mega Evolved into, which only its stone's sets allow.

A library set is consistent if it holds every revealed move, the item, the ability and the Mega. A Mega combination's sets can differ in base ability, so once one is shown, file order can pick a lighter consistent combination than the heaviest: 8 of 2,053 single reveals in library v0 (T16's review pass 2), and a Mega's base ability is rarely shown in singles. Combinations are keyed with Hidden Power's type dropped, so two that differed only in it would merge; library v0 has none. The prior is the consistent set with the most combination weight, ties to the first in file order: with one key that is the first consistent set in file order. `priorConfidence` is the chosen combination's share of the consistent sets' weight (a Mega combination's sets can differ in base ability, so only its consistent sets count). A mon with no consistent set gets `noPrior`, the revealed moves, and no calcs, and is counted in the stats' `noPrior` (once per player and game). Every training set is a library set, so on v1's training teams any count is a bug: after the Air Balloon fix (Gotchas) it was 0 in 11,206 random games and in T16's timed runs. Held-out teams can run out (team-pool.md).

**Calcs** (`Calcs.compute`, as version 1's): own mons on their own sets. Opposing mons from the tracker (HP, status, boosts, volatiles, forme) and from the prior set: nature, EVs, IVs, Hidden Power's type, all four moves, the item unless the tracker saw it or saw it go, and the ability unless the tracker saw it or the mon changed forme (then the calc's default for the forme). A hidden forme is calced as the prior's. `FIELD_ABILITIES` (Ruin abilities, Fairy Aura, Dark Aura, Aura Break) of either active mon (the opposing one's as calced) are passed to the calc as field flags for every pair; the calc itself leaves the holder out. The cache key includes them, so version 1's values are unchanged.

**Events:** each line of the player's stream whose message is in `EVENTS` adds one, except `-weather ... [upkeep]`. Columns: `type` (1 + index in `EVENTS`), `side` (0 own, 1 opposing, 2 none), `slot` (the mon's index in this record, or -1), `kind` (0 none, 1 species, 2 move, 3 item, 4 ability) naming the vocab of `id`, and `turn` (the tracker's turn when it happened). The id is the move for `move`, `cant` and `-prepare`; the species for switches, `faint`, forme changes and `-transform` (its target); the item for `-item`, `-enditem` and `-mega`; the ability for `-ability`; the `[from]` effect for `-damage`, `-heal` and `-immune`; and the named effect (`move: Protect`, `item: ...`, `ability: ...`, or a move's name) for the rest.

## Tensors

`tyche/obs/tensor.py`: `Tensorizer(hello["vocab"]["hash"])(records)` returns T07's 33-token batch dict (`tasks/T07-mps-throughput/tokens/net.py`, `obs`) as numpy arrays, plus `event_xids`, which the stand-in lacks; `as_torch` converts. It reads the static tables from `tyche/obs/dex/<hash>.json` and refuses a hash it has none for. It is a pure function of each record (`test_obs.py`). `widths()` gives the feature widths and the embedding sizes: species 1,520, moves 940, items 590, abilities 324, event types 41 at the pin.

| Key | Shape, dtype | Holds |
|---|---|---|
| `field` | (b, 1, 83) f32 | Weather and terrain one-hot, `fieldNum` (turns left / 8), `sideNum` (Spikes / 3, Toxic Spikes / 2, turns left / 8), turn / 100, `kind` one-hot, each side's fainted / 6 |
| `own_ids`, `opp_ids` | (b, 6, 7) i64 | species, item, ability, 4 moves |
| `own_num`, `opp_num` | (b, 6, 129) f32 | 24 calcs (move j against the other side's mon k at 6j + k), then HP, fainted, active, status one-hot, boosts / 6, `stats` / 500, base stats / 255, types multi-hot (21), level / 100, sleep turns / 3, toxic turns / 16, `volatiles`, `monFlags`, item unrevealed, item none, ability unrevealed, slot filled |
| `own_mnum`, `opp_mnum` | (b, 6, 4, 90) f32 | The move's static features (79), `moveNum`, slot filled, its 6 calcs |
| `move_ids`, `move_num` | (b, 4) i64, (b, 4, 90) f32 | Own mon 0's moves |
| `event_ids` | (b, 16, 3) i64 | Event type, species (the event's id if a species, else its mon's), move |
| `event_xids` | (b, 16, 2) i64 | Item, ability |
| `event_num` | (b, 16, 13) f32 | Side one-hot, HP change, stages / 6, turns ago / 10, position / 16, kind one-hot, its mon is active |
| `present` | (b, 33) bool | Field; mons with a species, not fainted; own mon 0's move slots; events |
| `action_mask` | (b, 18) bool | `mask` |

**Static tables** (`worker/obs/dex.ts`, columns in `SPECIES_COLUMNS` and `MOVE_COLUMNS`): per species its base stats and types; per move the static features Network v0 lists, with secondary effects counted at their chance. `node worker/obs/dex.ts` rewrites the file; `dex.test.ts` checks it matches the Dex.

## Leak test

The hidden-content leak test (plan.md, Phase 1 exit), on version 2:
- `Builder`'s constructor takes the side, its own sets, the library and a counter: no opposing sets (`leak.test.ts`, checked by `tsc`). The type can't tell own sets from the opponent's; `Env` passes `game.sets[side]`.
- **Rebuilt from the stream:** on 100 random games, every record rebuilt from the builder's logged inputs (lines, requests, and each build's request, queued switch and game id) by a fresh builder with the player's own sets and the library is bit-identical to the env's. The env keeps the inputs with `transcripts: true`. The logged lines must be the player's channel extracted from the battle's full log (`extractChannelMessages`), up to the game's last update, which no decision follows, and every request it was fed or built from must be its own side's. So feeding the builder another channel's lines or the other side's requests fails too.
- **Paired games:** pairs with the same seed, teams and actions (drawn per side and decision index, so equal masks give equal actions), where one opposing mon differs in spread, nature, an unrevealed move, item, ability, Hidden Power's type, or Urshifu's forme. p1's records must be bit-identical up to the first stream line where p1's two streams differ, each stream checked as above; p1's own requests may differ before then. A variant that leaves the set unchanged once the sim fills in its defaults is skipped, and each variant must compare decisions after turn 1. How far that reaches varies by variant: forme and spread pairs diverge soonest, and the test plays at most 6 pairs per variant (T16, Result, has the counts).
- The tensorizer gives bit-identical tensors for bit-identical records, and each record tensorized alone gives its row of the batch's, so no record depends on the others in its batch, which holds the other player's (`test_obs.py`).

Both stream parts failed when the true opposing item was planted in the record by hand (a one-off check, T16, Result).

## Commands

From the root, after setup (AGENTS.md, Conventions), with `nvm use` in the same command:

```bash
node --test 'worker/**/*.test.ts'
uv run pytest
uv run python -m tyche.skeleton.bench --out <file.jsonl> --workers 12 --runs 3 [--pool data/pool/v1/teams.jsonl]
uv run python -m tyche.obs.bench --out <file.jsonl> --record 2 --workers 12 --runs 1 --start <i>
node worker/obs/dex.ts
uv run python -m tyche.skeleton.train --out <dir> --minutes 10
uv run python -m tyche.skeleton.eval <dir>/net.pt --games 1000
```

The flags T09 and T16 ran are in their Outputs. `tyche/obs/bench.py` plays v1's training teams by default, at `--record 2` unless given 1, for `--runs` runs. Runs with the same `--start` use the same seeds and teams at either version, but not the same games: actions are drawn in batch-arrival order across workers. Take timings under the timing lock (AGENTS.md, Conventions); `bench.py` flags a run at background priority or with workers under 0.9 of a core (Gotchas). Python scripts under `tyche/` run as modules from the root: run by path, the root isn't on `sys.path`.

What the tests cover:

- `worker/skeleton/mask.test.ts`: hand-made requests; the queued-switch case played out; and on every decision of 6 random games, each of the 18 actions tried on a copy of the battle (`sim/state.ts`), where the mask must allow exactly the actions the sim carries out.
- `worker/calc/calcs.test.ts`: the record's calcs against the same calcs on the sim's state, on 8 random games: 0 of 141,321 nonzero calcs differed (2026-11-26).
- `worker/skeleton/record.test.ts`: the layout, and records against the request and the sim.
- `tyche/transport/test_transport.py`: the round trip, stacking, echo, both ends refusing another version, and a refused worker being stopped.
- `tyche/skeleton/test_skeleton.py`: GAE, and the net's mask and a PPO update on real records.
- `worker/obs/prior.test.ts`: the library keys, the file-order rule, Mega and Hidden Power consistency, confidence, and a hidden forme across two keys on a small hand-made library.
- `worker/obs/record.test.ts`: version 2's layout, and on 12 random games of v1's training teams its records against the request, the sim and the tracker: own fields and PP where the request lists it; weather, terrain, Trick Room, each side's hazards and screens; the actives' volatiles (those the sim names the same), types and boosts; the sign of damage and heal events; opposing items, abilities and moves the record calls revealed are what the sim holds; `noPrior` is 0. Also scripted: an item handed over by Trick, and Skill Swap from either side.
- `worker/obs/calcs.test.ts`: on 8 random games, version 2's calcs against calcs on the prior set the builder chose (`Builder.prior`), with what the player sees taken from the sim: 0 of 130,837 nonzero calcs differed (2026-11-28). It checks how the inputs reach the calc: the expected values reuse the builder's prior and the tracker's HP, item, ability and hidden-forme state, repeat the builder's forme, item and ability fallbacks, and go through the same `Calcs.compute`. The choice of set is `prior.test.ts`'s. It prints how often the prior set isn't the true set.
- `worker/obs/leak.test.ts`: the leak test (Leak test, above). About 35 s.
- `worker/obs/dex.test.ts`: the committed static tables match the Dex.
- `tyche/obs/test_obs.py`: the version 2 round trip, both ends refusing another version, the tensors' shapes, ids, masks and calcs on real records, and their purity.

## Gotchas

- **A forced switch mid-turn lists a mon the sim rejects.** When Eject Pack forces a switch while the side's own switch is queued, the request lists the queued mon, but choosing it is `[Invalid choice]` (T02; `Side.clearChoice` seeds `switchIns` from the queue). Forcing out the mon that switch was for cancels it (`queue.cancelAction` in `sim/battle-actions.ts`), so the queued mon is legal again afterwards. The env tracks the queued mon per player from its own choice, and clears it after the forced switch, when the mon comes in, or at `|upkeep|`. `mask.test.ts` plays the case out.
- **A locked move accepts `mega` and `zmove` and ignores them** (`Side.chooseMove` returns at the locked move before checking Mega Evolution). The mask leaves them out, so a probe has to compare what the sim does, not whether it accepts the choice.
- **@pkmn/client names weather and terrain as @smogon/calc does** (`field.weather` is `Sand`, `field.terrain` is `Psychic`), and `weatherState.id` is the id of that name (`sand`), not Showdown's. Looked up by Showdown ids, both came out empty and 2.8% of calcs differed from the sim's.
- **@pkmn/client holds 0/0 HP for an opposing mon it hasn't seen,** so `hp / maxhp` is NaN: `test_transport.py` found NaN opposing HP at Team Preview. The record and the calcs take such a mon as full HP (`hpOf` in `calcs.ts`).
- **The request marks slot 1 active at Team Preview,** before any mon is in battle (`getSwitchRequestData`: `active` is `position < active.length`). `record.test.ts` caught it against the sim's `isActive`; the record shows no active mon there.
- **`Teams.unpack` leaves unset EVs and IVs undefined,** and the calc then threw reading `evs.hp`. The sim fills in defaults on its own copy, so true sets come from `battle.sides[i].pokemon[j].set` right after `setPlayer`, when the order is still team order.
- `[Invalid choice]` is counted, logged to stderr and answered by asking again, up to 100 per game. With the queued-switch mask, each one is a mask bug. None occurred in T09's runs (2026-11-26). `train.py` writes the workers' counts to `workers.json`, and `eval.py` reports them.
- **An agent shell can run at background priority** (`ps -o pri= -p $$` prints 4, against 31 normally). There the same in-process run took ~5× as long (3.58 ms per decision against 0.72, 2026-11-26), while one process still showed more than a full core of CPU. So CPU share doesn't reveal it at one process; `bench.py` records the priority and flags such runs. T09's committed timings ran at full speed (CPU share ~1.0 per worker at 12, and the 1-process figure matched in-process runs from before).
- **Version 2's builder keeps three things the raw tracker loses.** @pkmn/client sets an own mon's max HP to 100 once it faints (`0 fnt`), so `stats` keeps the last one seen. A locked move's request lists no PP, and the tracker then empties the active mon's move slots, so own PP falls back to the last value recorded for that mon and move (stale by any use since). And it sets a mon's base ability from any `-ability` line, including Trace's (`[from] ability: Trace`) and the Mega's at `detailschange`, so the prior tracks the base ability itself (Prior, above).
- **A fainted Mega reverts** (`|detailschange|p1: Scizor|Scizor, M|[silent]`), and @pkmn/client then sets its ability to its base species' first ability (Swarm, not Technician). So a fainted opposing Mega's `ability` in version 2 can be wrong; it gets no calcs. `record.test.ts` skips fainted mons' abilities (2026-11-28). T10's layer is where such fixes go.
- **The sim stamps `|t:|` lines with the clock.** Version 2's builder skips them, so records don't depend on them, and the paired leak test compares streams without them.
- **Showdown announces an Air Balloon before the line that hands it over.** A Trick onto a balloon holder gives `|-item|p1a: Gholdengo|Air Balloon` (no `[from]`, as at switch-in) and only then `|-item|p1a: Gholdengo|Air Balloon|[from] move: Trick` (`setItem` runs the item's start event first). Taken line by line, the balloon looked like Gholdengo's own item and no library set was consistent: 1 mon in each of two 30 s bench windows (T16). Thief, Pickpocket and Bestow call `setItem` the same way. `record.test.ts` scripts the Trick case.
- **Flung berries.** Fling of a berry gives `|-heal|p2a: Gholdengo|100/100|[from] item: Sitrus Berry|[of] p1a: Slowbro`, and @pkmn/client's `-heal` handler then sets Gholdengo's item to the berry, which it never held. Bug Bite and Pluck plausibly do the same through the eater's heal after `-enditem|...|[from] stealeat|...|[of] EATER` (not reproduced). The record's `item` shows the tracker's; the prior ignores these items. `record.test.ts` scripts the Fling case (T16's review pass 2).
- **Zoroark with Imposter on the viewer's side:** @pkmn/client credits the viewer's own Zoroark moves to the opposing mon its Ditto transformed into: 196 wrong revealed moves in ~300 random games, after which that mon has `noPrior` (T16's review pass 2, scratch runs). No v1 team or library set has Illusion.
