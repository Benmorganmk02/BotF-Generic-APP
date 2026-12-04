import { useChar } from '../../context/CharacterContext';
import type { Firearm } from '../../types/character';
import { getAmmo, gunUsesFamiliarity, gunIsBurst } from '../../utils/gunData';
import { FAMILIARITY_MAX, gunFamiliarity, semiShotsPerRound, semiMaxTargets } from '../../utils/gunFamiliarity';
import { Button } from '@/components/ui/button';
import { Minus, Plus } from 'lucide-react';

/** Weapon Familiarity with a gun's chambering (how fast the character shoots it), set by the GM, and what it gives on
 * semi-auto and burst: shots per round and the most targets. Shared by every gun of that chambering. */
export default function FamiliarityControl({ gun, compact = false }: { gun: Firearm; compact?: boolean }) {
  const { character: c, setCharacter } = useChar();
  const ammo = getAmmo(gun.ammoId);
  if (!ammo) return null;
  const lvl = gunFamiliarity(c, gun);
  const set = (n: number) => setCharacter(p => ({ ...p, gunFamiliarity: { ...(p.gunFamiliarity ?? {}), [gun.ammoId]: Math.max(0, Math.min(FAMILIARITY_MAX, n)) } }));
  const shots = semiShotsPerRound(lvl);
  const what = gunIsBurst(gun) ? 'bursts' : 'shots';
  const info = gunUsesFamiliarity(gun) ? `${shots} ${what} per round, up to ${semiMaxTargets(lvl)} target${semiMaxTargets(lvl) === 1 ? '' : 's'} (turning to another target takes one ${what === 'bursts' ? 'burst' : 'shot'}'s time)` : '';
  return (
    <div className="space-y-0.5" data-familiarity={lvl}>
      <div className="flex items-center gap-1 flex-wrap" title="Familiarity: how fast you can shoot guns of this chambering. The GM sets it.">
        <span className="text-[11px] text-muted-foreground shrink-0">{compact ? 'Fam' : `Familiarity (${ammo.label})`}:</span>
        <Button size="icon" variant="outline" className="h-5 w-5 shrink-0" onClick={() => set(lvl - 1)} disabled={lvl <= 0} aria-label="Lower familiarity"><Minus className="h-2.5 w-2.5" /></Button>
        <span className="text-[11px] font-bold text-foreground w-9 text-center">Lvl {lvl}</span>
        <Button size="icon" variant="outline" className="h-5 w-5 shrink-0" onClick={() => set(lvl + 1)} disabled={lvl >= FAMILIARITY_MAX} aria-label="Raise familiarity"><Plus className="h-2.5 w-2.5" /></Button>
        {!compact && <span className="text-[10px] text-muted-foreground">set by the GM</span>}
        {compact && info && <span className="text-[10px] text-muted-foreground">{shots} {what}/round</span>}
      </div>
      {!compact && info && <p className="text-[11px] text-muted-foreground">{info}</p>}
    </div>
  );
}
