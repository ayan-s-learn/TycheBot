// D4's per-game set resampling (docs/areas/team-pool.md, Resampling): each mon is marked with probability 1/2, then
// the marked mons' sets are drawn by weight from the set library, jointly, conditioned on the team keeping its
// structure. The conditional is sampled exactly: a forward pass sums the weight of reaching each structure state
// mon by mon, then the sets are drawn backward from the team's own state.
import { readFileSync } from 'node:fs';
import { Dex, PRNG, Teams, toID } from '../sim/showdown.ts';

export interface Tags { mega: boolean, z: boolean, rocks: boolean, removal: boolean }
export interface LibraryEntry { set: string, weight: number, tags: Tags }
/** species_sets.json's `species`: species name → its sets (team-pool.md, species_sets.json). */
export type SetLibrary = Record<string, LibraryEntry[]>;

export const loadSets = (path: string): SetLibrary => JSON.parse(readFileSync(path, 'utf8')).species;

const REMOVAL = new Set(['rapidspin', 'defog', 'mortalspin', 'tidyup', 'courtchange']);
/** As the library's `tags` (scripts/pool/showdown.ts, tags). */
export function tagsOf(set: PokemonSet): Tags {
	const moves: string[] = set.moves.map(toID);
	const stone = Dex.items.get(set.item).megaStone as Record<string, string> | undefined;
	return {
		mega: !!stone?.[Dex.species.get(set.species).name],
		z: !!Dex.items.get(set.item).zMove,
		rocks: moves.includes('stealthrock'),
		removal: moves.some(m => REMOVAL.has(m)),
	};
}

// A structure state: the Mega and Z-Crystal counts (0–6), and whether some mon sets Stealth Rock or removes hazards.
const STATES = 7 * 7 * 2 * 2;
const state = (megas: number, zs: number, rocks: number, removal: number) => ((megas * 7 + zs) * 2 + rocks) * 2 + removal;
function plus(s: number, t: Tags) {
	const zs = (s >> 2) % 7, megas = ((s >> 2) - zs) / 7;
	return state(megas + +t.mega, zs + +t.z, (s >> 1 & 1) | +t.rocks, (s & 1) | +t.removal);
}
/** What resampling keeps, as one number. */
export const structure = (tags: Tags[]) => tags.reduce(plus, 0);

function pick<T extends { weight: number }>(items: T[], prng: InstanceType<typeof PRNG>): T {
	let r = prng.random() * items.reduce((s, e) => s + e.weight, 0);
	for (const e of items) if ((r -= e.weight) < 0) return e;
	return items.findLast(e => e.weight > 0)!;
}

interface Class { tags: Tags, weight: number, entries: { set: string, weight: number }[] }
/** A species' sets grouped by tags, weighted as D4 draws them: by weight, or uniformly if all weigh 0. */
function classes(entries: LibraryEntry[]): Class[] {
	const uniform = entries.every(e => e.weight === 0);
	const byTags = new Map<string, Class>();
	for (const e of entries) {
		const weight = uniform ? 1 : e.weight, key = JSON.stringify(e.tags);
		const c = byTags.get(key) ?? byTags.set(key, { tags: e.tags, weight: 0, entries: [] }).get(key)!;
		c.weight += weight;
		c.entries.push({ set: e.set, weight });
	}
	return [...byTags.values()];
}

/** A packed team with its sets resampled, and which mons were marked (a marked mon may draw its own set again). */
export function resample(team: string, library: SetLibrary, seed: PRNGSeed): { team: string, replaced: boolean[] } {
	const prng = new PRNG(seed);
	const out = team.split(']');
	const mons = Teams.unpack(team)!;
	const tags = mons.map(tagsOf);
	const replaced = mons.map(() => prng.randomChance(1, 2));
	const marked = mons.flatMap((m, i) => replaced[i] ? [i] : []);
	const options = marked.map(i => {
		const entries = library[mons[i].species];
		if (!entries) throw new Error(`no library sets for ${mons[i].species}`);
		return classes(entries);
	});
	// reach[k][s]: the weight of the first k marked mons' draws that, with the unmarked mons, give state s.
	const reach = [new Float64Array(STATES)];
	reach[0][structure(tags.filter((t, i) => !replaced[i]))] = 1;
	for (const cs of options) {
		const prev = reach.at(-1)!, next = new Float64Array(STATES);
		for (let s = 0; s < STATES; s++) if (prev[s]) for (const c of cs) next[plus(s, c.tags)] += prev[s] * c.weight;
		reach.push(next);
	}
	let s = structure(tags);
	if (!reach.at(-1)![s]) throw new Error(`no draw keeps the structure: ${team}`);
	for (let k = marked.length - 1; k >= 0; k--) {
		const ways: { s: number, c: Class, weight: number }[] = [];
		for (let p = 0; p < STATES; p++) {
			if (reach[k][p]) for (const c of options[k]) if (plus(p, c.tags) === s) ways.push({ s: p, c, weight: reach[k][p] * c.weight });
		}
		const way = pick(ways, prng);
		out[marked[k]] = pick(way.c.entries, prng).set;
		s = way.s;
	}
	return { team: out.join(']'), replaced };
}
