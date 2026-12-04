/** The multi-target rule, in one place: every attack roll that goes against several opponents uses it (the sheet's
 * weapon cards, the campaign NPC and active cards, the battle map's Attack tab and declarations). */
import type { Character, Weapon } from '../types/character';
import { getWeaponProficiency } from './swordData';
import { burstNote } from './burstFire';
import { targetNote } from './gunFamiliarity';
import type { FamiliarityKind } from './gunData';

/** The multi-target rule: one attack roll against several opponents. The first added target costs 2 attack dice and
 * each one after that costs 1 more. A weapon or ability can make added targets free: the free ones are the first added
 * (so with one free target, the next added costs 1). `ignore` switches the penalty off (an ability that removes it). */
export function multiTargetPenalty(targets: number, freeTargets = 0, ignore = false): number {
  if (ignore) return 0;
  let total = 0;
  for (let k = 1; k < targets; k++) if (k > freeTargets) total += k === 1 ? 2 : 1;
  return total;
}
/** Single-shot ranged weapons (bows, crossbows, and firearms that are not automatic) do not share one roll: each target
 * gets its own attack roll. The first target is rolled as normal; the 2nd at -2 dice and 1 level of disadvantage, the
 * 3rd at -4 and 2 levels, and so on (first guess past the 3rd: -2 and 1 level more each). Free targets and "penalty
 * removed" work as in the melee rule. `index` counts targets from 0. */
export interface TargetPenalty { dice: number; disLvl: number }
export function singleShotPenalty(index: number, freeTargets = 0, ignore = false): TargetPenalty {
  const k = ignore ? 0 : Math.max(0, index - freeTargets);
  return { dice: 2 * k, disLvl: k };
}
/** Every target's roll for a single-shot ranged attack: its dice and its disadvantage levels. */
export function singleShotRolls(baseDice: number, targets: number, freeTargets = 0, ignore = false): { dice: number; disLvl: number }[] {
  return Array.from({ length: Math.max(1, targets) }, (_, i) => {
    const p = singleShotPenalty(i, freeTargets, ignore);
    return { dice: Math.max(0, baseDice - p.dice), disLvl: p.disLvl };
  });
}
/** In words: "3 targets, one roll each: 2nd -2 dice and 1 disadvantage, 3rd -4 dice and 2 disadvantage". */
export function singleShotNote(targets: number, freeTargets = 0, ignore = false): string {
  if (targets <= 1) return '';
  const parts = Array.from({ length: targets - 1 }, (_, j) => {
    const p = singleShotPenalty(j + 1, freeTargets, ignore);
    return `${ordinal(j + 2)} ${p.dice ? `-${p.dice} dice, ${p.disLvl} disadvantage` : 'no penalty'}`;
  });
  return `${targets} targets, one roll each: ${parts.join('; ')}${ignore ? ' (penalty removed)' : ''}`;
}
const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;
/** Which rule an attack uses on several targets: one shared roll (melee, firearms on full-auto), one roll per target
 * (single-shot ranged weapons, firearms on semi-auto) or a burst (one roll read once per bullet, see utils/burstFire). */
type RuleOf = { kind: string; automatic?: boolean; burst?: boolean; volley?: { kind: FamiliarityKind; profLevel: number; shots: number; label: string }; fullAuto?: { familiarity: number; profLevel: number } };
export const isSingleShot = (o: RuleOf) => o.kind === 'ranged' && !o.automatic && !o.burst;
/** Attacks whose targets are only the ones picked (melee attackers on it don't count): single shots and bursts. */
export const rollsPerTarget = (o: RuleOf) => isSingleShot(o) || (o.kind === 'ranged' && !!o.burst);
/** The note for any attack on several targets, by its rule. */
export const targetsNote = (o: (RuleOf & { freeTargets?: number }) | null | undefined, targets: number, ignore = false) =>
  o?.fullAuto ? `Full-auto: every 2 bullets are an attack; ${o.fullAuto.familiarity >= 2 ? 'up to 2 targets (attacks at the 2nd lose 1 more die)' : 'one target (2 from Familiarity 2)'}. Choose the bullets on the Attack tab.`
    : o?.volley ? `${targetNote(o.volley.kind, targets, o.volley.profLevel, o.volley.shots, ignore, o.burst ? 'Burst' : o.volley.label)}${o.burst ? `. Each burst goes at one target (${burstNote()})` : ''}`
    : o?.burst ? `A burst goes at one target (${burstNote()}).`
    : o && isSingleShot(o) ? singleShotNote(targets, o.freeTargets ?? 0, ignore) : multiTargetNote(targets, o?.freeTargets ?? 0, ignore);

/** In words, for the attack card: "-2 dice for 2 targets". */
export function multiTargetNote(targets: number, freeTargets = 0, ignore = false): string {
  if (targets <= 1) return '';
  const p = multiTargetPenalty(targets, freeTargets, ignore);
  const free = Math.min(freeTargets, targets - 1);
  return `${targets} targets: ${p ? `-${p} attack dice` : 'no penalty'}${ignore ? ' (penalty removed)' : free ? ` (${free} added target${free === 1 ? '' : 's'} free from the weapon)` : ''}`;
}


/** Extra targets a melee weapon adds without the penalty: a Greatsword "targets an additional opponent for free". */
export function weaponFreeTargets(c: Character, w: Weapon): number {
  return (w.swordProfKey ?? getWeaponProficiency(c, w)?.swordKey) === 'greatsword' ? 1 : 0;
}
