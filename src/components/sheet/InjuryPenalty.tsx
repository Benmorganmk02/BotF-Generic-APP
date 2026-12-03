import { useChar } from '../../context/CharacterContext';
import { getInjuries, injuryAttackPenalty, INJURY_LEVELS } from '../../utils/armorInjury';
import { INJURY_LOCATIONS, INJURY_LOCATION_LABELS } from '../../types/character';
import type { Character } from '../../types/character';

/** Attack dice lost to injuries (every injury counts, at every spot), from the one rule in utils/armorInjury. */
export { injuryAttackPenalty };
export const useInjuryPenalty = () => injuryAttackPenalty(useChar().character);

/** The injuries behind the penalty, in words ("Torso: Flesh Wound -1"). */
export function injuryPenaltyDetail(c: Pick<Character, 'injuries'>): string {
  const parts: string[] = [];
  for (const loc of INJURY_LOCATIONS) for (const lvl of getInjuries(c.injuries, loc)) parts.push(`${INJURY_LOCATION_LABELS[loc]}: ${INJURY_LEVELS[lvl].label} -${INJURY_LEVELS[lvl].diceLoss}`);
  return parts.join(', ');
}

/** Shown next to an attack's dice when injuries take some off ("-2 from injuries"; hover or tap-hold for which ones). */
export function InjuryPenaltyNote({ className = '' }: { className?: string }) {
  const { character: c } = useChar();
  const loss = injuryAttackPenalty(c);
  if (!loss) return null;
  return (
    <span className={`text-[10px] font-semibold text-red-400 whitespace-nowrap ${className}`} title={`Injuries take ${loss} dice off every attack: ${injuryPenaltyDetail(c)}`} data-injury-penalty={loss}>
      (-{loss >= 99 ? 'all' : loss} from injuries)
    </span>
  );
}
