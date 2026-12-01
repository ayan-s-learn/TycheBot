// T10's parse check: the tracker layer on T04's replays (spectator view) and on random-player games between all
// 50 v1 teams (each player's view). Counts throws and lines by message type; exits 1 on any throw. On the games it
// also counts, at each decision, mismatches against the sim on the fields the layer's fixes touch, for the raw
// client and the layer, so a mismatch the layer adds shows up.
// Usage, from the root: node tasks/T10-tracker-layer/check.ts <games> [seed]
import { createReadStream, readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { Battle as Raw } from '@pkmn/client';
import { createGunzip } from 'node:zlib';
import { Game, SIDES, seedOf } from '../../worker/sim/battles.ts';
import { PRNG } from '../../worker/sim/showdown.ts';
import { choiceOf, N_ACTIONS, type Request, writeMask } from '../../worker/skeleton/mask.ts';
import { randomLegal } from '../../worker/skeleton/drive.ts';
import { gens, newClient } from '../../worker/obs/tracker.ts';
import { IGNORED, type Tracker } from '../../worker/tracker/layer.ts';

const root = new URL('../../', import.meta.url).pathname;
const [games = '1000', seed = 't10-check'] = process.argv.slice(2);
const baseMove = (id: string) => id.replace(/^(hiddenpower)[a-z]*\d*$|^(return|frustration)\d+$/, (_m, a, b) => a ?? b);

type SimSide = Game['battle']['sides'][number];
type Mismatches = { [field: string]: number };
/** Adds the decision's mismatches between tracker `t` (player `v`'s view) and the sim to `m`. */
function diff(t: Raw | Tracker, sides: SimSide[], v: 0 | 1, m: Mismatches) {
	const bad = (field: string) => { m[field] = (m[field] ?? 0) + 1; };
	for (const s of [v, 1 - v]) {
		const sim = sides[s], tracked = t[s ? 'p2' : 'p1'];
		const own = s === v;
		for (const p of sim.pokemon) {
			const q = tracked.team.find(x => x.name === p.name);
			if (!q || p.transformed || p.fainted || (!own && !p.isActive)) continue;
			if (own) {
				const slots = q.moveSlots.filter(x => !x.virtual).map(x => baseMove(x.id));
				if (slots.length !== p.moveSlots.length || p.moveSlots.some(x => !slots.includes(x.id))) bad('own.moves');
				for (const x of p.moveSlots) {
					const y = q.moveSlots.find(z => !z.virtual && baseMove(z.id) === x.id);
					if (y && y.ppUsed !== x.maxpp - x.pp) bad('own.pp');
				}
			} else if (q.moveSlots.some(x => !x.virtual && !p.moveSlots.some(y => y.id === baseMove(x.id)))) {
				bad('opp.moves');
			}
			if (!p.isActive) continue;
			const side = own ? 'own' : 'opp';
			const st = p.statusState as any;
			const turns = p.status === 'slp' ? st.startTime - st.time : p.status === 'tox' ? st.stage ?? 0 : null;
			const got = p.status === 'slp' ? q.statusState.sleepTurns : q.statusState.toxicTurns;
			if (turns !== null && turns !== got) bad(`${side}.statusTurns`);
			if ([...p.getTypes()].sort().join() !== [...q.types].sort().join()) bad(`${side}.types`);
			for (const id of ['yawn', 'gastroacid', 'twoturnmove']) if (!!p.volatiles[id] !== !!q.volatiles[id]) bad(`${side}.${id}`);
		}
	}
}

class Counts {
	lines = new Map<string, number>();
	throws = new Map<string, number>();
	gamesWithThrow = 0;
	feed(t: Tracker, line: string) {
		if (line.charCodeAt(0) !== 124) return;
		const type = line.split('|')[1];
		this.lines.set(type, (this.lines.get(type) ?? 0) + 1);
		t.add(line);
	}
	fail(e: unknown) {
		const m = (e as Error).message.split('\n')[0].slice(0, 120);
		this.throws.set(m, (this.throws.get(m) ?? 0) + 1);
		this.gamesWithThrow++;
	}
	summary(n: number) {
		const handler = (newClient('p1') as any).handler;
		const sorted = [...this.lines].sort((a, b) => b[1] - a[1]);
		const by = (f: (t: string) => boolean) => Object.fromEntries(sorted.filter(([t]) => f(t)));
		return {
			games: n, gamesWithThrow: this.gamesWithThrow, throws: Object.fromEntries(this.throws),
			ignored: by(t => IGNORED.has(t)),
			takenByLayer: by(t => !IGNORED.has(t) && !(`|${t}|` in handler)),
			handledByClient: Object.keys(by(t => `|${t}|` in handler)).length,
		};
	}
}

async function replays(paths: string[]) {
	const c = new Counts();
	let n = 0;
	for (const path of paths) {
		for await (const l of createInterface({ input: createReadStream(path).pipe(createGunzip()), crlfDelay: Infinity })) {
			const r = JSON.parse(l);
			n++;
			const t = newClient(null);
			try {
				for (const line of (r.log as string).split('\n')) c.feed(t, line);
			} catch (e) {
				c.fail(e);
			}
		}
	}
	return c.summary(n);
}

function randomGames(n: number) {
	const teams = readFileSync(root + 'data/pool/v1/teams.jsonl', 'utf8').trim().split('\n').map(l => JSON.parse(l).team);
	const c = new Counts();
	const mask = new Int32Array(N_ACTIONS);
	let decisions = 0;
	const mismatches: { raw: Mismatches, layer: Mismatches } = { raw: {}, layer: {} };
	for (let g = 0; g < n; g++) {
		const draw = new PRNG(seedOf(seed, 'teams', g)), act = new PRNG(seedOf(seed, 'actions', g));
		const game = new Game({ seed: seedOf(seed, 'battle', g), teams: [draw.sample(teams), draw.sample(teams)] });
		const trackers = [newClient('p1'), newClient('p2')];
		const raws = [new Raw(gens, 'p1' as ID), new Raw(gens, 'p2' as ID)];
		const drain = (side: 0 | 1) => {
			for (const chunk of game.chunks[side]) {
				if (chunk.startsWith('|error|')) continue;
				const lines = chunk.startsWith('|request|') ? [chunk] : chunk.split('\n');
				for (const line of lines) {
					c.feed(trackers[side], line);
					if (line.charCodeAt(0) === 124) raws[side].add(line);
				}
			}
			game.chunks[side].length = 0;
		};
		try {
			while (!game.ended && game.battle.turn < 1000) {
				let chose = false;
				for (const side of [0, 1] as const) {
					drain(side);
					const json = game.requests[side];
					if (!json) continue;
					game.requests[side] = null;
					const r = JSON.parse(json) as Request;
					if (r.wait) continue;
					if (!r.teamPreview) {
						diff(raws[side], game.battle.sides, side, mismatches.raw);
						diff(trackers[side], game.battle.sides, side, mismatches.layer);
					}
					writeMask(r, null, mask, 0);
					game.choose(side, choiceOf(r, randomLegal(mask, k => act.random(k))));
					decisions++;
					chose = true;
				}
				if (!chose && !game.ended) throw new Error(`stalled at turn ${game.battle.turn}`);
			}
			drain(0);
			drain(1);
		} catch (e) {
			c.fail(e);
		}
		game.destroy();
	}
	return { decisions, mismatches, ...c.summary(n * SIDES.length) };
}

const replayFiles = ['replays.jsonl.gz', 'high-rated.jsonl.gz'].map(f => root + 'data/replays/v0/' + f);
const out = { replays: await replays(replayFiles), randomGames: randomGames(+games) };
console.log(JSON.stringify(out, null, 1));
if (out.replays.gamesWithThrow || out.randomGames.gamesWithThrow) process.exit(1);
