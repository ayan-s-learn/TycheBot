// Plays N random-player games (default 200) on resampled pool v1 training teams, dealt through Env with
// `resample` on, at record version 2. Exits 1 unless every game ends with no error sent to a player other than
// [Unavailable choice] (retried), as tasks/T12-pool-v1/smoke-battles.ts checks, and no opposing mon without a
// consistent library set (noPrior): every resampled set is a library set.
// Usage, from the root: node tasks/T17-set-resampling/games.ts [N]
import { Library } from '../../worker/obs/prior.ts';
import { loadSets } from '../../worker/pool/resample.ts';
import { loadPool } from '../../worker/sim/battles.ts';
import { PRNG } from '../../worker/sim/showdown.ts';
import { randomLegal, step } from '../../worker/skeleton/drive.ts';
import { Env, type Slot } from '../../worker/skeleton/env.ts';

const N = Number(process.argv[2] ?? 200);
const path = 'data/priors/v0/species_sets.json';
const errors: string[] = [];
const env = new Env({
	worker: 0, battles: 16, seed: 'T17 games', pool: loadPool('data/pool/v1/teams.jsonl'), turnCap: 300,
	record: 2, library: new Library(path), resample: loadSets(path),
	log: msg => errors.push(msg), onEnd: scan,
});
const prng = new PRNG('1,7,1,7');
// Before each step, and at a game's end for the output of its last choices, which no step collects.
function scan(slot: Slot) {
	for (const chunks of slot.game.chunks) {
		for (const chunk of chunks) {
			if (chunk.startsWith('|error|') && !chunk.startsWith('|error|[Unavailable choice]')) errors.push(`game ${slot.id}: ${chunk}`);
		}
	}
}
const t0 = performance.now();
while (env.counts.games < N) {
	env.slots.forEach(scan);
	step(env, (_i, mask) => randomLegal(mask, n => prng.random(n)));
}
const c = env.counts;
console.log(`${c.games} games in ${((performance.now() - t0) / 1000).toFixed(1)} s: ${c.truncated} truncated at turn 300, ` +
	`${c.decisions} decisions, ${c.invalid} [Invalid choice], ${c.unavailable} [Unavailable choice], ${c.noPrior} noPrior, ${errors.length} errors`);
for (const e of errors.slice(0, 10)) console.log(`  ${e}`);
if (errors.length || c.invalid || c.noPrior) process.exitCode = 1;
