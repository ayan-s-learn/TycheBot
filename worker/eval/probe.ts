// The sampled mask check (plan.md, Phase 1 exit: Action masks). At each decision an env is about to send, each
// of the 18 actions is tried with strictChoices on a copy of the battle (sim/state.ts), and compared with the
// mask in the record: a legal action the mask leaves out, or a masked-in action the sim rejects as
// [Invalid choice], is a failure. [Unavailable choice] is expected: it comes with an updated request, as when
// a switch is offered under maybeTrapped and a hidden ability traps the mon.
import type { Env } from '../skeleton/env.ts';
import { choiceOf, kindOf, N_ACTIONS, type Request, SWITCH } from '../skeleton/mask.ts';
import { KIND, OFFSET, RECORD_WORDS } from '../skeleton/record.ts';
import { SIDES, type Side } from '../sim/battles.ts';
import { type Battle, State } from '../sim/showdown.ts';

/** Request kinds counted. `locked`: the move list shrank (a locked move, Recharge or Struggle). `trapped`: trapped
 * with the full move list, since the sim marks every locked move trapped too. `queued`: a forced switch while the
 * player's own switch is queued (Eject Pack, set off by Intimidate). */
export const KINDS = ['preview', 'move', 'switch', 'trapped', 'maybeTrapped', 'mega', 'zmove', 'locked', 'queued'] as const;
const FAILURES = ['maskedOut', 'invalid', 'ignored'] as const;
const EXAMPLES = 20;

/** The battle serialized for `probe`, with strictChoices on: a rejected choice then throws, naming its kind. */
export function save(battle: Battle) {
	const state = State.serializeBattle(battle);
	state.strictChoices = true; // Battle.strictChoices is read-only; deserializeBattle takes it from the state
	return JSON.stringify(state);
}

/**
 * What the sim does with `choice` for `side` on a copy of the battle `save` serialized: `invalid` or
 * `unavailable` if it rejects it, else the action it queues (`team`, `switch`, `move`, `mega` or `zmove`).
 */
export function probe(saved: string, side: Side, choice: string): string {
	const copy = State.deserializeBattle(saved);
	try {
		copy.sides[side].choose(choice);
		// A locked move accepts `mega` and `zmove` and ignores them, so what counts is the action queued.
		const action = copy.sides[side].choice.actions[0] as any;
		// A forced switch is queued as `instaswitch`, and the pick after Revival Blessing as `revivalblessing`.
		if (action.choice === 'instaswitch' || action.choice === 'revivalblessing') return 'switch';
		if (action.choice !== 'move') return action.choice;
		return action.zmove ? 'zmove' : action.mega ? 'mega' : 'move';
	} catch (e) {
		const message = (e as Error).message;
		if (message.startsWith('[Unavailable choice]')) return 'unavailable';
		if (message.startsWith('[Invalid choice]')) return 'invalid';
		throw e;
	} finally {
		copy.destroy();
	}
}

/** The outcome action `a` asks for. */
const intended = (r: Request, a: number) =>
	a >= SWITCH ? (r.teamPreview ? 'team' : 'switch') : ['move', 'mega', 'zmove'][a % 3];

export function kindsOf(r: Request, queued: string | null): (typeof KINDS[number])[] {
	const kinds: (typeof KINDS[number])[] = [];
	const k = kindOf(r);
	if (k === KIND.preview) kinds.push('preview');
	if (k === KIND.switch) kinds.push('switch');
	if (k === KIND.switch && queued !== null) kinds.push('queued');
	if (k !== KIND.move) return kinds;
	kinds.push('move');
	const a = r.active![0] as NonNullable<Request['active']>[number] & { maybeTrapped?: boolean };
	const own = r.side.pokemon.find(p => p.active) as { moves: string[] } | undefined;
	const locked = !!own && a.moves.length < own.moves.length;
	if (a.trapped && !locked) kinds.push('trapped');
	if (a.maybeTrapped) kinds.push('maybeTrapped');
	if (a.canMegaEvo) kinds.push('mega');
	if (a.canZMove?.some(z => z)) kinds.push('zmove');
	if (locked) kinds.push('locked');
	return kinds;
}

export class MaskCheck {
	requests = 0;
	kinds = Object.fromEntries(KINDS.map(k => [k, 0])) as Record<typeof KINDS[number], number>;
	probes = 0;
	maskedIn = 0;
	/** Probes the sim carried out as the action asks. */
	legal = 0;
	unavailable = 0;
	failures = Object.fromEntries(FAILURES.map(f => [f, 0])) as Record<typeof FAILURES[number], number>;
	examples: object[] = [];

	/** Checks every decision `env.collect` listed against the masks `env.encode` wrote from word `at` of `ints`. */
	run(env: Env, ints: Int32Array, at: number) {
		const saved = new Map<Battle, string>();
		for (const [n, d] of env.decisions.entries()) {
			const battle = d.slot.game.battle;
			if (!saved.has(battle)) saved.set(battle, save(battle));
			const queued = d.slot.players[d.side].queued;
			const mask = ints.subarray(at + n * RECORD_WORDS + OFFSET.mask, at + n * RECORD_WORDS + OFFSET.mask + N_ACTIONS);
			this.requests++;
			for (const k of kindsOf(d.request, queued)) this.kinds[k]++;
			for (let a = 0; a < N_ACTIONS; a++) {
				const choice = choiceOf(d.request, a);
				const outcome = probe(saved.get(battle)!, d.side, choice);
				const legal = outcome === intended(d.request, a);
				this.probes++;
				this.legal += +legal;
				let failure: typeof FAILURES[number] | null = null;
				if (mask[a]) {
					this.maskedIn++;
					if (outcome === 'invalid') failure = 'invalid';
					else if (outcome === 'unavailable') this.unavailable++;
					else if (!legal) failure = 'ignored'; // accepted, but the sim does something else
				} else if (legal) {
					failure = 'maskedOut';
				}
				if (!failure) continue;
				this.failures[failure]++;
				if (this.examples.length < EXAMPLES) {
					this.examples.push({
						failure, game: d.slot.id, side: SIDES[d.side], turn: battle.turn, action: a, choice, outcome, queued,
						request: d.request,
					});
				}
			}
		}
	}

	report() {
		const { requests, kinds, probes, maskedIn, legal, unavailable, failures, examples } = this;
		return { requests, kinds, probes, maskedIn, legal, unavailable, failures, examples };
	}
}
