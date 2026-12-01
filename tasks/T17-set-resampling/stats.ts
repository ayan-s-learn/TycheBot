// Resamples N of pool v1's training teams (default 100,000) and reports:
// - teams whose structure changed (must be 0), and the share of mons marked and of mons whose set changed;
// - per species, the total variation between the library's weights and the draws D4's conditional should give
//   (the skew from keeping structure, exact), and between the draws and that conditional (sampling error, with
//   the same distance for a multinomial sample of the same size beside it). The conditional is enumerated by brute
//   force over each (team, marked mons) pair, independently of resample.ts's forward pass.
// Usage, from the root: node tasks/T17-set-resampling/stats.ts [N]
import { loadPool, seedOf } from '../../worker/sim/battles.ts';
import { PRNG, Teams, toID } from '../../worker/sim/showdown.ts';
import { type LibraryEntry, loadSets, resample, structure, type Tags, tagsOf } from '../../worker/pool/resample.ts';

const N = Number(process.argv[2] ?? 100_000);
const library = loadSets('data/priors/v0/species_sets.json');
const pool = loadPool('data/pool/v1/teams.jsonl');

// A set as resampling distinguishes it: moves in any order.
const norm = (packed: string) => {
	const s = Teams.unpack(packed)![0];
	return Teams.pack([{ ...s, moves: s.moves.map(toID).sort() }]);
};
const tagKey = (t: Tags) => `${+t.mega}${+t.z}${+t.rocks}${+t.removal}`;
const index = new Map<string, Map<string, number>>(); // species → normalized set → its index
for (const [sp, entries] of Object.entries(library)) index.set(sp, new Map(entries.map((e, i) => [norm(e.set), i])));

// Exact marginals of each marked mon's tag class under the conditional, by enumeration.
const exactCache = new Map<string, Map<string, number>[]>();
function exact(t: number, replaced: boolean[]) {
	const key = `${t}/${replaced.map(Number).join('')}`;
	const hit = exactCache.get(key);
	if (hit) return hit;
	const mons = Teams.unpack(pool[t])!, tags = mons.map(tagsOf), want = structure(tags);
	const marked = mons.flatMap((m, i) => replaced[i] ? [i] : []);
	const classes = marked.map(i => {
		const by = new Map<string, { tags: Tags, w: number }>();
		for (const e of library[mons[i].species]) {
			const c = by.get(tagKey(e.tags)) ?? by.set(tagKey(e.tags), { tags: e.tags, w: 0 }).get(tagKey(e.tags))!;
			c.w += e.weight;
		}
		return [...by.values()];
	});
	const marginals = marked.map(() => new Map<string, number>());
	let total = 0;
	const walk = (k: number, chosen: Tags[], w: number) => {
		if (k === marked.length) {
			const all = tags.slice();
			marked.forEach((i, j) => all[i] = chosen[j]);
			if (structure(all) !== want) return;
			total += w;
			chosen.forEach((c, j) => marginals[j].set(tagKey(c), (marginals[j].get(tagKey(c)) ?? 0) + w));
			return;
		}
		for (const c of classes[k]) walk(k + 1, [...chosen, c.tags], w * c.w);
	};
	walk(0, [], 1);
	for (const m of marginals) for (const [c, w] of m) m.set(c, w / total);
	exactCache.set(key, marginals);
	return marginals;
}

let changedStructure = 0, marked = 0, changed = 0;
const observed = new Map<string, Float64Array>(), expected = new Map<string, Float64Array>();
const counts = (m: Map<string, Float64Array>, sp: string) => m.get(sp) ?? m.set(sp, new Float64Array(library[sp].length)).get(sp)!;
const classWeight = (entries: LibraryEntry[], key: string) => entries.filter(e => tagKey(e.tags) === key).reduce((s, e) => s + e.weight, 0);
const t0 = performance.now();
for (let n = 0; n < N; n++) {
	const t = n % pool.length;
	const { team, replaced } = resample(pool[t], library, seedOf('T17 stats', n));
	const before = Teams.unpack(pool[t])!, after = Teams.unpack(team)!;
	if (structure(after.map(tagsOf)) !== structure(before.map(tagsOf))) changedStructure++;
	const given = pool[t].split(']'), got = team.split(']');
	const marginals = exact(t, replaced);
	let j = 0;
	for (let i = 0; i < 6; i++) {
		if (!replaced[i]) continue;
		marked++;
		const sp = before[i].species, entries = library[sp];
		if (norm(got[i]) !== norm(given[i])) changed++;
		counts(observed, sp)[index.get(sp)!.get(norm(got[i]))!]++;
		const e = counts(expected, sp);
		for (const [c, p] of marginals[j]) {
			const w = classWeight(entries, c);
			entries.forEach((x, k) => { if (tagKey(x.tags) === c) e[k] += p * x.weight / w; });
		}
		j++;
	}
}
const ms = performance.now() - t0;

const tv = (a: ArrayLike<number>, b: ArrayLike<number>) => {
	const sa = Array.from(a).reduce((s, x) => s + x, 0), sb = Array.from(b).reduce((s, x) => s + x, 0);
	return Array.from(a).reduce((s, x, i) => s + Math.abs(x / sa - b[i] / sb), 0) / 2;
};
const prng = new PRNG(seedOf('T17 noise'));
function multinomialTV(p: Float64Array, n: number) {
	const draws = new Float64Array(p.length), total = p.reduce((s, x) => s + x, 0);
	for (let k = 0; k < n; k++) {
		let r = prng.random() * total, i = 0;
		while ((r -= p[i]) >= 0 && i < p.length - 1) i++;
		draws[i]++;
	}
	return tv(draws, p);
}

console.log(`${N} teams resampled in ${(ms / 1000).toFixed(1)} s (with the checks); structure changed on ${changedStructure}`);
console.log(`marked ${(marked / (6 * N)).toFixed(4)} of mons; set changed on ${(changed / (6 * N)).toFixed(4)} of mons (${(changed / marked).toFixed(4)} of marked)`);
const rows = [...observed.keys()].map(sp => {
	const w = Float64Array.from(library[sp], e => e.weight);
	const o = observed.get(sp)!, e = expected.get(sp)!, n = o.reduce((s, x) => s + x, 0);
	return { sp, n, sets: w.length, skew: tv(e, w), err: tv(o, e), noise: multinomialTV(e, n) };
}).sort((a, b) => b.skew - a.skew);
const share = (f: (r: typeof rows[0]) => boolean) => rows.filter(f).length;
console.log(`${rows.length} species drawn. Skew (TV, library weights vs conditional): median ${rows[rows.length >> 1].skew.toFixed(4)}, ` +
	`>0.01: ${share(r => r.skew > 0.01)}, >0.05: ${share(r => r.skew > 0.05)}, >0.10: ${share(r => r.skew > 0.10)}`);
const errSum = rows.reduce((s, r) => s + r.err, 0), noiseSum = rows.reduce((s, r) => s + r.noise, 0);
console.log(`Sampling error (TV, draws vs conditional), summed over species: ${errSum.toFixed(3)}; a multinomial sample of the same sizes: ${noiseSum.toFixed(3)}`);
console.log('species                    draws  sets   skew    err  noise');
for (const r of rows) {
	console.log(`${r.sp.padEnd(25)} ${String(r.n).padStart(6)} ${String(r.sets).padStart(5)} ${r.skew.toFixed(4)} ${r.err.toFixed(4)} ${r.noise.toFixed(4)}`);
}
if (changedStructure) process.exitCode = 1;
