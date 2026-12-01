import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drawGame, loadPool, resampleGame, seedOf } from '../sim/battles.ts';
import { Teams } from '../sim/showdown.ts';
import { Env } from '../skeleton/env.ts';
import { loadSets, resample, structure, tagsOf } from './resample.ts';

const root = (path: string) => new URL(`../../${path}`, import.meta.url).pathname;
const LIBRARY = loadSets(root('data/priors/v0/species_sets.json'));
const POOL = loadPool(root('data/pool/v1/teams.jsonl'));

test("tagsOf agrees with the library's tags on every set", () => {
	for (const entries of Object.values(LIBRARY)) {
		for (const e of entries) assert.deepEqual(tagsOf(Teams.unpack(e.set)![0]), e.tags, e.set);
	}
});

test('the same seed gives the same team', () => {
	const a = resample(POOL[0], LIBRARY, seedOf('t', 1)), b = resample(POOL[0], LIBRARY, seedOf('t', 1));
	assert.deepEqual(a, b);
	const others = Array.from({ length: 20 }, (_, n) => resample(POOL[0], LIBRARY, seedOf('t', 2, n)).team);
	assert.ok(others.some(t => t !== a.team));
});

test('resampled teams keep their structure, marked mons draw library sets, and half are marked', () => {
	let marked = 0, mons = 0;
	for (let n = 0; n < 4000; n++) {
		const team = POOL[n % POOL.length];
		const { team: out, replaced } = resample(team, LIBRARY, seedOf('t', 3, n));
		const before = Teams.unpack(team)!, after = Teams.unpack(out)!;
		assert.equal(structure(after.map(tagsOf)), structure(before.map(tagsOf)));
		const given = team.split(']'), got = out.split(']');
		for (let i = 0; i < 6; i++) {
			assert.equal(after[i].species, before[i].species);
			if (replaced[i]) assert.ok(LIBRARY[before[i].species].some(e => e.set === got[i]));
			else assert.equal(got[i], given[i]);
		}
		marked += replaced.filter(Boolean).length;
		mons += 6;
	}
	assert.ok(Math.abs(marked / mons - 0.5) < 0.02, `${marked / mons}`);
});

test("the env resamples pool games only when asked, and plays a schedule's games as given", () => {
	const cfg = { worker: 3, battles: 4, seed: 'resample', pool: POOL, turnCap: 300 };
	const sets = (env: Env) => env.slots.map(s => s.game.sets.map(side => side.map(m => `${m.species}|${m.item}|${m.moves}`)));
	const expect = (game: (id: number) => [string, string]) =>
		[0, 1, 2, 3].map(id => game(id).map(t => Teams.unpack(t)!.map(m => `${m.species}|${m.item}|${m.moves}`)));
	const drawn = (id: number) => drawGame(POOL, 'resample', 3, id);
	const resampled = (id: number) => resampleGame(drawn(id), LIBRARY, 'resample', 3, id);
	assert.deepEqual(sets(new Env(cfg)), expect(id => drawn(id).teams));
	assert.deepEqual(sets(new Env({ ...cfg, resample: LIBRARY })), expect(id => resampled(id).teams));
	assert.notDeepEqual(expect(id => resampled(id).teams), expect(id => drawn(id).teams));
	assert.deepEqual(sets(new Env({ ...cfg, resample: LIBRARY, games: drawn })), expect(id => drawn(id).teams));
});
