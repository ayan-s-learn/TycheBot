// What keeping structure costs, exactly: over pool v1's training teams and all 64 marked subsets of each (each
// equally likely), with structure kept in full (as resample.ts does), on Mega and Z-Crystal counts only, or on the
// Stealth Rock and hazard-removal flags only. Per variant: how many species' draws move from the library's weights
// by more than 0.05 and 0.10 total variation, the draw-weighted mean, and each species of several library sets whose
// marked draws are left a single possible set (its own) in some share of draws.
// Usage, from the root: node tasks/T17-set-resampling/constraints.ts
import { loadSets, structure, type Tags, tagsOf } from '../../worker/pool/resample.ts';
import { loadPool } from '../../worker/sim/battles.ts';
import { Teams } from '../../worker/sim/showdown.ts';

const library = loadSets('data/priors/v0/species_sets.json');
const pool = loadPool('data/pool/v1/teams.jsonl');
const count = (t: Tags[], key: keyof Tags) => t.filter(x => x[key]).length;
const variants: Record<string, (t: Tags[]) => string | number> = {
	full: structure,
	'Mega and Z only': t => `${count(t, 'mega')},${count(t, 'z')}`,
	'hazards only': t => `${count(t, 'rocks') > 0},${count(t, 'removal') > 0}`,
};

interface Class { tags: Tags, w: number, sets: number[] }
for (const [name, keep] of Object.entries(variants)) {
	const expected = new Map<string, Float64Array>(), pinned = new Map<string, number>(), draws = new Map<string, number>();
	for (const team of pool) {
		const mons = Teams.unpack(team)!, tags = mons.map(tagsOf), want = keep(tags);
		for (let mask = 1; mask < 64; mask++) {
			const marked = [0, 1, 2, 3, 4, 5].filter(i => mask >> i & 1);
			const classes = marked.map(i => {
				const by = new Map<string, Class>();
				library[mons[i].species].forEach((e, k) => {
					const key = JSON.stringify(e.tags);
					const c = by.get(key) ?? by.set(key, { tags: e.tags, w: 0, sets: [] }).get(key)!;
					c.w += e.weight;
					c.sets.push(k);
				});
				return [...by.values()];
			});
			const marginals = marked.map(() => new Map<Class, number>());
			let total = 0;
			const walk = (k: number, chosen: Class[], w: number) => {
				if (k === marked.length) {
					const all = tags.slice();
					marked.forEach((i, j) => all[i] = chosen[j].tags);
					if (keep(all) !== want) return;
					total += w;
					chosen.forEach((c, j) => marginals[j].set(c, (marginals[j].get(c) ?? 0) + w));
					return;
				}
				for (const c of classes[k]) walk(k + 1, [...chosen, c], w * c.w);
			};
			walk(0, [], 1);
			marked.forEach((i, j) => {
				const sp = mons[i].species;
				const e = expected.get(sp) ?? expected.set(sp, new Float64Array(library[sp].length)).get(sp)!;
				for (const [c, w] of marginals[j]) for (const k of c.sets) e[k] += (w / total) * library[sp][k].weight / c.w;
				draws.set(sp, (draws.get(sp) ?? 0) + 1);
				const open = [...marginals[j].keys()].reduce((n, c) => n + c.sets.filter(k => library[sp][k].weight > 0).length, 0);
				if (open === 1 && library[sp].filter(x => x.weight > 0).length > 1) pinned.set(sp, (pinned.get(sp) ?? 0) + 1);
			});
		}
	}
	const tv = (a: Float64Array, b: number[]) => {
		const sa = a.reduce((s, x) => s + x, 0), sb = b.reduce((s, x) => s + x, 0);
		return a.reduce((s, x, i) => s + Math.abs(x / sa - b[i] / sb), 0) / 2;
	};
	const rows = [...expected].map(([sp, e]) => ({ sp, skew: tv(e, library[sp].map(x => x.weight)), n: e.reduce((s, x) => s + x, 0) }));
	const mean = rows.reduce((s, r) => s + r.skew * r.n, 0) / rows.reduce((s, r) => s + r.n, 0);
	const totalDraws = [...draws.values()].reduce((s, x) => s + x, 0), totalPinned = [...pinned.values()].reduce((s, x) => s + x, 0);
	console.log(`${name}: skew > 0.05 on ${rows.filter(r => r.skew > 0.05).length} of ${rows.length} species, > 0.10 on ` +
		`${rows.filter(r => r.skew > 0.10).length}; draw-weighted mean ${mean.toFixed(3)}. ` +
		`Draws left one set of several: ${(totalPinned / totalDraws).toFixed(4)} of all`);
	const top = [...pinned].map(([sp, n]) => [sp, n / draws.get(sp)!] as const).sort((a, b) => b[1] - a[1]);
	for (const [sp, share] of top) console.log(`  ${sp.padEnd(22)} ${share.toFixed(3)} of its draws`);
}
