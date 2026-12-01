# Observation builder

Component 2 of plan.md, as far as it is built: record version 2, the first cut of Network v0's observation, written per decision by the Node env workers ([env-workers](env-workers.md)), and the tensors the net reads. [T16](../../tasks/T16-observation/README.md) built it on @pkmn/client as is. D7 owns the design.

## Status (2026-11-29)

- **Record version 2** carries the field, items, abilities, volatiles, PP, Mega and Z availability, the last 16 events, and calcs on D7's prior instead of the opponents' true sets. It passes the hidden-content leak test (Leak test, below). At 12 workers it ran ~10.1k decisions/s, 1.19 ms per decision per process, against 1.06 ms for version 1 with the same seeds and teams (T16, Result: Cost).
- Not in it yet: the evidence features; T22's second leak test (player against spectator stream) and D7's 1760 fallback (a mon with no consistent library set gets no calcs). Opposing `stats` are 0: the prior's spread isn't turned into stats.
- Tracking is T10's layer over @pkmn/client (Tracker layer, below), for both record versions. Illusion and Transform are T20's.
- An opposing Transform or Illusion doesn't stop a version 2 worker, as it does a version 1 worker (env-workers, Status): T16's review pass 2 ran ~300 random games on teams built for such mechanics (Illusion, Imposter, Transform, Trace, Mummy, Skill Swap, Entrainment, Fling and more) without an error (scratch runs, not kept). It does misattribute moves with Zoroark and Imposter on the viewer's side (Gotchas).

## Code

| Path | What it is |
|---|---|
| `worker/obs/builder.ts` | `Builder`: version 2 for one player over one game. Fed the player's lines and requests; takes its own sets and the library, never the opponent's |
| `worker/obs/prior.ts` | `Library`: D7's prior from a `species_sets.json` |
| `worker/obs/record.ts`, `vocab.ts` | Version 2's layout and code lists, and its ids |
| `worker/obs/dex.ts` | The static dex tables, written to `tyche/obs/dex/<vocab hash>.json` |
| `worker/obs/main.ts` | The version 2 worker process (env-workers, Transport) |
| `tyche/obs/record.py`, `tensor.py` | Version 2's dtype, and the tensorizer |
| `tyche/obs/bench.py` | The env benchmark at either version |

`Env` in `worker/skeleton/env.ts` writes version 2 with `record: 2` (and `library`), through a `Builder` per player. The tracker both versions use is `newClient` in `worker/obs/tracker.ts` (env-workers, Code).

## Record, version 2

One per decision, as version 1 (env-workers, Record, version 1). 1,623 words (6,492 bytes): the i4 fields first, then the f4 fields from `fieldNum` on. The code lists named below (`WEATHERS`, `VOLATILES`, `EVENTS` and the rest) are in `worker/obs/record.ts`, mirrored in `tyche/obs/record.py`. Mons are 0–5 own, in the request's order, and 6–11 opposing: the opposing active first if there is one, then the rest in Team Preview order. So calcs keep the opposing active in column 0.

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

A library set is consistent if it holds every revealed move, the item, the ability and the Mega. A Mega combination's sets can differ in base ability, so once one is shown, picking by whole-combination weight (below) can pick a combination whose consistent sets weigh less than another's: 8 of 2,053 single reveals in library v0 (T16's review pass 2), and a Mega's base ability is rarely shown in singles. D7 counts the whole weight (the user's call, 2026-11-29). Combinations are keyed with Hidden Power's type dropped, so two that differed only in it would merge; library v0 has none. The prior is the consistent set with the most combination weight, ties to the first in file order: with one key that is the first consistent set in file order. `priorConfidence` is the weight of the chosen combination's consistent sets, as a share of all consistent sets' weight. A mon with no consistent set gets `noPrior`, the revealed moves, and no calcs, and is counted in the stats' `noPrior` (once per player and game). Every training set is a library set, so on v1's training teams any count is a bug: after the Air Balloon fix (Gotchas) it was 0 in 11,206 random games and in T16's timed runs. Held-out teams can run out (team-pool.md).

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

The scalings (the divisors above) are first guesses, not tuned.

**Static tables** (`worker/obs/dex.ts`, columns in `SPECIES_COLUMNS` and `MOVE_COLUMNS`): per species its base stats and types; per move the static features Network v0 lists, with secondary effects counted at their chance. `node worker/obs/dex.ts` rewrites the file; `dex.test.ts` checks it matches the Dex.

## Leak test

The hidden-content leak test (plan.md, Phase 1 exit), on version 2:
- `Builder`'s constructor takes the side, its own sets, the library and a counter: no opposing sets (`leak.test.ts`, checked by `tsc`). The type can't tell own sets from the opponent's; `Env` passes `game.sets[side]`.
- **Rebuilt from the stream:** on 100 random games, every record rebuilt from the builder's logged inputs (lines, requests, and each build's request, queued switch and game id) by a fresh builder with the player's own sets and the library is bit-identical to the env's. The env keeps the inputs with `transcripts: true`. The logged lines must be the player's channel extracted from the battle's full log (`extractChannelMessages`), up to the game's last update, which no decision follows, and every request it was fed or built from must be its own side's. So feeding the builder another channel's lines or the other side's requests fails too.
- **Paired games:** pairs with the same seed, teams and actions (drawn per side and decision index, so equal masks give equal actions), where one opposing mon differs in spread, nature, an unrevealed move, item, ability, Hidden Power's type, or Urshifu's forme. p1's records must be bit-identical up to the first stream line where p1's two streams differ, each stream checked as above; p1's own requests may differ before then. A variant that leaves the set unchanged once the sim fills in its defaults is skipped, and each variant must compare decisions after turn 1. How far that reaches varies by variant: forme and spread pairs diverge soonest, and the test plays at most 6 pairs per variant (T16, Result, has the counts).
- The tensorizer gives bit-identical tensors for bit-identical records, and each record tensorized alone gives its row of the batch's, so no record depends on the others in its batch, which holds the other player's (`test_obs.py`).

Both stream parts failed when the true opposing item was planted in the record by hand (a one-off check, T16, Result). The test runs with the Node tests, so every change to the builder, the env or the tracker reruns it.

## Commands

From the root, after setup (AGENTS.md, Conventions), with `nvm use` in the same command:

```bash
uv run python -m tyche.obs.bench --out <file.jsonl> --record 2 --workers 12 --runs 1 --start <i>
node worker/obs/dex.ts
```

`tyche/obs/bench.py` (a copy of T09's with `--record`) plays v1's training teams by default, at `--record 2` unless given 1, for `--runs` runs. Runs with the same `--start` use the same seeds and teams at either version, but not the same games: actions are drawn in batch-arrival order across workers. Take timings under the timing lock (AGENTS.md, Conventions); the flags T16 ran are in its Outputs. Rerun `dex.ts` if the pin or the vocab changes: `dex.test.ts` fails until the tables are rewritten.

What the tests cover (AGENTS.md, Conventions: Tests):

- `worker/obs/prior.test.ts`: the library keys, the file-order rule, Mega and Hidden Power consistency, confidence, and a hidden forme across two keys on a small hand-made library.
- `worker/obs/record.test.ts`: version 2's layout, and on 12 random games of v1's training teams its records against the request, the sim and the tracker: own fields and PP where the request lists it; weather, terrain, Trick Room, each side's hazards and screens; the actives' volatiles (those the sim names the same), types and boosts; the sign of damage and heal events; opposing items, abilities and moves the record calls revealed are what the sim holds; `noPrior` is 0. Also scripted: an item handed over by Trick, Skill Swap from either side, and a berry Flung at a mon.
- `worker/obs/calcs.test.ts`: on 8 random games, version 2's calcs against calcs on the prior set the builder chose (`Builder.prior`), with what the player sees taken from the sim: 0 of 130,837 nonzero calcs differed (2026-11-28). It checks how the inputs reach the calc: the expected values reuse the builder's prior and the tracker's HP, item, ability and hidden-forme state, repeat the builder's forme, item and ability fallbacks, and go through the same `Calcs.compute`. The choice of set is `prior.test.ts`'s. It prints how often the prior set isn't the true set.
- `worker/obs/leak.test.ts`: the leak test (Leak test, above). About 35 s.
- `worker/obs/dex.test.ts`: the committed static tables match the Dex.
- `tyche/obs/test_obs.py`: the version 2 round trip, both ends refusing another version, the tensors' shapes, ids, masks and calcs on real records, and their purity.

## Tracker layer

`worker/tracker/layer.ts` ([T10](../../tasks/T10-tracker-layer/README.md), 2026-11-29): `Tracker`, a subclass of @pkmn/client 0.7.4's `Battle`, which `newClient` returns. It puts its own `Pokemon` subclass in through the client's `Side` provider; the package is unchanged. Its constructor takes the client's first two arguments: the `Generations` and the player's side, or null for the spectator's stream.

It fixes the following. Each fix has a test in `worker/tracker/layer.test.ts` where the raw client differs from the sim and the layer matches it, and the layer's own guards (Regenerator suppressed, both sides' Future Sight due) have tests where it matches the sim. Each test fails with its fix removed (`tasks/T10-tracker-layer/mutate.py`).
- **Move slots:** request slots get the move's name and `virtual: false`, request ids (`return102`, `hiddenpowerfire`) become moves (`return`, `hiddenpower`), and duplicates merge. `rememberMove` then counts PP on the one slot, so own bench mons' PP is the sim's.
- **A request listing a move without PP** (locked move, recharge, Struggle) keeps the active's slots instead of emptying them.
- **Pressure:** the client compares the foe's ability id with `'Pressure'`, so it never counted the extra PP. The layer counts it, capped at the move's max where the slot came from a request (own mons); an opposing move's count can go one past its max, which the builder's PP fraction floors at 0.
- **`megaUsed` and `zUsed`** per side, from `-mega` and `-zpower`. They survive a fainted Mega's revert. A damaging Z-Move's name is kept out of the mon's moves.
- **Counters:** a `-heal` without `[from]` (Recover, Roost, Leech Seed's silent heal) no longer zeroes the sleep and toxic counters, any status other than toxic (Rest) clears the toxic counter, and the toxic counter stops at 15.
- **Charge turns:** `-prepare` of a charge move adds `twoturnmove` and the move's volatile until the mon's next move; `-anim` (sun, Power Herb) and a confusion self-hit, which aborts the charge, remove them. Chilly Reception's `-prepare` adds nothing.
- **Future attacks:** a Future Sight or Doom Desire whose target fainted, shown only by a `-hint`, is removed. If both sides' are due that turn, it is the one whose target's slot is empty (the faint line comes first).
- **Pending slot effects** in `sideConditions`, as the client keeps Future Sight: `wish` (a Z-Wish too) until its heal or the end of the next turn, `healingwish` and `lunardance` until their heal (gen 9 keeps them through a full-HP switch-in).
- **Volatiles:** `gastroacid` at `-endability`, which only Gastro Acid sends at the pin; Yawn kept through another status, as the sim keeps it.
- **`types`** includes a type added by Forest's Curse or Trick-or-Treat, as the sim's `getTypes()` does. The record's two slots drop it for a dual-type mon.
- **Regenerator:** an opposing mon switching out gains a third of its max HP when its ability is Regenerator, revealed or the only one its species has (Tornadus-Therian in v1), and isn't suppressed. The estimate starts from the shown HP, which Showdown rounds up to a percent. Own mons' HP comes from the request.
- **Allowlist:** `IGNORED` lists the types the client may ignore (hit results, hints, text, timestamps, room lines), and the layer reads `-zpower`, `-prepare`, `-anim` and `-hint`. Any other type the client has no handler for throws, naming it.

Left to T20: Illusion (T08's partial re-attribution at `|replace|` is in, untested); a transformed own mon's request moves, which the client writes onto the foe's entry; and the PP of an own Z-Move's base move when the user is forced out before its next request (the line names only the Z-Move). Known misses (T10's review passes): a Magic Bounce reflection ends a charging mon's charge volatiles early; Early Bird's sleep turns count once, not twice; Regenerator isn't estimated under Neutralizing Gas when the holder has Ability Shield; a Wish used on turn 256 (or 512, 768) never resolves in the sim, but the layer ends it after two turns. Only the last can happen with v1's teams, in a game past turn 255.

Checked on 2026-11-29 with `node tasks/T10-tracker-layer/check.ts 1000` (T10, Outputs): no throws and no type outside the allowlist on T04's replays and on 1,000 random games between all 50 v1 teams. On those games it also compares, at each decision, own move slots and PP, opposing revealed moves, and the actives' sleep and toxic counters, types, `yawn`, `gastroacid` and `twoturnmove` with the sim; the layer's only mismatches were the Z-Move case (T10, Result).

## Gotchas

- **The builder works around three things the raw tracker loses.** @pkmn/client sets an own mon's max HP to 100 once it faints (`0 fnt`), so `stats` keeps the last one seen. A locked move's request lists no PP, and the raw tracker then emptied the active mon's move slots, so own PP fell back to the last value recorded for that mon and move. T10's layer keeps the slots, so the builder's `pp` map no longer matters for that case, and its own `megaUsed` and `zUsed` repeat the layer's. And it sets a mon's base ability from any `-ability` line, including Trace's (`[from] ability: Trace`) and the Mega's at `detailschange`, so the prior tracks the base ability itself (Prior, above).
- **A fainted Mega reverts** (`|detailschange|p1: Scizor|Scizor, M|[silent]`), and @pkmn/client then sets its ability to its base species' first ability (Swarm, not Technician). So a fainted opposing Mega's `ability` in version 2 can be wrong; it gets no calcs. `record.test.ts` skips fainted mons' abilities (2026-11-28). T10's layer leaves it, since the tensors' `present` leaves fainted mons out.
- **The sim stamps `|t:|` lines with the clock.** The builder skips them, so records don't depend on them, and the paired leak test compares streams without them.
- **Showdown announces an Air Balloon before the line that hands it over.** A Trick onto a balloon holder gives `|-item|p1a: Gholdengo|Air Balloon` (no `[from]`, as at switch-in) and only then `|-item|p1a: Gholdengo|Air Balloon|[from] move: Trick` (`setItem` runs the item's start event first). Taken line by line, the balloon looked like Gholdengo's own item and no library set was consistent: 1 mon in each of two 30 s bench windows (T16). Thief, Pickpocket and Bestow call `setItem` the same way. `record.test.ts` scripts the Trick case.
- **Flung berries.** Fling of a berry gives `|-heal|p2a: Gholdengo|100/100|[from] item: Sitrus Berry|[of] p1a: Slowbro`, and @pkmn/client's `-heal` handler then sets Gholdengo's item to the berry, which it never held. Bug Bite and Pluck plausibly do the same through the eater's heal after `-enditem|...|[from] stealeat|...|[of] EATER` (not reproduced). The record's `item` shows the tracker's; the prior ignores these items. `record.test.ts` scripts the Fling case (T16's review pass 2).
- **Types the corpus lacks throw:** `-nothing` (Splash) is in no replay or random game of T08's or T10's, and the allowlist first met it in the layer's tests. Add such a type to `IGNORED` once it is read and found to carry no state.
- **Zoroark with Imposter on the viewer's side:** @pkmn/client credits the viewer's own Zoroark moves to the opposing mon its Ditto transformed into: 196 wrong revealed moves in ~300 random games, after which that mon has `noPrior` (T16's review pass 2, scratch runs). No v1 team or library set has Illusion.
