import { useChar } from '../../context/CharacterContext';
import type { Firearm } from '../../types/character';
import { gunFamiliarityKind, gunUsesFamiliarity, gunIsBurst } from '../../utils/gunData';
import { FAMILIARITY_MAX, gunVolley, fullAutoFreeBullets } from '../../utils/gunFamiliarity';
import { Button } from '@/components/ui/button';
import { Minus, Plus } from 'lucide-react';

/** Weapon Familiarity with a gun's action type (how fast the character shoots it), set by the GM, and what it gives:
 * shots per round, the most targets, and any shots that cost stamina. Shared by every gun of that action type. */
export default function FamiliarityControl({ gun, compact = false }: { gun: Firearm; compact?: boolean }) {
  const { character: c, setCharacter } = useChar();
  const kind = gunFamiliarityKind(gun);
  const v = gunVolley(c, gun);
  if (!kind || !v) return null;
  const lvl = v.familiarity;
  const set = (n: number) => setCharacter(p => ({ ...p, gunFamiliarity: { ...(p.gunFamiliarity ?? {}), [kind]: Math.max(0, Math.min(FAMILIARITY_MAX, n)) } }));
  const what = gunIsBurst(gun) ? 'bursts' : 'shots';
  const one = what === 'bursts' ? 'burst' : 'shot';
  const stamina = v.shots > v.freeShots ? ` (${v.shots - v.freeShots === 1 ? `the ${v.shots === 2 ? '2nd' : '3rd'}` : `the last ${v.shots - v.freeShots}`} costs 1 stamina)` : '';
  const info = gunUsesFamiliarity(gun)
    ? `${v.shots} ${what} per round${stamina}, up to ${v.maxTargets} target${v.maxTargets === 1 ? '' : 's'} (${v.switchShots ? `turning to another target takes one ${one}'s time` : 'retargeting is free while rechambering'})`
    : `Full-auto: the first ${fullAutoFreeBullets(lvl)} bullets come with no disadvantage; every 2 after that add 1 level. ${lvl >= 2 ? 'Up to 2 targets.' : 'One target (2 from Lvl 2).'}`;
  return (
    <div className="space-y-0.5" data-familiarity={lvl}>
      <div className="flex items-center gap-1 flex-wrap" title={`${v.label} Familiarity: how fast you can shoot guns with this action. The GM sets it.`}>
        <span className="text-[11px] text-muted-foreground shrink-0">{compact ? 'Fam' : `${v.label} Familiarity`}:</span>
        <Button size="icon" variant="outline" className="h-5 w-5 shrink-0" onClick={() => set(lvl - 1)} disabled={lvl <= 0} aria-label="Lower familiarity"><Minus className="h-2.5 w-2.5" /></Button>
        <span className="text-[11px] font-bold text-foreground w-9 text-center">Lvl {lvl}</span>
        <Button size="icon" variant="outline" className="h-5 w-5 shrink-0" onClick={() => set(lvl + 1)} disabled={lvl >= FAMILIARITY_MAX} aria-label="Raise familiarity"><Plus className="h-2.5 w-2.5" /></Button>
        {!compact && <span className="text-[10px] text-muted-foreground">set by the GM</span>}
        {compact && gunUsesFamiliarity(gun) && <span className="text-[10px] text-muted-foreground">{v.shots} {what}/round{stamina ? '*' : ''}</span>}
      </div>
      {!compact && <p className="text-[11px] text-muted-foreground">{info}</p>}
    </div>
  );
}
