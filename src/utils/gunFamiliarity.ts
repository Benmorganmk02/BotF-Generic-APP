/** Weapon Familiarity and the semi-auto rules, in one place: the sheet's firearm cards, the proficiency card, the
 * campaign NPC cards, the battle map's Attack tab and the declarations all use these.
 *
 * Amdrick (2026-12-04): Familiarity is how FAST you can shoot your gun, Proficiency is how WELL you can shoot. Each
 * chambering (the cartridge a gun is built for, e.g. 9mm) has its own Familiarity, a free proficiency-like level the GM
 * sets (0 to 5).
 *
 * Semi-auto (an automatic gun set to Semi-auto):
 * - Shots per round by Familiarity: Lvl 1 = 2, Lvl 2 = 3, Lvl 3 = 4, Lvl 4 = 6, Lvl 5 = 8 (Lvl 0 = 1, first guess).
 * - Each shot is its own attack roll. Turning to another target takes the time of one shot, so each target added costs
 *   one available shot on top of the shot fired at it.
 * - Each extra target takes 2 more dice off the attack at it: the 2nd target -2, the 3rd -4, the 4th -6.
 * - Each Proficiency level takes 1 off that, reaching one target further per level: Prof 1 makes it -1/-3/-5, Prof 2
 *   -1/-2/-4, Prof 3 -1/-2/-3, and so on (the penalty at a target never goes below 1 per extra target).
 *
 * First guesses (to confirm): Familiarity Lvl 0 fires 1 shot; more shots at the same target carry no penalty of their
 * own; the target makes one defense roll against all the shots it takes in that attack; the round's shots are all
 * fired in one attack action; there is no disadvantage level on extra targets (only the dice). */
import type { Character, Firearm } from '../types/character';
import { resolveGunProf } from './gunData';

export const FAMILIARITY_MAX = 5;
/** Semi-auto shots per round by Familiarity level (index = level). */
export const SEMI_SHOTS_BY_FAMILIARITY = [1, 2, 3, 4, 6, 8];
/** Turning to another target takes the time of this many shots. */
export const TARGET_SWITCH_SHOTS = 1;

const clampLvl = (n: number) => Math.max(0, Math.min(FAMILIARITY_MAX, Math.floor(n || 0)));

/** A character's Familiarity with a gun's chambering (0 when the GM has not set one). */
export const gunFamiliarity = (c: Pick<Character, 'gunFamiliarity'>, g: Pick<Firearm, 'ammoId'>) => clampLvl(c.gunFamiliarity?.[g.ammoId] ?? 0);
/** The Proficiency level a gun shoots with (0 without one). */
export const gunProfLevel = (c: Character, g: Firearm) => clampLvl(resolveGunProf(c, g).prof?.level ?? 0);

/** Semi-auto shots in one round at this Familiarity level. */
export const semiShotsPerRound = (familiarity: number) => SEMI_SHOTS_BY_FAMILIARITY[clampLvl(familiarity)];
/** Shot time used: every shot fired, plus one shot's time for each target added after the first. */
export const shotTimeUsed = (shotsPerTarget: number[]) => {
  const fired = shotsPerTarget.filter(n => n > 0);
  return fired.reduce((s, n) => s + n, 0) + Math.max(0, fired.length - 1) * TARGET_SWITCH_SHOTS;
};
/** The most targets a round's shots can reach (one shot each). */
export const semiMaxTargets = (familiarity: number) => Math.max(1, Math.floor((semiShotsPerRound(familiarity) + TARGET_SWITCH_SHOTS) / (1 + TARGET_SWITCH_SHOTS)));

/** Dice off the attack at target `index` (0 = the first target): 2 per extra target, less 1 for each Proficiency level
 * up to the number of extra targets. `ignore`: a weapon or ability removes the penalty. */
export function semiTargetPenalty(index: number, profLevel = 0, ignore = false): number {
  if (ignore || index <= 0) return 0;
  return Math.max(0, 2 * index - Math.min(clampLvl(profLevel), index));
}
/** Every target's attack dice for a semi-auto attack. */
export function semiTargetRolls(baseDice: number, targets: number, profLevel = 0, ignore = false): { dice: number; disLvl: number }[] {
  return Array.from({ length: Math.max(1, targets) }, (_, i) => ({ dice: Math.max(0, baseDice - semiTargetPenalty(i, profLevel, ignore)), disLvl: 0 }));
}
const ordinal = (n: number) => `${n}${n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;
/** In words: "3 targets (5 of 8 shots' time): 2nd -1 dice, 3rd -3 dice". */
export function semiTargetNote(targets: number, profLevel = 0, familiarity?: number, ignore = false, mode = 'Semi-auto'): string {
  if (targets <= 1) return '';
  const parts = Array.from({ length: targets - 1 }, (_, j) => {
    const p = semiTargetPenalty(j + 1, profLevel, ignore);
    return `${ordinal(j + 2)} ${p ? `-${p} dice` : 'no penalty'}`;
  });
  const time = familiarity === undefined ? '' : ` (at least ${targets + (targets - 1) * TARGET_SWITCH_SHOTS} of ${semiShotsPerRound(familiarity)} shots' time)`;
  return `${mode}, ${targets} targets${time}: ${parts.join(', ')}${ignore ? ' (penalty removed)' : ''}`;
}
