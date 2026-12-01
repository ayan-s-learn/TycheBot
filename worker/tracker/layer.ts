// The tracking core of the observation builder (D7): @pkmn/client 0.7.4 with the fixes T08 and its edge-case
// passes found, as subclasses through the client's own constructor hooks. No file of the package is changed.
import { Battle, Pokemon, type PPState, Side } from '@pkmn/client';
import type { Generations, ID } from '@pkmn/data';

type SideID = 'p1' | 'p2';
type MoveSlot = Pokemon['moveSlots'][number];

/**
 * Message types the client has no handler for and that change no state it tracks: hit results, hints and text,
 * timestamps, and room lines. Any type not handled, not in this list and not taken by the layer throws.
 */
export const IGNORED: ReadonlySet<string> = new Set([
	'-crit', '-supereffective', '-resisted', '-miss', '-hitcount', '-notarget', '-ohko', '-zbroken', '-fieldactivate',
	'-message', '-nothing', '-center', '-combine', '-waiting', 'win', 'tie', '', 't:', ':', 'init', 'title', 'j', 'J',
	'join', 'l', 'L', 'leave', 'n', 'N', 'name', 'c', 'c:', 'chat', 'raw', 'html', 'uhtml', 'uhtmlchange', 'badge',
	'seed', 'debug', 'warning', 'sentchoice', 'bigerror', 'error',
]);
/** Types the client ignores and the layer reads. */
const TAKEN = new Set(['-zpower', '-prepare', '-anim', '-hint']);

const baseMove = (id: string) => id.replace(/^(hiddenpower)[a-z]*\d*$|^(return|frustration)\d+$/, (_m, a, b) => a ?? b);
const sideOf = (ident: string) => ident.slice(0, 2) as SideID;
const FUTURE_FAILED = /^(Future Sight|Doom Desire) did not hit because the target is (fainted|the user)/;

class TrackedPokemon extends Pokemon {
	/** The sim's `getTypes()`: the client keeps a type added by Forest's Curse or Trick-or-Treat apart. */
	override get types() {
		const types = super.types, added = this.addedType;
		return (added && !types.includes(added) ? [...types, added] : types) as typeof types;
	}
}
// The client compares the foe's ability id with 'Pressure', so Pressure's extra PP is never counted. The method is
// private in the client's types, hence defined rather than overridden.
Object.defineProperty(TrackedPokemon.prototype, 'getPressurePP', {
	value(pp: PPState, foes: Pokemon[]): PPState {
		for (const foe of foes) {
			if (foe.effectiveAbility() === 'pressure') pp = typeof pp === 'number' ? pp + 1 : [pp[0] + 1, pp[1] + 1];
		}
		return pp;
	},
});

interface Snap { moves: string[], item: string, ability: string }

export class Tracker extends Battle {
	/** Each side has Mega Evolved, or used a Z-Move (`-mega`, `-zpower`). */
	readonly megaUsed = { p1: false, p2: false };
	readonly zUsed = { p1: false, p2: false };
	private readonly player: SideID | null;
	/** What each mon held when it came in, to tell what was put on a disguise while an Illusion held. */
	private readonly entered = new Map<Pokemon, Snap>();

	constructor(gens: Generations, player: ID | null = null) {
		super(gens, player, undefined, undefined,
			(b, n, s) => new Side(b, n, s, (side, d, p) => new TrackedPokemon(side, d, p)));
		this.player = player as SideID | null;
	}

	override update(request: Parameters<Battle['update']>[0]) {
		// A request that lists a move without PP (a locked move, recharge, Struggle) empties the active's slots.
		const kept = new Map<Pokemon, MoveSlot[]>();
		if (request.requestType === 'move' && request.side) {
			const side = this.getSide(request.side.id);
			for (const [slot, a] of request.active.entries()) {
				const p = side.active[slot];
				if (!a || !p || a.moves.every(m => 'pp' in m)) continue;
				const mp = p.volatiles.transform?.pokemon ?? p;
				kept.set(mp, mp.moveSlots);
			}
		}
		super.update(request);
		for (const [p, slots] of kept) p.moveSlots = slots;
		for (const s of this.sides) for (const p of s.team) this.normalizeSlots(p);
	}

	/**
	 * Request slots have no `name` or `virtual`, and request ids carry Hidden Power's type and Return's power, so
	 * `rememberMove` adds a second slot for the same move. Slots are keyed by move and merged, keeping the first.
	 */
	private normalizeSlots(p: Pokemon) {
		const seen = new Set<string>();
		const slots: MoveSlot[] = [];
		for (const m of p.moveSlots) {
			m.id = baseMove(m.id) as ID;
			m.name = this.gen.moves.get(m.id)?.name ?? m.name;
			m.virtual ??= false;
			// Pressure on a move's last PP: the sim stops at 0.
			if ('maxpp' in m && typeof m.ppUsed === 'number' && m.ppUsed > m.maxpp) m.ppUsed = m.maxpp;
			const key = `${m.id}|${m.virtual}`;
			if (seen.has(key)) continue;
			seen.add(key);
			slots.push(m);
		}
		if (slots.length !== p.moveSlots.length) p.moveSlots = slots;
	}

	override add(a: any, b?: any) {
		if (typeof a !== 'string' || a.charCodeAt(0) !== 124) return super.add(a, b);
		const line: string = a;
		const parts = line.split('|');
		const type = parts[1];
		if (!(`|${type}|` in (this as any).handler) && !TAKEN.has(type) && !IGNORED.has(type)) {
			throw new Error(`message type outside the tracker's allowlist: ${type} (${line})`);
		}

		let after: (() => void) | null = null;
		switch (type) {
		case '-mega': this.megaUsed[sideOf(parts[2])] = true; break;
		case '-zpower': this.zUsed[sideOf(parts[2])] = true; break;
		case '-prepare': {
			// A charge turn. Chilly Reception also announces itself with -prepare.
			const p = this.getPokemon(parts[2] as any), move = this.gen.moves.get(parts[3]);
			if (p && move?.flags.charge) {
				p.addVolatile('twoturnmove' as ID, { duration: 'move' });
				p.addVolatile(move.id, { duration: 'move' });
			}
			break;
		}
		case '-anim': {
			// The charge was skipped (sun, Power Herb) and the move runs this turn.
			const p = this.getPokemon(parts[2] as any), move = this.gen.moves.get(parts[3]);
			if (p && move && p.volatiles.twoturnmove && p.volatiles[move.id]) {
				p.removeVolatile('twoturnmove' as ID);
				p.removeVolatile(move.id);
			}
			break;
		}
		case '-hint': {
			// A future attack whose target fainted fails with only a hint. The client keeps it on the user's side
			// (where -start puts it) until a -end that never comes. The due one has 1 turn left; if both sides' are due,
			// the failed one's target has fainted, and its faint line came first.
			const m = FUTURE_FAILED.exec(parts[2] ?? '');
			const id = m && (m[1] === 'Future Sight' ? 'futuresight' : 'doomdesire');
			const due = id ? this.sides.filter(s => (s.sideConditions[id]?.minDuration ?? 9) <= 1) : [];
			const side = due.find(s => !s.foe.active[0]) ?? due[0];
			if (side) side.removeSideCondition(id as ID);
			break;
		}
		case 'move': {
			// A status Z-Move shows as `Z-<move>`.
			const name = parts[3]?.startsWith('Z-') ? parts[3].slice(2) : parts[3];
			const p = this.getPokemon(parts[2] as any), move = this.gen.moves.get(name);
			if (!p || !move) break;
			// A damaging Z-Move is recorded under its own name; its base move isn't shown.
			if (move.isZ) after = () => { p.moveSlots = p.moveSlots.filter(s => !this.gen.moves.get(s.id)?.isZ); };
			else if (move.id === 'wish') after = () => this.addPending(p.side, 'wish', 'Wish', 2);
			break;
		}
		case 'faint': {
			// Healing Wish and Lunar Dance wait in the slot for the next mon that can use them (gen 8 on).
			const p = this.getPokemon(parts[2] as any);
			const id = p?.moveThisTurn;
			if (p && (id === 'healingwish' || id === 'lunardance')) {
				this.addPending(p.side, id, id === 'healingwish' ? 'Healing Wish' : 'Lunar Dance', 0);
			}
			break;
		}
		case '-heal': {
			const p = this.getPokemon(parts[2] as any);
			if (!p) break;
			const from = parts.find(x => x.startsWith('[from]'));
			if (!from) {
				// The client runs its Healing Wish branch on any -heal without [from] (Recover, Roost, Leech
				// Seed's silent heal), zeroing the sleep and toxic counters.
				const [sleep, toxic, wisher, last] = [p.statusState.sleepTurns, p.statusState.toxicTurns, p.side.wisher, this.lastMove];
				after = () => {
					[p.statusState.sleepTurns, p.statusState.toxicTurns, p.side.wisher, this.lastMove] = [sleep, toxic, wisher, last];
				};
			} else {
				const id = { '[from] move: Wish': 'wish', '[from] move: Healing Wish': 'healingwish', '[from] move: Lunar Dance': 'lunardance' }[from];
				if (id) after = () => p.side.removeSideCondition(id as ID);
			}
			break;
		}
		case '-damage': {
			// Hitting itself in confusion aborts a charged move, with no `cant` line to end the charge volatiles.
			const p = parts[4] === '[from] confusion' && this.getPokemon(parts[2] as any);
			if (p && p.volatiles.twoturnmove) {
				after = () => {
					for (const id in p.volatiles) {
						if (id === 'twoturnmove' || this.gen.moves.get(id)?.flags.charge) p.removeVolatile(id as ID);
					}
				};
			}
			break;
		}
		case '-status': {
			// The client drops Yawn on any status; the sim keeps it until it ends (and then fails to put the mon to sleep).
			// Rest replaces toxic, and the toxic counter goes with it (the client relied on Rest's heal to clear it).
			const p = this.getPokemon(parts[2] as any), yawn = p?.volatiles.yawn;
			if (p) after = () => {
				if (yawn) p.volatiles.yawn = yawn;
				if (parts[3] !== 'tox') p.statusState.toxicTurns = 0;
			};
			break;
		}
		case '-endability': {
			// Gastro Acid (and Core Enforcer, through it) is the only -endability at the pin.
			const p = this.getPokemon(parts[2] as any);
			if (p) after = () => p.addVolatile('gastroacid' as ID);
			break;
		}
		case 'upkeep':
			after = () => {
				for (const s of this.sides) {
					for (const p of s.active) if (p && p.statusState.toxicTurns > 15) p.statusState.toxicTurns = 15;
					if (s.sideConditions.wish?.minDuration === 0) s.removeSideCondition('wish' as ID);
				}
			};
			break;
		case 'switch': case 'drag':
			after = this.regenerator(parts[2]);
			break;
		}

		// Illusion: at |replace|, what the client put on the disguise's entry since it came in belongs to the
		// Zoroark (moves, item, ability). Partial; T20 completes and tests it.
		let disguise: Pokemon | null = null, disguiseNow: Snap | null = null;
		if (type === 'replace') {
			disguise = this[sideOf(parts[2])].active[this.parsePokemonId(parts[2] as any).slot] ?? null;
			if (disguise) disguiseNow = { moves: disguise.moveSlots.map(m => m.id), item: disguise.item, ability: disguise.ability };
		}

		super.add(line);
		after?.();

		if (type === 'switch' || type === 'drag') {
			const p = this.getPokemon(parts[2] as any);
			if (p) this.entered.set(p, { moves: p.moveSlots.map(m => m.id), item: p.item, ability: p.ability });
		}
		if (disguise && disguiseNow) {
			const zoroark = this[sideOf(parts[2])].active[this.parsePokemonId(parts[2] as any).slot];
			const was = this.entered.get(disguise);
			if (zoroark && zoroark !== disguise && was) {
				for (const m of disguise.moveSlots) {
					if (!was.moves.includes(m.id) && !zoroark.moveSlots.some(z => z.id === m.id)) zoroark.moveSlots.push(m);
				}
				disguise.moveSlots = disguise.moveSlots.filter(m => was.moves.includes(m.id));
				if (disguiseNow.item !== was.item) [zoroark.item, disguise.item] = [disguiseNow.item as ID, was.item as ID];
				if (disguiseNow.ability && disguiseNow.ability !== was.ability) {
					[zoroark.ability, disguise.ability] = [disguiseNow.ability as ID, was.ability as ID];
				}
			}
		}
	}

	/** A pending slot effect, kept with the side conditions, as the client keeps Future Sight. */
	private addPending(side: Side, id: string, name: string, turns: number) {
		if (id in side.sideConditions) return;
		side.addSideCondition({ id: id as ID, name }, false);
		side.sideConditions[id].minDuration = turns;
	}

	/**
	 * Regenerator's heal on switching out is never shown. It is estimated for an opposing mon whose ability is
	 * Regenerator: revealed, or the only one its species can have, and not suppressed. Own mons' HP comes from the
	 * request.
	 */
	private regenerator(ident: string): (() => void) | null {
		const side = this[sideOf(ident)];
		if (sideOf(ident) === this.player) return null;
		const p = side.active[this.parsePokemonId(ident as any).slot];
		if (!p || p.fainted || p.hp <= 0 || p.volatiles.gastroacid || this.ngasActive()) return null;
		const known = p.ability || p.baseAbility;
		const abilities = Object.values(this.gen.species.get(p.speciesForme)?.abilities ?? {});
		if (known ? known !== 'regenerator' : !abilities.length || abilities.some(x => x !== 'Regenerator')) return null;
		return () => {
			if (p.side.active.includes(p)) return; // the switch didn't take it out
			p.hp = Math.min(p.maxhp, p.hp + p.maxhp / 3);
		};
	}
}
