import RollButton from '../dice/RollButton';
import type { RollExtras } from '../../context/DiceRollContext';
import { useCombat } from '../../context/CombatContext';
import { singleShotRolls } from '../../utils/multiTarget';

/** Single-shot ranged weapons against several opponents: one roll per target, each later one with fewer dice and more
 * disadvantage (the shared rule in utils/multiTarget). Shown under the attack when the Opponents counter is above 1.
 * `sameLabel` keeps every roll's label the same (a firearm counts each shot's round by its label). */
export default function SingleShotRolls({ label, baseDice, extras, sameLabel = false }: { label: string; baseDice: number; extras?: RollExtras; sameLabel?: boolean }) {
  const { opponents, noMultiPenalty } = useCombat();
  if (opponents <= 1) return null;
  const rolls = singleShotRolls(baseDice, opponents, 0, noMultiPenalty);
  return (
    <div className="flex items-center gap-x-3 gap-y-1 flex-wrap text-[11px]" data-single-shot={opponents}>
      <span className="text-muted-foreground">One roll per target:</span>
      {rolls.map((r, i) => (
        <span key={i} className="flex items-center gap-0.5" title={r.disLvl ? `Target ${i + 1}: -${baseDice - r.dice} dice and ${r.disLvl} level${r.disLvl === 1 ? '' : 's'} of disadvantage` : `Target ${i + 1}: no penalty`}>
          <span className="text-muted-foreground">{i + 1}:</span>
          <span className="font-bold text-foreground">{r.dice}d6</span>
          {r.disLvl > 0 && <span className="text-amber-400 font-semibold">dis {r.disLvl}</span>}
          <RollButton label={sameLabel ? label : `${label} (target ${i + 1})`} diceCount={r.dice} size="sm" inherentDisadvLvl={r.disLvl} extras={extras} />
        </span>
      ))}
    </div>
  );
}
