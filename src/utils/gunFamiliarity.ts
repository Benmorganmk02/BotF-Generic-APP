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
 * - Pump-action: the same as lever and single-action.
 * - Full-auto: see fullAutoAttacks (you choose the bullets; Familiarity sets how many come before disadvantage).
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
  pump: [1, 2, 3, 4, 5, 6],
  full: [1, 2, 3, 4, 6, 8], // not used: full-auto picks its bullets (fullAutoAttacks)
};
/** Shots per round that cost no stamina; each one past these costs 1 stamina (bolt-action Lvl 2 and 4). */
const FREE_SHOTS: Partial<Record<FamiliarityKind, number[]>> = { bolt: [1, 1, 1, 2, 2, 3] };
/** Turning to another target takes the time of this many shots: one on semi-auto (it chambers fast, so aiming takes a
 * shot's time); none on bolt, lever, pump and single-action (you aim while you rechamber). */
/** The most targets per round for an action type, past what its shots allow (bolt-action: 3). */
const MAX_TARGETS: Partial<Record<FamiliarityKind, number>> = { bolt: 3 };
export const TARGET_SWITCH_SHOTS: Record<FamiliarityKind, number> = { semi: 1, full: 1, bolt: 0, lever: 0, pump: 0, single: 0 };
/** Action types that also take disadvantage at each extra target (the original multi-target rule). Bolt follows it too
 * (confirmed), with at most 3 targets. */
const TARGET_DISADVANTAGE: Record<FamiliarityKind, boolean> = { semi: false, full: false, bolt: true, lever: true, pump: true, single: true };

const clampLvl = (n: number) => Math.max(0, Math.min(FAMILIARITY_MAX, Math.floor(n || 0)));

/** A character's Familiarity with a gun's action type (0 when the GM has not set one). */
export function gunFamiliarity(c: Pick<Character, 'gunFamiliarity'>, g: Pick<Firearm, 'cycling' | 'autoModes' | 'fireMode' | 'doubleAction'>): number {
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
export const shotTimeUsed = (shotsPerTarget: number[], switchShots = 1) => {
  const fired = shotsPerTarget.filter(n => n > 0);
  return fired.reduce((s, n) => s + n, 0) + Math.max(0, fired.length - 1) * switchShots;
};
/** The most targets this many shots' time can reach (one shot each). */
export const maxTargetsFor = (shots: number, switchShots = 1) => Math.max(1, Math.floor((shots + switchShots) / (1 + switchShots)));
/** Stamina a round's shooting costs: 1 for each shot's time past the free ones. */
export const shotStaminaCost = (timeUsed: number, freeShots: number) => Math.max(0, timeUsed - freeShots);

/** A gun's round, from the character's Familiarity: shots, free shots, most targets (null when it has no Familiarity). */
export function gunVolley(c: Character, g: Firearm): { kind: FamiliarityKind; label: string; familiarity: number; profLevel: number; shots: number; freeShots: number; maxTargets: number; switchShots: number } | null {
  const k = gunFamiliarityKind(g);
  if (!k) return null;
  const lvl = gunFamiliarity(c, g);
  const shots = shotsPerRound(k, lvl);
  return { kind: k, label: familiarityLabel(k), familiarity: lvl, profLevel: gunProfLevel(c, g), shots, freeShots: freeShotsPerRound(k, lvl), maxTargets: Math.min(MAX_TARGETS[k] ?? Infinity, maxTargetsFor(shots, TARGET_SWITCH_SHOTS[k])), switchShots: TARGET_SWITCH_SHOTS[k] };
}

/** Dice off the attack at target `index` (0 = the first target): 2 per extra target, less 1 for each Proficiency level
 * up to the number of extra targets. `ignore`: a weapon or ability removes the penalty. */
export function semiTargetPenalty(index: number, profLevel = 0, ignore = false): number {
  if (ignore || index <= 0) return 0;
  return Math.max(0, 2 * index - Math.min(clampLvl(profLevel), index));
}
/** Disadvantage levels at target `index` (0 = the first) for lever, pump, single-action (and bolt): 1 per extra target
 * (2nd 1, 3rd 2, 4th 3). Proficiency 3 removes the 2nd target's and caps the rest at 2 (0/2/2); Proficiency 5 takes 1
 * off each (0/1/2). */
export function manualTargetDis(index: number, profLevel = 0, ignore = false): number {
  if (ignore || index <= 0) return 0;
  const p = clampLvl(profLevel);
  if (p >= 5) return index - 1;
  if (p >= 3) return index === 1 ? 0 : Math.min(index, 2);
  return index;
}
/** Dice and disadvantage at target `index` for an action type. */
export function targetPenalty(kind: FamiliarityKind, index: number, profLevel = 0, ignore = false): { dice: number; disLvl: number } {
  return { dice: semiTargetPenalty(index, profLevel, ignore), disLvl: TARGET_DISADVANTAGE[kind] ? manualTargetDis(index, profLevel, ignore) : 0 };
}
/** Every target's attack dice and disadvantage. */
export function targetRolls(kind: FamiliarityKind, baseDice: number, targets: number, profLevel = 0, ignore = false): { dice: number; disLvl: number }[] {
  return Array.from({ length: Math.max(1, targets) }, (_, i) => { const p = targetPenalty(kind, i, profLevel, ignore); return { dice: Math.max(0, baseDice - p.dice), disLvl: p.disLvl }; });
}
const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;
/** In words: "Semi-auto, 3 targets (at least 5 of 8 shots' time): 2nd -1 dice, 3rd -3 dice". */
export function targetNote(kind: FamiliarityKind, targets: number, profLevel = 0, shots?: number, ignore = false, mode = familiarityLabel(kind)): string {
  if (targets <= 1) return '';
  const parts = Array.from({ length: targets - 1 }, (_, j) => {
    const p = targetPenalty(kind, j + 1, profLevel, ignore);
    return `${ordinal(j + 2)} ${p.dice || p.disLvl ? [p.dice ? `-${p.dice} dice` : '', p.disLvl ? `${p.disLvl} disadvantage` : ''].filter(Boolean).join(', ') : 'no penalty'}`;
  });
  const sw = TARGET_SWITCH_SHOTS[kind];
  const time = shots === undefined ? '' : ` (at least ${targets + (targets - 1) * sw} of ${shots} shots' time${sw ? '' : '; retargeting is free while rechambering'})`;
  return `${mode}, ${targets} targets${time}: ${parts.join('; ')}${ignore ? ' (penalty removed)' : ''}`;
}

// ── Full-auto ────────────────────────────────────────────────────────────────
/** Amdrick (2026-12-04): choose how many bullets to fire. Every 2 bullets are one attack (its own roll). The first 2
 * bullets come with no disadvantage, and each Familiarity level adds 2 more (Lvl 1: 4, Lvl 2: 6, Lvl 3: 8...); after
 * that, each 2 bullets add 1 level of disadvantage.
 * Dice: each attack after the first adds a step, and the steps stack: 2nd -2, 3rd -2-3 = -5, 4th -5-4 = -9. Each
 * Proficiency level takes 1 off each step, reaching one step further per level (a step never drops below 1): Prof 1
 * steps 1/2/3 (4th -6), Prof 2 steps 1/1/2 (4th -4), and so on.
 * Targets: from Familiarity 2 the attacks can go at 2 targets; those at the 2nd target lose 1 more die. (Suppressing
 * fire comes later.)
 * First guesses: the attacks go in order, the 1st target's first, then the 2nd target's; an odd last bullet is an
 * attack of its own; a hit does one damage roll; each target makes one defense roll against all its attacks. */
export const fullAutoFreeBullets = (familiarity: number) => 2 + 2 * clampLvl(familiarity);
/** The most targets full-auto can spread over: 2 from Familiarity 2. */
export const fullAutoMaxTargets = (familiarity: number) => (clampLvl(familiarity) >= 2 ? 2 : 1);
/** Extra dice an attack at the 2nd target loses. */
export const FULL_AUTO_SECOND_TARGET_DICE = 1;
/** The dice step that attack `index` (0 = the first) adds: index + 1, less min(Proficiency, index). */
const fullAutoStep = (index: number, profLevel: number) => (index <= 0 ? 0 : Math.max(1, index + 1 - Math.min(clampLvl(profLevel), index)));
export interface FullAutoAttack { attack: number; bullets: number; dicePenalty: number; disLvl: number; target: 1 | 2 }
/** `atSecond`: how many of the attacks (the last ones) go at a 2nd target. */
export function fullAutoAttacks(bullets: number, familiarity = 0, profLevel = 0, atSecond = 0): FullAutoAttack[] {
  const n = Math.max(0, Math.floor(bullets));
  const count = Math.ceil(n / 2);
  const second = fullAutoMaxTargets(familiarity) >= 2 ? Math.max(0, Math.min(count - 1, atSecond)) : 0;
  const freeAttacks = fullAutoFreeBullets(familiarity) / 2;
  let total = 0;
  return Array.from({ length: count }, (_, i) => {
    total += fullAutoStep(i, profLevel);
    const target: 1 | 2 = i >= count - second ? 2 : 1;
    return { attack: i + 1, bullets: Math.min(2, n - 2 * i), dicePenalty: total + (target === 2 ? FULL_AUTO_SECOND_TARGET_DICE : 0), disLvl: Math.max(0, i + 1 - freeAttacks), target };
  });
}
/** In words: "6 bullets = 3 attacks: 2nd -2 dice; 3rd -3 dice, 1 disadvantage". */
export function fullAutoNote(bullets: number, familiarity = 0, profLevel = 0, atSecond = 0): string {
  const at = fullAutoAttacks(bullets, familiarity, profLevel, atSecond);
  const parts = at.slice(1).map(a => `${ordinal(a.attack)}${a.target === 2 ? ' (2nd target)' : ''} ${[a.dicePenalty ? `-${a.dicePenalty} dice` : '', a.disLvl ? `${a.disLvl} disadvantage` : ''].filter(Boolean).join(', ') || 'no penalty'}`);
  return `Full-auto, ${bullets} bullet${bullets === 1 ? '' : 's'} = ${at.length} attack${at.length === 1 ? '' : 's'} (no disadvantage for the first ${fullAutoFreeBullets(familiarity)})${parts.length ? `: ${parts.join('; ')}` : ''}`;
}
