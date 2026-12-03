/** The multi-target rule, in one place: every attack roll that goes against several opponents uses it (the sheet's
 * weapon cards, the campaign NPC and active cards, the battle map's Attack tab and declarations). */
import type { Character, Weapon } from '../types/character';
import { getWeaponProficiency } from './swordData';

/** The multi-target rule: one attack roll against several opponents. The first added target costs 2 attack dice and
 * each one after that costs 1 more. A weapon or ability can make added targets free: the free ones are the first added
 * (so with one free target, the next added costs 1). `ignore` switches the penalty off (an ability that removes it). */
export function multiTargetPenalty(targets: number, freeTargets = 0, ignore = false): number {
  if (ignore) return 0;
  let total = 0;
  for (let k = 1; k < targets; k++) if (k > freeTargets) total += k === 1 ? 2 : 1;
  return total;
}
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
