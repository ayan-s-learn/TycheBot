# Removes each fix from worker/tracker/layer.ts in turn, runs layer.test.ts, and prints the tests that fail; restores the file.
# Usage, from the root with Node 24: python3 tasks/T10-tracker-layer/mutate.py
import subprocess, re, sys
p='worker/tracker/layer.ts'
orig=open(p).read()
M = {
 'slots': ("		for (const s of this.sides) for (const p of s.team) this.normalizeSlots(p);\n", ""),
 'locked': ("		for (const [p, slots] of kept) p.moveSlots = slots;\n", ""),
 'zname': ("if (move.isZ) after = () => { p.moveSlots = p.moveSlots.filter(s => !this.gen.moves.get(s.id)?.isZ); };\n			else ", ""),
 'mega': ("case '-mega': this.megaUsed[sideOf(parts[2])] = true; break;", "case '-mega': break;"),
 'zused': ("case '-zpower': this.zUsed[sideOf(parts[2])] = true; break;", "case '-zpower': break;"),
 'heal': ("					[p.statusState.sleepTurns, p.statusState.toxicTurns, p.side.wisher, this.lastMove] = [sleep, toxic, wisher, last];\n", ""),
 'cap': ("if (p && p.statusState.toxicTurns > 15) p.statusState.toxicTurns = 15;", ";"),
 'prepare': ("if (p && move?.flags.charge) {", "if (false) {"),
 'anim': ("if (p && move && p.volatiles.twoturnmove && p.volatiles[move.id]) {", "if (false) {"),
 'hint': ("if (side) side.removeSideCondition(id as ID);", ";"),
 'confusion': ("if (p && p.volatiles.twoturnmove) {", "if (false) {"),
 'zwish': ("const name = parts[3]?.startsWith('Z-') ? parts[3].slice(2) : parts[3];", "const name = parts[3];"),
 'hintside': ("due.find(s => !s.foe.active[0]) ?? due[0]", "due[0]"),
 'healused': ("if (id) after = () => p.side.removeSideCondition(id as ID);", ";"),
 'ppcap': ("if ('maxpp' in m && typeof m.ppUsed === 'number' && m.ppUsed > m.maxpp) m.ppUsed = m.maxpp;", ";"),
 'regenoff': ("p.volatiles.gastroacid || this.ngasActive()", "false"),
 'wish': ("else if (move.id === 'wish') after", "else if (false) after"),
 'wishend': ("if (s.sideConditions.wish?.minDuration === 0) s.removeSideCondition('wish' as ID);", ";"),
 'hwish': ("if (p && (id === 'healingwish' || id === 'lunardance')) {", "if (false) {"),
 'gastro': ("if (p) after = () => p.addVolatile('gastroacid' as ID);", ";"),
 'yawn': ("if (yawn) p.volatiles.yawn = yawn;", ";"),
 'rest': ("if (parts[3] !== 'tox') p.statusState.toxicTurns = 0;", ";"),
 'pressure': ("if (foe.effectiveAbility() === 'pressure') pp", "if (false) pp"),
 'types': ("return (added && !types.includes(added) ? [...types, added] : types) as typeof types;", "return types;"),
 'regen': ("after = this.regenerator(parts[2]);", "after = null;"),
 'allow': ("throw new Error(`message type outside", "if (0) throw new Error(`message type outside"),
}
try:
  for k,(a,b) in M.items():
    assert orig.count(a)==1, k
    open(p,'w').write(orig.replace(a,b))
    out=subprocess.run(['node','--test','worker/tracker/layer.test.ts'],capture_output=True,text=True).stdout
    fails=[l.split('✖ ')[1].rsplit(' (',1)[0] for l in out.split('\n') if l.startswith('✖ ') and 'failing tests' not in l]
    print(f"{k:8s} -> {sorted(set(fails))}")
finally:
  open(p,'w').write(orig)
