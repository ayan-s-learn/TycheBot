// One test per fix: a fixed-seed scripted game in which the raw client's field differs from the sim's at a chosen
// decision and the layer's matches it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Battle as Raw } from '@pkmn/client';
import type { ID } from '@pkmn/data';
import { Game, seedOf } from '../sim/battles.ts';
import { Teams } from '../sim/showdown.ts';
import { gens, newClient } from '../obs/tracker.ts';
import type { Tracker } from './layer.ts';

type Client = Raw | Tracker;
const pack = (text: string) => Teams.pack(Teams.import(text.trim().replace(/^[ \t]+/gm, ''))!);

/** A game between two scripted teams, each player's stream fed to a raw client and to the layer. */
class Run {
	readonly game: Game;
	readonly raw: [Raw, Raw] = [new Raw(gens, 'p1' as ID), new Raw(gens, 'p2' as ID)];
	readonly layer: [Tracker, Tracker] = [newClient('p1'), newClient('p2')];

	constructor(p1: string, p2: string, seed = 'layer-test') {
		this.game = new Game({ seed: seedOf(seed), teams: [pack(p1), pack(p2)] });
		this.feed();
		this.step(['default', 'default']);
	}

	/** Each step's choices for p1 and p2; null when that side has nothing to choose. */
	step(...steps: [string | null, string | null][]) {
		for (const [a, b] of steps) {
			if (a) this.game.choose(0, a);
			if (b) this.game.choose(1, b);
			this.feed();
		}
	}

	private feed() {
		for (const side of [0, 1] as const) {
			for (const chunk of this.game.chunks[side]) {
				assert.ok(!chunk.startsWith('|error|'), chunk);
				const lines = chunk.startsWith('|request|') ? [chunk] : chunk.split('\n').filter(l => l.startsWith('|'));
				for (const l of lines) {
					this.raw[side].add(l);
					this.layer[side].add(l);
				}
			}
			this.game.chunks[side].length = 0;
		}
	}

	/** The sim's mon, and each tracker's, by side (0 or 1) and name, as the player `view` sees it. */
	sim(side: 0 | 1, name: string) {
		return this.game.battle.sides[side].pokemon.find(p => p.name === name)!;
	}
	mon(t: Client, side: 0 | 1, name: string) {
		return t[side ? 'p2' : 'p1'].team.find(p => p.name === name)!;
	}
	both(side: 0 | 1, name: string, view: 0 | 1 = side) {
		return [this.mon(this.raw[view], side, name), this.mon(this.layer[view], side, name)] as const;
	}
}

const blissey = `
	Blissey @ Leftovers
	Ability: Serene Grace
	EVs: 252 HP / 252 Def
	- Soft-Boiled
	- Seismic Toss
	- Splash
	- Protect`;

const ids = (slots: { id: string }[]) => slots.map(s => s.id).sort();

test('request slots: no second slot for the same move, and PP counted on the one slot', () => {
	const r = new Run(`
		Scizor @ Leftovers
		Ability: Technician
		EVs: 252 Spe
		- U-turn
		- Bullet Punch
		- Swords Dance
		- Roost

		Blissey @ Leftovers
		Ability: Serene Grace
		- Soft-Boiled
		- Seismic Toss`, blissey);
	r.step(['move 3', 'move 3'], ['move 1', 'move 3'], ['switch 2', null]);
	// Scizor is benched after Swords Dance and U-turn.
	const sim = r.sim(0, 'Scizor');
	const [raw, layer] = r.both(0, 'Scizor');
	assert.ok(raw.moveSlots.length > new Set(raw.moveSlots.map(s => s.id)).size, 'raw has duplicate slots');
	assert.deepEqual(ids(layer.moveSlots), ids(sim.moveSlots));
	const used = (slots: typeof layer.moveSlots, id: string) => slots.find(s => s.id === id)!.ppUsed;
	const simUsed = sim.moveSlots.find(s => s.id === 'uturn')!;
	assert.notEqual(used(raw.moveSlots, 'uturn'), simUsed.maxpp - simUsed.pp, 'raw\'s first U-turn slot is stale');
	for (const s of sim.moveSlots) assert.equal(used(layer.moveSlots, s.id), s.maxpp - s.pp, s.id);
});

test('Pressure\'s extra PP', () => {
	const r = new Run(`
		Scizor @ Leftovers
		Ability: Technician
		EVs: 252 Spe
		- U-turn
		- Swords Dance

		Blissey @ Leftovers
		Ability: Serene Grace
		- Soft-Boiled`, `
		Corviknight @ Leftovers
		Ability: Pressure
		- Roost
		- Body Press`);
	r.step(['move 1', 'move 1'], ['switch 2', null]);
	const slot = r.sim(0, 'Scizor').moveSlots.find(s => s.id === 'uturn')!;
	assert.equal(slot.maxpp - slot.pp, 2);
	for (const view of [0, 1] as const) {
		const [raw, layer] = r.both(0, 'Scizor', view);
		assert.notEqual(raw.moveSlots.find(s => s.id === 'uturn')!.ppUsed, 2, `view ${view}`);
		assert.equal(layer.moveSlots.find(s => s.id === 'uturn')!.ppUsed, 2, `view ${view}`);
	}
});

test('request ids: Return\'s power and Hidden Power\'s type are not moves of their own', () => {
	const r = new Run(`
		Porygon2 @ Eviolite
		Ability: Download
		- Return
		- Hidden Power [Fire]
		- Recover
		- Thunder Wave`, `
		Blissey @ Leftovers
		Ability: Serene Grace
		- Soft-Boiled
		- Seismic Toss`);
	r.step(['move 1', 'move 1']);
	const sim = r.sim(0, 'Porygon2');
	const [raw, layer] = r.both(0, 'Porygon2');
	assert.ok(raw.moveSlots.some(s => s.id === 'return102' || s.id === 'hiddenpowerfire'), ids(raw.moveSlots).join());
	assert.deepEqual(ids(layer.moveSlots), ids(sim.moveSlots));
	assert.equal(layer.moveSlots.length, 4);
});

test('a locked move\'s request keeps the active\'s move slots', () => {
	const r = new Run(`
		Dragonite @ Leftovers
		Ability: Inner Focus
		- Outrage
		- Extreme Speed
		- Roost
		- Dragon Dance`, `
		Blissey @ Leftovers
		Ability: Serene Grace
		EVs: 252 HP / 252 Def
		- Soft-Boiled
		- Seismic Toss`);
	r.step(['move 1', 'move 1']);
	const request = JSON.parse(r.game.battle.sides[0].activeRequest ? JSON.stringify(r.game.battle.sides[0].activeRequest) : 'null');
	assert.ok(request.active[0].moves.length === 1 && !('pp' in request.active[0].moves[0]), 'locked into Outrage');
	const sim = r.sim(0, 'Dragonite');
	const [raw, layer] = r.both(0, 'Dragonite');
	assert.equal(raw.moveSlots.length, 0);
	assert.deepEqual(ids(layer.moveSlots), ids(sim.moveSlots));
	for (const s of sim.moveSlots) assert.equal(layer.moveSlots.find(m => m.id === s.id)!.ppUsed, s.maxpp - s.pp, s.id);
});

test('a damaging Z-Move: Z-used set, and its name kept out of the mon\'s moves', () => {
	const r = new Run(`
		Charizard @ Firium Z
		Ability: Blaze
		- Flamethrower
		- Roost`, `
		Blissey @ Leftovers
		Ability: Serene Grace
		EVs: 252 HP / 252 SpD
		- Soft-Boiled
		- Seismic Toss`);
	r.step(['move 1 zmove', 'move 1']);
	const sim = r.sim(0, 'Charizard');
	assert.ok(r.game.battle.sides[0].zMoveUsed);
	// The opponent's view: the player's own request replaces its active's slots.
	const [raw, layer] = r.both(0, 'Charizard', 1);
	assert.ok(raw.moveSlots.some(s => s.id === 'infernooverdrive'), ids(raw.moveSlots).join());
	assert.ok(layer.moveSlots.every(s => sim.moveSlots.some(m => m.id === s.id)), ids(layer.moveSlots).join());
	for (const view of [0, 1] as const) {
		assert.equal((r.raw[view] as any).zUsed, undefined);
		assert.deepEqual(r.layer[view].zUsed, { p1: true, p2: false });
	}
});

test('Mega-used survives a fainted Mega\'s revert', () => {
	const r = new Run(`
		Scizor @ Scizorite
		Ability: Technician
		Level: 1
		- Bullet Punch
		- Roost

		Blissey @ Leftovers
		Ability: Serene Grace
		- Soft-Boiled`, `
		Heatran @ Leftovers
		Ability: Flash Fire
		- Flamethrower
		- Protect`);
	r.step(['move 1 mega', 'move 1'], ['switch 2', null]);
	assert.ok(r.game.battle.log.some(l => l.startsWith('|-mega|p1a: Scizor')));
	assert.ok(r.sim(0, 'Scizor').fainted);
	for (const view of [0, 1] as const) {
		// Without the flag, Mega-used is only a Mega forme on the side, and the fainted Mega has reverted.
		assert.ok(!r.raw[view].p1.team.some(p => p.species.isMega), `view ${view}`);
		assert.deepEqual(r.layer[view].megaUsed, { p1: true, p2: false });
	}
});


test('a heal without [from] keeps the toxic counter, and Rest clears it', () => {
	const r = new Run(`
		Blissey @ Leftovers
		Ability: Serene Grace
		EVs: 252 HP / 252 Def
		- Soft-Boiled
		- Rest
		- Splash`, `
		Skarmory @ Leftovers
		Ability: Sturdy
		- Toxic
		- Splash`);
	// Toxic, two turns of poison, then Soft-Boiled's heal (no [from]) and another turn.
	r.step(['move 3', 'move 1'], ['move 3', 'move 2'], ['move 1', 'move 2']);
	const stage = (r.sim(0, 'Blissey').statusState as any).stage;
	assert.equal(stage, 3);
	for (const view of [0, 1] as const) {
		const [raw, layer] = r.both(0, 'Blissey', view);
		assert.notEqual(raw.statusState.toxicTurns, stage, `view ${view}`);
		assert.equal(layer.statusState.toxicTurns, stage, `view ${view}`);
	}
	r.step(['move 2', 'move 2']);
	assert.equal(r.sim(0, 'Blissey').status, 'slp');
	for (const view of [0, 1] as const) assert.equal(r.both(0, 'Blissey', view)[1].statusState.toxicTurns, 0, `view ${view}`);
});

test('Leech Seed\'s silent heal keeps the sleep counter', () => {
	const r = new Run(`
		Blissey @ Leftovers
		Ability: Serene Grace
		EVs: 252 Spe
		- Leech Seed
		- Splash`, `
		Snorlax @ Leftovers
		Ability: Thick Fat
		- Spore
		- Body Slam`);
	r.step(['move 1', 'move 1'], ['move 2', 'move 2']);
	const p = r.sim(0, 'Blissey'), st = p.statusState as any;
	assert.equal(p.status, 'slp');
	assert.ok(r.game.battle.log.some(l => /^\|-heal\|p1a: Blissey\|[^|]*\|\[silent\]$/.test(l)), 'a silent heal while asleep');
	const slept = st.startTime - st.time;
	assert.ok(slept > 0);
	for (const view of [0, 1] as const) {
		const [raw, layer] = r.both(0, 'Blissey', view);
		assert.notEqual(raw.statusState.sleepTurns, slept, `view ${view}`);
		assert.equal(layer.statusState.sleepTurns, slept, `view ${view}`);
	}
});

test('the toxic counter stops at 15, as the sim\'s stage does', () => {
	const r = new Run(`
		Gliscor @ Toxic Orb
		Ability: Poison Heal
		- Splash`, blissey);
	for (let t = 0; t < 18; t++) r.step(['move 1', 'move 3']);
	const stage = (r.sim(0, 'Gliscor').statusState as any).stage;
	assert.equal(stage, 15);
	for (const view of [0, 1] as const) {
		const [raw, layer] = r.both(0, 'Gliscor', view);
		assert.ok(raw.statusState.toxicTurns > 15, `view ${view}`);
		assert.equal(layer.statusState.toxicTurns, 15, `view ${view}`);
	}
});

test('a charge turn: the two-turn volatiles while charging, none when the charge is skipped', () => {
	const r = new Run(blissey, `
		Talonflame
		Ability: Flame Body
		EVs: 252 Spe
		- Fly

		Venusaur @ Power Herb
		Ability: Chlorophyll
		- Solar Beam`);
	r.step(['move 4', 'move 1']);
	const sim = Object.keys(r.sim(1, 'Talonflame').volatiles);
	assert.ok(sim.includes('twoturnmove') && sim.includes('fly'), sim.join());
	for (const view of [0, 1] as const) {
		const [raw, layer] = r.both(1, 'Talonflame', view);
		assert.ok(!raw.volatiles.fly && !raw.volatiles.twoturnmove, `view ${view}`);
		assert.ok(layer.volatiles.fly && layer.volatiles.twoturnmove, `view ${view}`);
	}
	r.step(['move 3', 'move 1'], ['move 3', 'switch 2'], ['move 3', 'move 1']);
	assert.ok(r.game.battle.log.some(l => l.startsWith('|-enditem|p2a: Venusaur|Power Herb')));
	assert.deepEqual(Object.keys(r.sim(1, 'Venusaur').volatiles).filter(v => v === 'twoturnmove' || v === 'solarbeam'), []);
	for (const view of [0, 1] as const) {
		const layer = r.mon(r.layer[view], 1, 'Venusaur');
		assert.ok(!layer.volatiles.twoturnmove && !layer.volatiles.solarbeam, `view ${view}`);
	}
});

test('a charged move aborted by a confusion self-hit leaves no charge volatiles', () => {
	const r = new Run(`
		Mew @ Leftovers
		Ability: Synchronize
		EVs: 252 Spe
		- Confuse Ray
		- Splash`, `
		Talonflame
		Ability: Flame Body
		- Fly
		- Splash`, 'conf-1');
	r.step(['move 1', 'move 1']);
	assert.ok(r.sim(1, 'Talonflame').volatiles.twoturnmove, 'charging');
	r.step(['move 2', 'move 1']);
	assert.ok(r.game.battle.log.some(l => /^\|-damage\|p2a: Talonflame\|[^|]*\|\[from\] confusion$/.test(l)), 'hit itself');
	assert.deepEqual(Object.keys(r.sim(1, 'Talonflame').volatiles), ['confusion']);
	for (const view of [0, 1] as const) assert.deepEqual(Object.keys(r.both(1, 'Talonflame', view)[1].volatiles), ['confusion'], `view ${view}`);
});

test('a Future Sight whose target fainted is no longer pending', () => {
	const r = new Run(`
		Slowking @ Leftovers
		Ability: Own Tempo
		- Future Sight
		- Splash`, `
		Mew @ Leftovers
		Ability: Synchronize
		- Memento
		- Splash

		Blissey @ Leftovers
		Ability: Serene Grace
		- Splash`);
	r.step(['move 1', 'move 2'], ['move 2', 'move 2'], ['move 2', 'move 1'], [null, 'switch 2']);
	assert.ok(r.game.battle.log.some(l => l.startsWith('|-hint|Future Sight did not hit because the target is fainted')));
	assert.ok(!r.game.battle.sides[1].slotConditions[0].futuremove);
	for (const view of [0, 1] as const) {
		assert.ok(r.raw[view].p1.sideConditions.futuresight, `view ${view}`);
		assert.ok(!r.layer[view].p1.sideConditions.futuresight && !r.layer[view].p2.sideConditions.futuresight, `view ${view}`);
	}
});

test('both sides\' Future Sight due, one target fainted: the failed one is removed', () => {
	const r = new Run(`
		Mew @ Leftovers
		Ability: Synchronize
		- Future Sight
		- Splash
		- Memento

		Blissey @ Leftovers
		Ability: Serene Grace
		- Splash`, `
		Slowking @ Leftovers
		Ability: Own Tempo
		- Future Sight
		- Splash`);
	r.step(['move 1', 'move 1'], ['move 2', 'move 2'], ['move 3', 'move 2'], ['switch 2', null]);
	const log = r.game.battle.log;
	assert.ok(log.some(l => l.startsWith('|-hint|Future Sight did not hit because the target is fainted')));
	assert.ok(log.some(l => l.startsWith('|-end|p2a: Slowking|move: Future Sight')));
	assert.ok(r.game.battle.sides.every(s => !s.slotConditions[0].futuremove));
	for (const view of [0, 1] as const) {
		assert.ok(!r.layer[view].p1.sideConditions.futuresight && !r.layer[view].p2.sideConditions.futuresight, `view ${view}`);
	}
});

test('a Z-Wish is a pending Wish', () => {
	const r = new Run(`
		Vaporeon @ Normalium Z
		Ability: Water Absorb
		- Wish
		- Splash`, blissey);
	r.step(['move 1 zmove', 'move 3']);
	assert.ok(r.game.battle.log.some(l => l.startsWith('|move|p1a: Vaporeon|Z-Wish')));
	assert.ok(r.game.battle.sides[0].slotConditions[0].wish);
	for (const view of [0, 1] as const) {
		assert.ok(!r.raw[view].p1.sideConditions.wish, `view ${view}`);
		assert.ok(r.layer[view].p1.sideConditions.wish, `view ${view}`);
	}
});

test('a pending Wish, which ends without a line at full HP', () => {
	const r = new Run(`
		Vaporeon @ Leftovers
		Ability: Water Absorb
		- Wish
		- Splash`, blissey);
	const pending = () => !!r.game.battle.sides[0].slotConditions[0].wish;
	r.step(['move 1', 'move 3']);
	assert.ok(pending());
	for (const view of [0, 1] as const) {
		assert.ok(!r.raw[view].p1.sideConditions.wish, `view ${view}`);
		assert.ok(r.layer[view].p1.sideConditions.wish, `view ${view}`);
	}
	r.step(['move 2', 'move 3']);
	assert.ok(!pending());
	assert.ok(!r.game.battle.log.some(l => l.includes('[from] move: Wish')));
	for (const view of [0, 1] as const) assert.ok(!r.layer[view].p1.sideConditions.wish, `view ${view}`);
});

for (const [move, id] of [['Healing Wish', 'healingwish'], ['Lunar Dance', 'lunardance']] as const) {
	test(`a pending ${move}, kept through a full-HP switch-in and gone once used`, () => {
		const r = new Run(`
			Mew @ Leftovers
			Ability: Synchronize
			- ${move}

			Blissey @ Leftovers
			Ability: Serene Grace
			- Splash

			Chansey @ Eviolite
			Ability: Natural Cure
			- Splash`, blissey);
		const pending = () => !!r.game.battle.sides[0].slotConditions[0][id];
		const layer = (view: 0 | 1) => !!r.layer[view].p1.sideConditions[id];
		r.step(['move 1', 'move 3']);
		assert.ok(pending(), 'pending at the forced switch');
		for (const view of [0, 1] as const) {
			assert.ok(!r.raw[view].p1.sideConditions[id], `view ${view}`);
			assert.ok(layer(view), `view ${view}`);
		}
		// Blissey comes in at full HP and keeps it pending; Seismic Toss; Chansey (full HP) in; Blissey back in, healed.
		r.step(['switch 2', null], ['move 1', 'move 2'], ['switch 3', 'move 3']);
		assert.ok(pending(), 'still pending after full-HP switch-ins');
		for (const view of [0, 1] as const) assert.ok(layer(view), `view ${view}`);
		r.step(['switch 3', 'move 3']); // the request lists the active first: Chansey, Mew, Blissey
		assert.ok(r.game.battle.log.some(l => l.endsWith(`[from] move: ${move}`)));
		assert.ok(!pending());
		for (const view of [0, 1] as const) assert.ok(!layer(view), `view ${view}`);
	});
}

test('Gastro Acid\'s volatile', () => {
	const r = new Run(`
		Mew @ Leftovers
		Ability: Synchronize
		- Gastro Acid`, blissey);
	r.step(['move 1', 'move 3']);
	assert.ok(r.sim(1, 'Blissey').volatiles.gastroacid);
	for (const view of [0, 1] as const) {
		const [raw, layer] = r.both(1, 'Blissey', view);
		assert.ok(!raw.volatiles.gastroacid && layer.volatiles.gastroacid, `view ${view}`);
	}
});

test('Yawn stays through another status, as in the sim', () => {
	const r = new Run(`
		Gliscor @ Toxic Orb
		Ability: Poison Heal
		- Splash`, `
		Mew @ Leftovers
		Ability: Synchronize
		EVs: 252 Spe
		- Yawn`);
	r.step(['move 1', 'move 1']);
	const sim = r.sim(0, 'Gliscor');
	assert.equal(sim.status, 'tox');
	assert.ok(sim.volatiles.yawn);
	for (const view of [0, 1] as const) {
		const [raw, layer] = r.both(0, 'Gliscor', view);
		assert.ok(!raw.volatiles.yawn && layer.volatiles.yawn, `view ${view}`);
	}
});

test('a type added by Forest\'s Curse is among the types', () => {
	const r = new Run(`
		Mew @ Leftovers
		Ability: Synchronize
		- Forest's Curse`, blissey);
	r.step(['move 1', 'move 3']);
	const sim = r.sim(1, 'Blissey').getTypes();
	assert.deepEqual(sim, ['Normal', 'Grass']);
	for (const view of [0, 1] as const) {
		const [raw, layer] = r.both(1, 'Blissey', view);
		assert.deepEqual(raw.types, ['Normal'], `view ${view}`);
		assert.deepEqual(layer.types, sim, `view ${view}`);
	}
});

test('Regenerator\'s heal on switching out, estimated for a species with no other ability', () => {
	const r = new Run(`
		Mew @ Leftovers
		Ability: Synchronize
		- Seismic Toss
		- Splash`, `
		Tornadus-Therian @ Leftovers
		Ability: Regenerator
		- Splash

		Blissey @ Leftovers
		Ability: Serene Grace
		- Splash`);
	r.step(['move 1', 'move 1'], ['move 1', 'move 1'], ['move 2', 'switch 2']);
	const sim = r.sim(1, 'Tornadus');
	assert.ok(sim.hp < sim.maxhp);
	const truth = sim.hp / sim.maxhp;
	const [raw, layer] = r.both(1, 'Tornadus', 0);
	assert.ok(Math.abs(raw.hp / raw.maxhp - truth) > 0.2, `raw ${raw.hp}/${raw.maxhp}, sim ${truth}`);
	// Shown HP is rounded up to a percent, and the estimate starts from it.
	assert.ok(layer.hp / layer.maxhp - truth >= 0 && layer.hp / layer.maxhp - truth < 0.0125, `layer ${layer.hp}/${layer.maxhp}, sim ${truth}`);
	// The player's own mon: the request has its HP.
	const own = r.mon(r.layer[1], 1, 'Tornadus');
	assert.equal(own.hp, sim.hp);
});

test('no Regenerator estimate while Gastro Acid suppresses it', () => {
	const r = new Run(`
		Mew @ Leftovers
		Ability: Synchronize
		- Seismic Toss
		- Gastro Acid
		- Splash`, `
		Tornadus-Therian @ Leftovers
		Ability: Regenerator
		- Splash

		Blissey @ Leftovers
		Ability: Serene Grace
		- Splash`);
	r.step(['move 1', 'move 1'], ['move 2', 'move 1'], ['move 3', 'switch 2']);
	const sim = r.sim(1, 'Tornadus'), truth = sim.hp / sim.maxhp;
	const layer = r.mon(r.layer[0], 1, 'Tornadus');
	assert.ok(layer.hp / layer.maxhp - truth >= 0 && layer.hp / layer.maxhp - truth < 0.0125, `layer ${layer.hp}/${layer.maxhp}, sim ${truth}`);
});

test('Pressure on a move\'s last PP: the count stops at its max', () => {
	const r = new Run(`
		Machamp
		Ability: No Guard
		Level: 1
		- Close Combat`, `
		Blissey @ Leftovers
		Ability: Serene Grace
		- Splash

		Corviknight @ Leftovers
		Ability: Pressure
		- Splash`);
	// One use into Blissey, then four into Corviknight's Pressure: 1 + 2 + 2 + 2 + 1 of 8.
	r.step(['move 1', 'move 1'], ['move 1', 'switch 2'], ['move 1', 'move 1'], ['move 1', 'move 1'], ['move 1', 'move 1']);
	const slot = r.sim(0, 'Machamp').moveSlots[0];
	assert.equal(slot.pp, 0);
	const request = r.game.battle.sides[0].activeRequest as any;
	assert.deepEqual(request.active[0].moves.map((m: any) => m.id), ['struggle']);
	assert.equal(r.mon(r.layer[0], 0, 'Machamp').moveSlots[0].ppUsed, slot.maxpp);
});

test('a message type outside the allowlist throws, naming it', () => {
	const t = newClient('p1');
	assert.throws(() => t.add('|-primal|p1a: Kyogre'), /allowlist: -primal/);
	assert.throws(() => t.add('|nonsense|1'), /allowlist: nonsense/);
	for (const l of ['|t:|1795569844', '|-crit|p2a: Blissey', '|j|☆someone', '|', '|-hint|Some text.', '|-zbroken|p2a: Blissey']) t.add(l);
});
