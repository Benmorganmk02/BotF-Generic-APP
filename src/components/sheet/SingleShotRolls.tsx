import RollButton from '../dice/RollButton';
import type { RollExtras } from '../../context/DiceRollContext';
import { useCombat } from '../../context/CombatContext';
import { singleShotRolls } from '../../utils/multiTarget';
import { targetRolls } from '../../utils/gunFamiliarity';
import type { FamiliarityKind } from '../../utils/gunData';

/** Single-shot ranged weapons against several opponents: one roll per target, each later one with fewer dice and more
 * disadvantage (the shared rule in utils/multiTarget). Shown under the attack when the Opponents counter is above 1.
 * `sameLabel` keeps every roll's label the same (a firearm counts each shot's round by its label). */
export default function SingleShotRolls({ label, baseDice, extras, sameLabel = false, volley }: {
  label: string; baseDice: number; extras?: RollExtras; sameLabel?: boolean;
  /** An automatic gun on semi-auto or burst: the Familiarity rule's dice per target (utils/gunFamiliarity), no disadvantage. */
  volley?: { kind: FamiliarityKind; profLevel: number; maxTargets?: number };
}) {
  const { opponents, noMultiPenalty } = useCombat();
  if (opponents <= 1) return null;
  const rolls = volley ? targetRolls(volley.kind, baseDice, opponents, volley.profLevel, noMultiPenalty) : singleShotRolls(baseDice, opponents, 0, noMultiPenalty);
  return (
    <div className="flex items-center gap-x-3 gap-y-1 flex-wrap text-[11px]" data-single-shot={opponents}>
      <span className="text-muted-foreground">{volley ? 'Each target (every shot at it rolls these dice):' : 'One roll per target:'}</span>
      {volley?.maxTargets !== undefined && opponents > volley.maxTargets && <span className="text-destructive font-semibold">Familiarity allows only {volley.maxTargets} target{volley.maxTargets === 1 ? '' : 's'} this round</span>}
      {rolls.map((r, i) => (
        <span key={i} className="flex items-center gap-0.5" title={r.disLvl ? `Target ${i + 1}: -${baseDice - r.dice} dice and ${r.disLvl} level${r.disLvl === 1 ? '' : 's'} of disadvantage` : baseDice > r.dice ? `Target ${i + 1}: -${baseDice - r.dice} dice` : `Target ${i + 1}: no penalty`}>
          <span className="text-muted-foreground">{i + 1}:</span>
          <span className="font-bold text-foreground">{r.dice}d6</span>
          {r.disLvl > 0 && <span className="text-amber-400 font-semibold">dis {r.disLvl}</span>}
          <RollButton label={sameLabel ? label : `${label} (target ${i + 1})`} diceCount={r.dice} size="sm" inherentDisadvLvl={r.disLvl} extras={extras} />
        </span>
      ))}
    </div>
  );
}
