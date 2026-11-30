// T10's parse check: the tracker layer on T04's replays (spectator view) and on random-player games between all
// 50 v1 teams (each player's view). Counts throws and lines by message type; exits 1 on any throw.
// Usage, from the root: node tasks/T10-tracker-layer/check.ts <games> [seed]
import { createReadStream, readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';
import { Game, SIDES, seedOf } from '../../worker/sim/battles.ts';
import { PRNG } from '../../worker/sim/showdown.ts';
import { choiceOf, N_ACTIONS, type Request, writeMask } from '../../worker/skeleton/mask.ts';
import { randomLegal } from '../../worker/skeleton/drive.ts';
import { newClient } from '../../worker/obs/tracker.ts';
import { IGNORED, type Tracker } from '../../worker/tracker/layer.ts';

const root = new URL('../../', import.meta.url).pathname;
const [games = '1000', seed = 't10-check'] = process.argv.slice(2);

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
	for (let g = 0; g < n; g++) {
		const draw = new PRNG(seedOf(seed, 'teams', g)), act = new PRNG(seedOf(seed, 'actions', g));
		const game = new Game({ seed: seedOf(seed, 'battle', g), teams: [draw.sample(teams), draw.sample(teams)] });
		const trackers = [newClient('p1'), newClient('p2')];
		const drain = (side: 0 | 1) => {
			for (const chunk of game.chunks[side]) {
				if (chunk.startsWith('|error|')) continue;
				if (chunk.startsWith('|request|')) trackers[side].add(chunk);
				else for (const line of chunk.split('\n')) c.feed(trackers[side], line);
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
	return { decisions, ...c.summary(n * SIDES.length) };
}

const replayFiles = ['replays.jsonl.gz', 'high-rated.jsonl.gz'].map(f => root + 'data/replays/v0/' + f);
const out = { replays: await replays(replayFiles), randomGames: randomGames(+games) };
console.log(JSON.stringify(out, null, 1));
if (out.replays.gamesWithThrow || out.randomGames.gamesWithThrow) process.exit(1);
