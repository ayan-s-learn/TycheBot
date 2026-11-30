// The battle tracker, constructed in one place for both record versions: T10's layer over @pkmn/client 0.7.4
// (worker/tracker/layer.ts).
import { Generations } from '@pkmn/data';
import { Dex as PkmnDex } from '@pkmn/dex';
import { Tracker as Client } from '../tracker/layer.ts';

export type { Client };
export type ClientPokemon = Client['p1']['team'][number];

// @pkmn/data's default filter drops Past content, and the client then throws on Past Megas (T08).
const NATDEX = new Set([undefined, null, 'Past', 'Unobtainable']);
export const gens = new Generations(PkmnDex, d => !!d.exists && NATDEX.has((d as any).isNonstandard));

/** A tracker for one player, fed only that player's stream and requests; `null` for the spectator's stream. */
export const newClient = (side: 'p1' | 'p2' | null) => new Client(gens, side as ID | null);
