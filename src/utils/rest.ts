import { Character, INJURY_LOCATIONS, INJURY_LOCATION_LABELS, InjuryLevel, InjuryLocation } from '../types/character';
import { getInjuries } from './armorInjury';
import { getStaminaMax, getManaMax, getMagicRollDice, getHPMax } from './mechanics';
import { computeEffectiveThreshold } from './diceThreshold';

/** The levels of rest built so far, being worked out one at a time (Long rest, Full rest and Full Restore come later).
 *  - Breather: by itself when combat ends. Stamina and mana each get half their roll's successes; health + level.
 *  - Short rest (1 hour, uninterrupted, no immediate danger): pick stamina or mana; that one gets all its roll's
 *    successes and the other half; health + 5 × level.
 *  - Long rest (8 hours, uninterrupted): all stamina and mana back (no roll), every level 1 injury (Flesh Wound)
 *    heals, one level 2 injury (Minor Injury) of your choice can drop to a Flesh Wound, health + 10 × level.
 * None of them repairs armor (armor repair will be its own action). */
export type RestLevel = 'breather' | 'short' | 'long';
/** Which pool a Short rest focuses on (gets the full successes) */
export type RestFocus = 'stamina' | 'mana';

export const REST_LABELS: Record<RestLevel, string> = { breather: 'Breather', short: 'Short rest', long: 'Long rest' };

/** One d6 pool rolled for a rest: the dice, the successes, and how much it gives back. */
export interface RestRoll { dice: number[]; successes: number; gained: number }
export interface RestResult {
  level: RestLevel; focus?: RestFocus; stamina: RestRoll; mana: RestRoll; health: number;
  /** Long rest: refill stamina and mana to full instead of rolling */
  refill?: boolean;
  /** Injury levels this rest heals */
  heals?: Exclude<InjuryLevel, 'none'>[];
  /** Long rest: the location whose Minor Injury drops to a Flesh Wound (after Flesh Wounds heal, so it stays) */
  downgrade?: InjuryLocation;
}

/** Dice for a rest's stamina roll: the stamina pool (3 + STR + Endurance). */
export const restStaminaDice = (c: Character) => getStaminaMax(c);
/** Dice for a rest's mana roll: the magic roll, or the mana pool for someone with no magic roll. */
export const restManaDice = (c: Character) => getMagicRollDice(c) || getManaMax(c);
/** Health a rest gives back: the level for a Breather, 5 × level for a Short rest, 10 × level for a Long rest. */
const HEALTH_PER_LEVEL: Record<RestLevel, number> = { breather: 1, short: 5, long: 10 };
export const restHealth = (c: Character, level: RestLevel) => Math.max(0, c.level) * HEALTH_PER_LEVEL[level];

function rollPool(n: number): Omit<RestRoll, 'gained'> {
  const dice = Array.from({ length: Math.max(0, n) }, () => Math.floor(Math.random() * 6) + 1);
  const t = computeEffectiveThreshold('normal');
  return { dice, successes: dice.filter(d => d >= t).length };
}

/** Rolls a rest's dice. Kept apart from applying it, so the same roll is shown and applied. Half is rounded down. */
export function rollRest(c: Character, level: RestLevel, focus?: RestFocus, downgrade?: InjuryLocation): RestResult {
  if (level === 'long') {
    const none: RestRoll = { dice: [], successes: 0, gained: 0 };
    return { level, stamina: none, mana: none, health: restHealth(c, level), refill: true, heals: ['fleshWound'],
      downgrade: downgrade && getInjuries(c.injuries, downgrade).includes('minor') ? downgrade : undefined };
  }
  const s = rollPool(restStaminaDice(c)), m = rollPool(restManaDice(c));
  const full = (pool: RestFocus) => level === 'short' && focus === pool;
  return {
    level, focus: level === 'short' ? focus : undefined,
    stamina: { ...s, gained: full('stamina') ? s.successes : Math.floor(s.successes / 2) },
    mana: { ...m, gained: full('mana') ? m.successes : Math.floor(m.successes / 2) },
    health: restHealth(c, level),
  };
}

/** Applies a rolled rest (one shared rule for every place a rest happens). Values are "what is left" (BotV stores
 * remaining stamina/mana). */
export function applyRest(c: Character, r: RestResult): Character {
  const hpMax = getHPMax(c.level), staMax = getStaminaMax(c), manaMax = getManaMax(c);
  const up = (now: number | undefined, gain: number, max: number) => Math.min(max, Math.max(0, Math.min(max, now ?? 0)) + gain);
  const out: Character = {
    ...c,
    hitPoints: { current: up(c.hitPoints?.current, r.health, hpMax), max: hpMax },
    stamina: { current: r.refill ? staMax : up(c.stamina?.current, r.stamina.gained, staMax), max: staMax },
    mana: { current: r.refill ? manaMax : up(c.mana?.current, r.mana.gained, manaMax), max: manaMax },
  };
  if (r.heals?.length) {
    out.injuries = Object.fromEntries(INJURY_LOCATIONS.map(loc => [loc, getInjuries(c.injuries, loc).filter(l => !r.heals!.includes(l))])) as Record<InjuryLocation, Exclude<InjuryLevel, 'none'>[]>;
  }
  if (r.downgrade) {
    const list = [...getInjuries(out.injuries, r.downgrade)];
    const i = list.indexOf('minor');
    if (i >= 0) { list[i] = 'fleshWound'; out.injuries = { ...out.injuries, [r.downgrade]: list }; }
  }
  return out;
}

/** Locations with a Minor Injury (level 2), which a Long rest can drop to a Flesh Wound. */
export const minorInjuryLocations = (c: Character) => INJURY_LOCATIONS.filter(loc => getInjuries(c.injuries, loc).includes('minor'));

/** How many injuries a rest would heal. */
const countHealed = (c: Character, r: RestResult) =>
  r.heals?.length ? INJURY_LOCATIONS.reduce((n, loc) => n + getInjuries(c.injuries, loc).filter(l => r.heals!.includes(l)).length, 0) : 0;

/** Lines describing a rest (the rolls and what came back), for its message. */
export function restSummary(before: Character, r: RestResult): string[] {
  const after = applyRest(before, r);
  const diff = (k: 'hitPoints' | 'stamina' | 'mana') => after[k].current - Math.min(after[k].max, Math.max(0, before[k]?.current ?? 0));
  const line = (label: string, roll: RestRoll, k: RestFocus) => {
    if (!roll.dice.length) return `No ${k} roll`;
    const share = r.focus === k ? 'all' : 'half';
    return `${label} roll ${roll.dice.length}d6 [${roll.dice.join(' ')}]: ${roll.successes} success${roll.successes === 1 ? '' : 'es'}, ${share} back: +${diff(k)} ${k}${diff(k) < roll.gained ? ' (full)' : ''}`;
  };
  const hpWhy = HEALTH_PER_LEVEL[r.level] === 1 ? `level ${before.level}` : `${HEALTH_PER_LEVEL[r.level]} × level ${before.level}`;
  const health = `+${diff('hitPoints')} health (${hpWhy})`;
  if (r.refill) {
    const healed = countHealed(before, r);
    return [`Stamina and mana refilled (+${diff('stamina')} stamina, +${diff('mana')} mana)`, health,
      healed ? `${healed} Flesh Wound${healed === 1 ? '' : 's'} healed` : 'No Flesh Wounds to heal',
      ...(r.downgrade ? [`${INJURY_LOCATION_LABELS[r.downgrade]} Minor Injury is now a Flesh Wound`] : [])];
  }
  return [line('Stamina', r.stamina, 'stamina'), line('Mana', r.mana, 'mana'), health];
}

// The Breather, used by End Combat everywhere combat ends
export const rollBreather = (c: Character) => rollRest(c, 'breather');
export const applyBreather = applyRest;
export const breatherSummary = restSummary;
