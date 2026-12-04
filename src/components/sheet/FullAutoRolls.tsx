import RollButton from '../dice/RollButton';
import type { RollExtras } from '../../context/DiceRollContext';
import { fullAutoAttacks, fullAutoNote } from '../../utils/gunFamiliarity';
import { Button } from '@/components/ui/button';
import { usePersistedState } from '../../utils/usePersistedState';

/** Full-auto on the sheet and NPC cards: choose the bullets, then roll each 2-bullet attack (the shared rule in
 * utils/gunFamiliarity). Each roll uses its bullets (the label is the gun's attack label). */
export default function FullAutoRolls({ gunId, label, baseDice, familiarity, profLevel, roundsLeft, extras }: {
  gunId: string; label: string; baseDice: number; familiarity: number; profLevel: number; roundsLeft: number; extras?: RollExtras;
}) {
  const [want, setWant] = usePersistedState(`botv_fullauto:${gunId}`, 6);
  const bullets = Math.max(1, Math.min(want, roundsLeft));
  const attacks = fullAutoAttacks(bullets, familiarity, profLevel);
  if (roundsLeft <= 0) return null;
  return (
    <div className="space-y-1 text-[11px]" data-full-auto={bullets}>
      <div className="flex items-center gap-1 flex-wrap">
        <span className="text-muted-foreground">Full-auto bullets:</span>
        <Button size="sm" variant="outline" className="h-5 w-5 p-0 text-xs" aria-label="Fewer bullets" disabled={bullets <= 1} onClick={() => setWant(bullets - 1)}>-</Button>
        <span className="font-bold text-foreground w-5 text-center">{bullets}</span>
        <Button size="sm" variant="outline" className="h-5 w-5 p-0 text-xs" aria-label="More bullets" disabled={bullets >= roundsLeft} onClick={() => setWant(bullets + 1)}>+</Button>
        <span className="text-muted-foreground">{fullAutoNote(bullets, familiarity, profLevel)}</span>
      </div>
      <div className="flex items-center gap-x-3 gap-y-1 flex-wrap">
        {attacks.map(a => {
          const dice = Math.max(0, baseDice - a.dicePenalty);
          return (
            <span key={a.attack} className="flex items-center gap-0.5" title={`Attack ${a.attack} (${a.bullets} bullet${a.bullets === 1 ? '' : 's'})`}>
              <span className="text-muted-foreground">{a.attack}:</span>
              <span className="font-bold text-foreground">{dice}d6</span>
              {a.disLvl > 0 && <span className="text-amber-400 font-semibold">dis {a.disLvl}</span>}
              <RollButton label={label} diceCount={dice} size="sm" inherentDisadvLvl={a.disLvl} extras={{ ...extras, roundsUsed: a.bullets }} />
            </span>
          );
        })}
      </div>
    </div>
  );
}
