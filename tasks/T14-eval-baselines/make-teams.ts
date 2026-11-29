// Writes the mask check's purpose-built pools (tyche/eval/maskcheck.py), for request kinds v1's teams rarely or
// never produce. Both validate for gen9nationaldex (scripts/validate-pool.ts), but aren't meant as OU teams.
// - trap.jsonl: Magnet Pull's species against Steel types, for maybeTrapped. A Magnet Pull holder traps a Steel
//   type without revealing it (maybeTrapped, and the switch is [Unavailable choice]); the same species with another
//   ability shows maybeTrapped too, and the switch goes through.
// - eject.jsonl: Intimidate users holding Eject Pack. When both players switch, the faster side's Intimidate sets
//   off the other's Eject Pack while that side's switch is queued: the forced switch the mask handles from the
//   player's own queued choice (T02). One move each, so random play mostly switches.
// Usage: node tasks/T14-eval-baselines/make-teams.ts
import { writeFileSync } from 'node:fs';
import { Teams } from '../../worker/sim/showdown.ts';

const mon = (species: string, ability: string, moves: string[], item = '') =>
	`${species}${item ? ` @ ${item}` : ''}\nAbility: ${ability}\nEVs: 252 HP / 252 SpA / 4 Spe\n${moves.map(m => `- ${m}`).join('\n')}`;

const trap = {
	'trap-1': [
		mon('Magnezone', 'Magnet Pull', ['Thunderbolt', 'Flash Cannon', 'Volt Switch', 'Protect']),
		mon('Probopass', 'Sturdy', ['Power Gem', 'Flash Cannon', 'Thunder Wave', 'Volt Switch']),
		mon('Magneton', 'Analytic', ['Thunderbolt', 'Flash Cannon', 'Protect', 'Volt Switch']),
		mon('Scizor', 'Technician', ['Bullet Punch', 'U-turn', 'Swords Dance', 'Roost']),
		mon('Heatran', 'Flash Fire', ['Magma Storm', 'Earth Power', 'Flash Cannon', 'Protect']),
		mon('Corviknight', 'Pressure', ['Brave Bird', 'Iron Head', 'Roost', 'U-turn']),
	],
	'trap-2': [
		mon('Magnezone', 'Sturdy', ['Thunderbolt', 'Flash Cannon', 'Volt Switch', 'Protect']),
		mon('Probopass', 'Magnet Pull', ['Power Gem', 'Flash Cannon', 'Thunder Wave', 'Volt Switch']),
		mon('Nosepass', 'Sand Force', ['Power Gem', 'Thunder Wave', 'Volt Switch', 'Protect']),
		mon('Skarmory', 'Sturdy', ['Brave Bird', 'Iron Head', 'Roost', 'Spikes']),
		mon('Metagross', 'Clear Body', ['Meteor Mash', 'Earthquake', 'Bullet Punch', 'Protect']),
		mon('Ferrothorn', 'Iron Barbs', ['Power Whip', 'Gyro Ball', 'Leech Seed', 'Protect']),
	],
};

const eject = {
	'eject-1': [
		mon('Landorus-Therian', 'Intimidate', ['Earthquake'], 'Eject Pack'),
		mon('Gyarados', 'Intimidate', ['Waterfall'], 'Eject Pack'),
		mon('Incineroar', 'Intimidate', ['Flare Blitz'], 'Eject Pack'),
		mon('Salamence', 'Intimidate', ['Dragon Claw'], 'Eject Pack'),
		mon('Arcanine', 'Intimidate', ['Flare Blitz'], 'Eject Pack'),
		mon('Hitmontop', 'Intimidate', ['Close Combat'], 'Eject Pack'),
	],
	'eject-2': [
		mon('Staraptor', 'Intimidate', ['Brave Bird'], 'Eject Pack'),
		mon('Krookodile', 'Intimidate', ['Earthquake'], 'Eject Pack'),
		mon('Scrafty', 'Intimidate', ['Close Combat'], 'Eject Pack'),
		mon('Mawile', 'Intimidate', ['Play Rough'], 'Eject Pack'),
		mon('Tauros', 'Intimidate', ['Body Slam'], 'Eject Pack'),
		mon('Masquerain', 'Intimidate', ['Hurricane'], 'Eject Pack'),
	],
};

for (const [name, teams] of Object.entries({ trap, eject })) {
	const lines = Object.entries(teams).map(([id, mons]) => JSON.stringify({ id, team: Teams.pack(Teams.import(mons.join('\n\n'))) }));
	writeFileSync(new URL(`../../tyche/eval/teams/${name}.jsonl`, import.meta.url), lines.join('\n') + '\n');
}
