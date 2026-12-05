import { Character } from '../types/character';
import { getStaminaMax, getManaMax, getMagicRollDice, getHPMax } from './mechanics';
import { computeEffectiveThreshold } from './diceThreshold';

/** The levels of rest. Only the Breather is built so far (it happens by itself when combat ends); Short rest, Long
 * rest, Full rest and Full Restore are being worked out one at a time. */
export type RestLevel = 'breather';

/** One d6 pool rolled for a rest: the dice, the successes, and how much it gave back. */
export interface RestRoll { dice: number[]; successes: number; gained: number }
export interface BreatherRoll { stamina: RestRoll; mana: RestRoll }

/** Dice rolled for the Breather's stamina roll: the stamina pool (3 + STR + Endurance). */
export const breatherStaminaDice = (c: Character) => getStaminaMax(c);
/** Dice rolled for the Breather's mana roll: the magic roll, or the mana pool for someone with no magic roll. */
export const breatherManaDice = (c: Character) => getMagicRollDice(c) || getManaMax(c);

function rollPool(n: number): Omit<RestRoll, 'gained'> {
  const dice = Array.from({ length: Math.max(0, n) }, () => Math.floor(Math.random() * 6) + 1);
  const t = computeEffectiveThreshold('normal');
  return { dice, successes: dice.filter(d => d >= t).length };
}

/** Rolls the Breather's dice. Kept apart from applying it, so the same roll is shown and applied. */
export function rollBreather(c: Character): BreatherRoll {
  const s = rollPool(breatherStaminaDice(c));
  const m = rollPool(breatherManaDice(c));
  return { stamina: { ...s, gained: Math.floor(s.successes / 2) }, mana: { ...m, gained: Math.floor(m.successes / 2) } };
}

/** The Breather, the rest when combat ends (one shared rule for every place combat ends): stamina and mana each get
 * back half the successes of their roll (rounded down), and health gets back the character's level. Injuries and
 * armor are not touched. Values are "what is left" (BotV stores remaining stamina/mana). */
export function applyBreather(c: Character, roll: BreatherRoll): Character {
  const hpMax = getHPMax(c.level), staMax = getStaminaMax(c), manaMax = getManaMax(c);
  const up = (now: number | undefined, gain: number, max: number) => Math.min(max, Math.max(0, Math.min(max, now ?? 0)) + gain);
  return {
    ...c,
    hitPoints: { current: up(c.hitPoints?.current, Math.max(0, c.level), hpMax), max: hpMax },
    stamina: { current: up(c.stamina?.current, roll.stamina.gained, staMax), max: staMax },
    mana: { current: up(c.mana?.current, roll.mana.gained, manaMax), max: manaMax },
  };
}

/** Lines describing a Breather (the rolls and what came back), for the End Combat message. */
export function breatherSummary(before: Character, roll: BreatherRoll): string[] {
  const after = applyBreather(before, roll);
  const diff = (k: 'hitPoints' | 'stamina' | 'mana') => after[k].current - Math.min(after[k].max, Math.max(0, before[k]?.current ?? 0));
  const line = (label: string, r: RestRoll, k: 'stamina' | 'mana') => r.dice.length
    ? `${label} roll ${r.dice.length}d6 [${r.dice.join(' ')}]: ${r.successes} success${r.successes === 1 ? '' : 'es'}, +${diff(k)} ${label.toLowerCase()}${diff(k) < r.gained ? ' (full)' : ''}`
    : `No ${label.toLowerCase()} roll`;
  return [line('Stamina', roll.stamina, 'stamina'), line('Mana', roll.mana, 'mana'), `+${diff('hitPoints')} health (level ${before.level})`];
}
