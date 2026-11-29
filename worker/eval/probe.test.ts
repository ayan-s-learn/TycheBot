import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadPool, seedOf } from '../sim/battles.ts';
import { PRNG, Teams } from '../sim/showdown.ts';
import { randomLegal, step } from '../skeleton/drive.ts';
import { Env } from '../skeleton/env.ts';
import { OFFSET, RECORD_WORDS } from '../skeleton/record.ts';
import { MaskCheck, probe, save } from './probe.ts';

const POOL = loadPool(new URL('../../data/pool/v1/teams.jsonl', import.meta.url).pathname);
const pack = (text: string) => Teams.pack(Teams.import(text));

/** An env playing one game of these two teams. */
const scripted = (p1: string, p2: string, seed: string) =>
	new Env({ worker: 0, battles: 1, seed: 0, pool: [], turnCap: 300, games: () => ({ seed: seedOf(seed), teams: [pack(p1), pack(p2)] }) });

test('on random games of v1 training teams, no failures, and every kind of the common ones is seen', () => {
	const env = new Env({ worker: 0, battles: 4, seed: 'probe-test', pool: POOL, turnCap: 300 });
	const check = new MaskCheck();
	const rng = new PRNG(seedOf('probe-test-actions'));
	while (env.counts.games < 4) step(env, (_, mask) => randomLegal(mask, k => rng.random(k)), s => check.run(env, s.ints, 0));
	const r = check.report();
	assert.deepEqual(r.failures, { maskedOut: 0, invalid: 0, ignored: 0 }, JSON.stringify(r.examples[0]));
	assert.equal(r.probes, 18 * r.requests);
	for (const k of ['preview', 'move', 'switch', 'mega', 'zmove'] as const) assert.ok(r.kinds[k] > 0, k);
	assert.ok(r.legal > r.requests && r.maskedIn >= r.legal);
});

test('a mask that leaves out a legal action, or lets in an illegal one, is caught', () => {
	const env = new Env({ worker: 0, battles: 1, seed: 'probe-planted', pool: POOL, turnCap: 300 });
	const check = new MaskCheck();
	step(env, () => 12, s => {
		// Team Preview for both players: leave out p1's lead 2 and p2's lead 6, and let in a move for p2.
		s.ints[OFFSET.mask + 13] = 0;
		s.ints[RECORD_WORDS + OFFSET.mask + 17] = 0;
		s.ints[RECORD_WORDS + OFFSET.mask + 0] = 1;
		check.run(env, s.ints, 0);
	});
	const r = check.report();
	assert.equal(r.requests, 2);
	assert.deepEqual(r.failures, { maskedOut: 2, invalid: 1, ignored: 0 });
	assert.deepEqual(r.examples.map(e => [(e as any).side, (e as any).action]), [['p1', 13], ['p2', 0], ['p2', 17]]);
});

test('probe tells rejections apart from what the sim carries out', () => {
	const env = scripted('Scizor\nAbility: Technician\n- Swords Dance', 'Corviknight\nAbility: Pressure\n- Roost', 'probe-kinds');
	step(env, () => 12);
	const battle = env.slots[0].game.battle;
	const saved = save(battle);
	assert.equal(probe(saved, 0, 'move 1'), 'move');
	assert.equal(probe(saved, 0, 'move 2'), 'invalid');
	assert.equal(probe(saved, 0, 'switch 2'), 'invalid'); // no bench
	assert.equal(battle.sides[0].choice.actions.length, 0); // the battle itself is untouched
});

// Magnet Pull traps a Steel type. Unrevealed, it shows as maybeTrapped, for which the mask offers the switches.
for (const [ability, outcome] of [['Magnet Pull', 'unavailable'], ['Sturdy', 'switch']] as const) {
	test(`maybeTrapped by a Magnezone with ${ability}: switching is ${outcome}`, () => {
		const env = scripted(
			'Scizor\nAbility: Technician\n- Swords Dance\n\nCorviknight\nAbility: Pressure\n- Roost',
			`Magnezone\nAbility: ${ability}\n- Protect\n\nBlissey\nAbility: Natural Cure\n- Soft-Boiled`, 'probe-trap');
		step(env, () => 12);
		const check = new MaskCheck();
		step(env, (i, mask) => {
			const d = env.decisions[i];
			if (d.side === 0) {
				assert.equal((d.request.active![0] as any).maybeTrapped, true);
				assert.equal(mask[13], 1);
				assert.equal(probe(save(d.slot.game.battle), 0, 'switch 2'), outcome);
			}
			return 0;
		}, s => check.run(env, s.ints, 0));
		const r = check.report();
		assert.equal(r.kinds.maybeTrapped, 1);
		assert.equal(r.unavailable, +(outcome === 'unavailable'));
		assert.deepEqual(r.failures, { maskedOut: 0, invalid: 0, ignored: 0 });
	});
}

test('the forced switch while the player\'s own switch is queued is counted and passes', () => {
	// T02's case, as in mask.test.ts: Landorus-T comes in first, and its Intimidate sets off Great Tusk's Eject
	// Pack while p2's switch to Diancie is still queued.
	const env = scripted(
		'Dragapult\nAbility: Infiltrator\n- Shadow Ball\n\nLandorus-Therian\nAbility: Intimidate\n- Earthquake',
		'Great Tusk @ Eject Pack\nAbility: Protosynthesis\n- Earthquake\n\nDiancie\nAbility: Clear Body\n- Diamond Storm\n\n' +
			'Garchomp\nAbility: Rough Skin\n- Earthquake', 'eject');
	step(env, () => 12);
	step(env, () => 13);
	const check = new MaskCheck();
	step(env, () => 14, s => check.run(env, s.ints, 0));
	const r = check.report();
	assert.equal(r.requests, 1);
	assert.equal(r.kinds.queued, 1);
	assert.deepEqual(r.failures, { maskedOut: 0, invalid: 0, ignored: 0 });
});
