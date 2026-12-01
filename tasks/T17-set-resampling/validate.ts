// Validates N resampled pool v1 training teams (default 10,000; the first N of stats.ts's seeds) as
// scripts/validate-pool.ts checks a pool team, at the pin. Exits 1 naming each failing team.
// Usage, from the root: node tasks/T17-set-resampling/validate.ts [N]
import { problems } from '../../scripts/pool/showdown.ts';
import { loadPool, seedOf } from '../../worker/sim/battles.ts';
import { loadSets, resample } from '../../worker/pool/resample.ts';

const N = Number(process.argv[2] ?? 10_000);
const library = loadSets('data/priors/v0/species_sets.json');
const pool = loadPool('data/pool/v1/teams.jsonl');
let failed = 0;
for (let n = 0; n < N; n++) {
	const { team } = resample(pool[n % pool.length], library, seedOf('T17 stats', n));
	const found = problems(team, 6);
	if (!found) continue;
	if (++failed <= 10) console.log(`seed ${n}: ${found.join('; ')}\n  ${team}`);
}
console.log(`${N} resampled teams validated for gen9nationaldex; ${failed} failed`);
if (failed) process.exitCode = 1;
