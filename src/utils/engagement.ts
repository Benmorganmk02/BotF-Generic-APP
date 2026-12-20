/** Melee engagement ranges (Amdrick, 2026-12-19). How far apart two character tiles are decides which weapons work:
 * - Close combat: the tiles overlap. Grappling and knives; everything else has disadvantage.
 * - Close range: the tiles touch. Knives, short swords, arming swords and other short one-handed weapons.
 * - Engaged: 1 square between the tiles. Arming swords, standard weapons, longswords.
 * - Melee: 2 squares between the tiles. Longswords and up, polearms.
 * A weapon outside its ranges attacks with disadvantage (a knife at Melee: double disadvantage); past Melee range nobody can attack in melee. The battle map,
 * the sheet and the NPC cards all read these tables. */
import type { Weapon } from '../types/character';
import { TOKEN_SIZE } from './battle';

export type Engagement = 'closeCombat' | 'closeRange' | 'engaged' | 'melee';
export const ENGAGEMENTS: Engagement[] = ['closeCombat', 'closeRange', 'engaged', 'melee'];
export const ENGAGEMENT_LABELS: Record<Engagement, string> = {
  closeCombat: 'Close combat', closeRange: 'Close range', engaged: 'Engaged', melee: 'Melee',
};
export const ENGAGEMENT_HELP: Record<Engagement, string> = {
  closeCombat: 'tiles overlap', closeRange: 'tiles touching', engaged: '1 square between', melee: '2 squares between',
};
/** The furthest a melee attack reaches: squares between the two tiles (the Melee range). */
export const MELEE_MAX_GAP = 2;

/** How long a melee weapon is, for the engagement ranges. */
export type WeaponLength = 'grapple' | 'knife' | 'short' | 'arming' | 'standard' | 'long' | 'polearm' | 'reach';
export const WEAPON_LENGTH_LABELS: Record<WeaponLength, string> = {
  grapple: 'Grappling', knife: 'Knife', short: 'Short weapon', arming: 'Arming sword', standard: 'Standard weapon',
  long: 'Longsword', polearm: 'Polearm', reach: 'Reach weapon',
};
/** The ranges each length works at without disadvantage. */
export const GOOD_RANGES: Record<WeaponLength, Engagement[]> = {
  grapple: ['closeCombat'],
  knife: ['closeCombat', 'closeRange'],
  short: ['closeRange'],
  arming: ['closeRange', 'engaged'],
  standard: ['engaged'],
  long: ['engaged', 'melee'],
  polearm: ['melee'],
  reach: ['engaged', 'melee'],
};
/** Ranges where the weapon has DOUBLE disadvantage (a knife at Melee). */
const DOUBLE_DIS: Partial<Record<WeaponLength, Engagement[]>> = { knife: ['melee'] };

/** The engagement range between two tokens on the battle map (null: too far for melee). */
export function engagementBetween(a: { x: number; y: number }, b: { x: number; y: number }): Engagement | null {
  const dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y);
  if (dx < TOKEN_SIZE && dy < TOKEN_SIZE) return 'closeCombat';
  const gap = Math.max(Math.max(0, dx - TOKEN_SIZE), Math.max(0, dy - TOKEN_SIZE));
  return gap === 0 ? 'closeRange' : gap === 1 ? 'engaged' : gap === 2 ? 'melee' : null;
}

const SHORT_HANDLES = new Set(['none', 'tiny', 'close', 'short']);
const LONG_HANDLES = new Set(['long', 'great', 'pike']);

/** A melee weapon's length, from its head and handle: knives are knives; swords by blade (short = short sword,
 * medium = arming sword, long and great = longsword); polearms; other weapons by handle (tiny to short = short,
 * standard, long and up = long). */
export function weaponLength(w: Weapon): WeaponLength {
  const heads = w.heads.filter(h => h.category);
  if (heads.some(h => h.category === 'knives')) return 'knife';
  if (w.handleType === 'polearm') return 'polearm';
  const sword = heads.find(h => h.category === 'swords');
  if (sword) return sword.subType === 'long' || sword.subType === 'great' ? 'long' : sword.subType === 'medium' ? 'arming' : 'short';
  if (SHORT_HANDLES.has(w.handleSize)) return 'short';
  if (LONG_HANDLES.has(w.handleSize)) return 'long';
  return 'standard';
}

/** The weapon's best range (the sheet starts there). */
export const homeRange = (len: WeaponLength): Engagement => GOOD_RANGES[len][0];

/** Disadvantage at this range: 0 in the weapon's ranges, 1 outside them, 2 for a knife at Melee. */
export function rangeDis(len: WeaponLength, at: Engagement | null | undefined): number {
  if (!at || GOOD_RANGES[len].includes(at)) return 0;
  return DOUBLE_DIS[len]?.includes(at) ? 2 : 1;
}

/** The weapon's ranges, in words. */
export function lengthSummary(len: WeaponLength): string {
  return `${WEAPON_LENGTH_LABELS[len]}: best at ${GOOD_RANGES[len].map(r => ENGAGEMENT_LABELS[r]).join(' and ')}; disadvantage elsewhere`;
}
