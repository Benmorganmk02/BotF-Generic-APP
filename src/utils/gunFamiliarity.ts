/** Weapon Familiarity and the semi-auto rules, in one place: the sheet's firearm cards, the proficiency card, the
 * campaign NPC cards, the battle map's Attack tab and the declarations all use these.
 *
 * Amdrick (2026-12-04): Familiarity is how FAST you can shoot your gun, Proficiency is how WELL you can shoot. There is
 * one Familiarity per action type (semi-auto, full-auto, lever, pump, bolt, single-action), a free proficiency-like
 * level the GM sets (0 to 5).
 *
 * Shots per round by Familiarity (Lvl 0 to 5):
 * - Semi-auto (and burst, counted in bursts): 1, 2, 3, 4, 6, 8.
 * - Bolt-action: 1, 1, 2 (the 2nd costs 1 stamina), 2, 3 (the 3rd costs 1 stamina), 3.
 * - Lever-action and single-action: one shot to start, +1 per level (first guess: Lvl 0 = 1, so Lvl 5 = 6).
 * - Pump-action and full-auto: not given yet (placeholder: like lever; full-auto still uses its old shared roll).
 *
 * For every action type:
 * - Each shot is its own attack roll. Turning to another target takes the time of one shot, so each target added costs
 *   one available shot on top of the shot fired at it.
 * - Each extra target takes 2 more dice off the attack at it: the 2nd target -2, the 3rd -4, the 4th -6.
 * - Each Proficiency level takes 1 off that, reaching one target further per level: Prof 1 makes it -1/-3/-5, Prof 2
 *   -1/-2/-4, Prof 3 -1/-2/-3, and so on (the penalty at a target never goes below 1 per extra target).
 *
 * Confirmed: Lvl 0 fires 1 shot (semi-auto); 4 targets take 7 shots' time; a burst takes one shot's time. For now: more shots at the same target carry no penalty of their
 * own; the target makes one defense roll against all the shots it takes in that attack; the round's shots are all
 * fired in one attack action; there is no disadvantage level on extra targets (only the dice). */
import type { Character, Firearm } from '../types/character';
import { resolveGunProf, gunFamiliarityKind, type FamiliarityKind } from './gunData';

export const FAMILIARITY_MAX = 5;
export const FAMILIARITY_KINDS: { id: FamiliarityKind; label: string }[] = [
  { id: 'semi', label: 'Semi-auto' }, { id: 'full', label: 'Full-auto' }, { id: 'lever', label: 'Lever-action' },
  { id: 'pump', label: 'Pump-action' }, { id: 'bolt', label: 'Bolt-action' }, { id: 'single', label: 'Single-action' },
];
export const familiarityLabel = (k: FamiliarityKind) => FAMILIARITY_KINDS.find(x => x.id === k)?.label ?? k;
/** Shots per round by Familiarity level (index = level), per action type. */
export const SHOTS_BY_FAMILIARITY: Record<FamiliarityKind, number[]> = {
  semi: [1, 2, 3, 4, 6, 8],
  bolt: [1, 1, 2, 2, 3, 3],
  lever: [1, 2, 3, 4, 5, 6],
  single: [1, 2, 3, 4, 5, 6],
  pump: [1, 2, 3, 4, 5, 6], // placeholder
  full: [1, 2, 3, 4, 6, 8], // placeholder (full-auto is not built yet)
};
/** Shots per round that cost no stamina; each one past these costs 1 stamina (bolt-action Lvl 2 and 4). */
const FREE_SHOTS: Partial<Record<FamiliarityKind, number[]>> = { bolt: [1, 1, 1, 2, 2, 3] };
/** Turning to another target takes the time of this many shots. */
export const TARGET_SWITCH_SHOTS = 1;

const clampLvl = (n: number) => Math.max(0, Math.min(FAMILIARITY_MAX, Math.floor(n || 0)));

/** A character's Familiarity with a gun's action type (0 when the GM has not set one). */
export function gunFamiliarity(c: Pick<Character, 'gunFamiliarity'>, g: Pick<Firearm, 'cycling' | 'autoModes' | 'fireMode'>): number {
  const k = gunFamiliarityKind(g);
  return k ? clampLvl(c.gunFamiliarity?.[k] ?? 0) : 0;
}
/** The Proficiency level a gun shoots with (0 without one). */
export const gunProfLevel = (c: Character, g: Firearm) => clampLvl(resolveGunProf(c, g).prof?.level ?? 0);

/** Shots per round for an action type at a Familiarity level. */
export const shotsPerRound = (k: FamiliarityKind, level: number) => SHOTS_BY_FAMILIARITY[k][clampLvl(level)];
/** Shots per round that cost no stamina. */
export const freeShotsPerRound = (k: FamiliarityKind, level: number) => FREE_SHOTS[k]?.[clampLvl(level)] ?? shotsPerRound(k, level);
/** Shot time used: every shot fired, plus one shot's time for each target added after the first. */
export const shotTimeUsed = (shotsPerTarget: number[]) => {
  const fired = shotsPerTarget.filter(n => n > 0);
  return fired.reduce((s, n) => s + n, 0) + Math.max(0, fired.length - 1) * TARGET_SWITCH_SHOTS;
};
/** The most targets this many shots' time can reach (one shot each). */
export const maxTargetsFor = (shots: number) => Math.max(1, Math.floor((shots + TARGET_SWITCH_SHOTS) / (1 + TARGET_SWITCH_SHOTS)));
/** Stamina a round's shooting costs: 1 for each shot's time past the free ones. */
export const shotStaminaCost = (timeUsed: number, freeShots: number) => Math.max(0, timeUsed - freeShots);

/** A gun's round, from the character's Familiarity: shots, free shots, most targets (null when it has no Familiarity). */
export function gunVolley(c: Character, g: Firearm): { kind: FamiliarityKind; label: string; familiarity: number; profLevel: number; shots: number; freeShots: number; maxTargets: number } | null {
  const k = gunFamiliarityKind(g);
  if (!k) return null;
  const lvl = gunFamiliarity(c, g);
  const shots = shotsPerRound(k, lvl);
  return { kind: k, label: familiarityLabel(k), familiarity: lvl, profLevel: gunProfLevel(c, g), shots, freeShots: freeShotsPerRound(k, lvl), maxTargets: maxTargetsFor(shots) };
}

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
export function semiTargetNote(targets: number, profLevel = 0, shots?: number, ignore = false, mode = 'Semi-auto'): string {
  if (targets <= 1) return '';
  const parts = Array.from({ length: targets - 1 }, (_, j) => {
    const p = semiTargetPenalty(j + 1, profLevel, ignore);
    return `${ordinal(j + 2)} ${p ? `-${p} dice` : 'no penalty'}`;
  });
  const time = shots === undefined ? '' : ` (at least ${targets + (targets - 1) * TARGET_SWITCH_SHOTS} of ${shots} shots' time)`;
  return `${mode}, ${targets} targets${time}: ${parts.join(', ')}${ignore ? ' (penalty removed)' : ''}`;
}
