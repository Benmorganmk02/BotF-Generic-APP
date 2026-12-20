/** Opportunity attacks, Disengage and Repose on the battle map (Amdrick, 2026-12-20).
 * - Coming into an enemy's best range when its weapon (the one in hand) reaches further than yours: it may make an
 *   opportunity attack. It always lands in the attacker's best range (no range disadvantage).
 * - Running out of an enemy's reach without disengaging: it may make an opportunity attack.
 * - An opportunity attack costs the attacker a reaction and hits with advantage; the target defends with a separate
 *   roll (not its round's opposed melee roll) and can't hit back.
 * - Disengage (1 reaction): for the rest of the round, leaving an enemy's reach gives no opportunity attack (retreat, run).
 * - Repose (1 reaction): one step back that gives no opportunity attack, so a longer weapon can make the enemy come back
 *   into its reach (and so take another opportunity attack).
 * The battle map (campaign page) uses these; the screen that moves a token works out who gets an opportunity attack. */
import type { BattleState, BattleToken } from './battle';
import { stepCost } from './battle';
import type { Character } from '../types/character';
import { attackOptions, sideOf, tokenGap } from './combat';
import type { AttackOption } from './combat';
import { ENGAGEMENTS, GOOD_RANGES, engagementBetween } from './engagement';
import type { Engagement, WeaponLength } from './engagement';

/** First guess: how far a Repose step back can go, in metres (squares). */
export const REPOSE_STEP = 2;

/** How far a weapon reaches: the index (in ENGAGEMENTS) of the furthest range it works at without disadvantage. */
export const lengthReach = (len: WeaponLength): number => Math.max(...GOOD_RANGES[len].map(r => ENGAGEMENTS.indexOf(r)));
/** Index of an engagement range (Infinity when too far for melee). */
export const rangeIndex = (r: Engagement | null): number => (r ? ENGAGEMENTS.indexOf(r) : Infinity);

/** The id of the melee weapon behind an attack option (melee:<id>:<head>). */
const optionWeaponId = (o: AttackOption) => (o.key.startsWith('melee:') ? o.key.split(':')[1] : '');

/** The melee attacks a character has (not blocked, with dice). */
function meleeOptions(c: Character | null): AttackOption[] {
  if (!c) return [];
  return attackOptions(c).filter(o => o.kind === 'melee' && !o.blocked && o.dice > 0 && o.length);
}

/** The melee weapon in hand (Amdrick: the equipped one decides): the one picked with Equip on the sheet or NPC card,
 * else the first melee weapon it has. */
export function equippedMeleeId(c: Character | null): string {
  const ids = (c?.weapons ?? []).map(w => w.id);
  return c?.equippedMelee && ids.includes(c.equippedMelee) ? c.equippedMelee : ids[0] ?? '';
}

/** What an opportunity attack is made with: the equipped weapon's attacks (one per head). */
export function opportunityOptions(c: Character | null): AttackOption[] {
  const id = equippedMeleeId(c);
  return meleeOptions(c).filter(o => optionWeaponId(o) === id);
}

/** The equipped weapon's length (null: no usable melee weapon in hand, so no opportunity attacks). */
export function equippedLength(c: Character | null): WeaponLength | null {
  return opportunityOptions(c)[0]?.length ?? null;
}

/** How far a character reaches in melee with the weapon in hand (-1 with none). */
export function characterReach(c: Character | null): number {
  const len = equippedLength(c);
  return len ? lengthReach(len) : -1;
}

/** What a character did with a reaction this round to move safely. */
export type StanceKind = 'disengage' | 'repose';
export interface Stance { kind: StanceKind; key: string }
export const STANCE_LABELS: Record<StanceKind, string> = { disengage: 'Disengaged', repose: 'Repose' };

/** The round a stance belongs to: it ends with the round. */
export const stanceKey = (b: BattleState | null | undefined) => (b ? `${b.startedAt ?? ''}:${b.turns?.round ?? b.round ?? 0}` : '');

export type OpportunityReason = 'enter' | 'leave';
export interface OpportunityTrigger {
  attackerId: string;
  targetId: string;
  reason: OpportunityReason;
  /** The range the attack is made at (where the mover was inside the attacker's reach). */
  at: Engagement;
  gap: number;
}

/** The squares a token passes through on a straight move (a drag on the map). */
function pathOf(from: { x: number; y: number }, to: { x: number; y: number }): { x: number; y: number }[] {
  const n = stepCost(from, to);
  if (n === 0) return [from];
  return Array.from({ length: n + 1 }, (_, i) => ({ x: Math.round(from.x + ((to.x - from.x) * i) / n), y: Math.round(from.y + ((to.y - from.y) * i) / n) }));
}

/** Who gets an opportunity attack on a token that moved from `from` to where it is in `after`. It can only happen
 * where the mover is in the attacker's best range (one of its weapon's own ranges), and it is made there:
 * - closing in: the mover comes closer and passes through the attacker's best range, when the attacker's weapon reaches
 *   further than the mover's; once per closing in (`engaged` holds the pairs already attacked, until the mover is out of
 *   reach again or the attacker reposes);
 * - running: the mover was in the attacker's best range on its way and ends out of its reach, unless it disengaged
 *   this round, or this is its Repose step back.
 * Only while combat runs; nobody who is down. */
export function opportunityTriggers(after: BattleState, moverId: string, from: { x: number; y: number }, lengthOf: (id: string) => WeaponLength | null, stance: Stance | undefined, engaged: ReadonlySet<string> = new Set()): OpportunityTrigger[] {
  if (after.combat === false) return [];
  const mover = after.tokens.find(t => t.id === moverId);
  if (!mover || mover.down) return [];
  const path = pathOf(from, mover);
  if (path.length < 2) return [];
  const key = stanceKey(after);
  const disengaged = stance?.key === key && stance.kind === 'disengage';
  const reposing = stance?.key === key && stance.kind === 'repose' && stepCost(from, mover) <= REPOSE_STEP;
  const myLen = lengthOf(moverId);
  const myReach = myLen ? lengthReach(myLen) : -1;
  const out: OpportunityTrigger[] = [];
  for (const foe of after.tokens) {
    if (foe.id === moverId || foe.down || sideOf(foe) === sideOf(mover)) continue;
    const len = lengthOf(foe.id);
    if (!len) continue;
    const reach = lengthReach(len);
    const best = GOOD_RANGES[len].map(r => ENGAGEMENTS.indexOf(r));
    const idx = path.map(p => rangeIndex(engagementBetween(foe, p)));
    // where on the way it was in the attacker's best range (the furthest such point: where the strike lands)
    const at = idx.reduce((k, i, n) => (best.includes(i) && (k < 0 || i > idx[k]) ? n : k), -1);
    if (at < 0) continue;
    const hit = { at: ENGAGEMENTS[idx[at]], gap: tokenGap(foe, path[at]) };
    const endOut = idx[idx.length - 1] > reach;
    if (endOut) {
      if (!disengaged && !reposing) out.push({ attackerId: foe.id, targetId: moverId, reason: 'leave', ...hit });
      continue;
    }
    const closer = tokenGap(foe, mover) < tokenGap(foe, from) || idx[idx.length - 1] < idx[0];
    if (closer && reach > myReach && !engaged.has(pairKey(foe.id, moverId))) out.push({ attackerId: foe.id, targetId: moverId, reason: 'enter', ...hit });
  }
  return out;
}

/** The pair (attacker, mover) for the closing-in rule: one opportunity attack per closing in. */
export const pairKey = (attackerId: string, moverId: string) => `${attackerId}>${moverId}`;

/** Every opportunity attack a move of the map gives (several tokens can move at once: a squad). */
export function opportunitiesForMove(before: BattleState, after: BattleState, lengthOf: (id: string) => WeaponLength | null, stanceOf: (id: string) => Stance | undefined, engaged: ReadonlySet<string> = new Set()): OpportunityTrigger[] {
  const was = new Map<string, BattleToken>(before.tokens.map(t => [t.id, t]));
  return after.tokens.flatMap(t => {
    const b = was.get(t.id);
    return b && (b.x !== t.x || b.y !== t.y) ? opportunityTriggers(after, t.id, b, lengthOf, stanceOf(t.id), engaged) : [];
  });
}

/** After a move, the closing-in pairs that end: a mover out of the attacker's reach again, or an attacker that reposed
 * (the mover has to come in again). */
export function releasedPairs(after: BattleState, engaged: ReadonlySet<string>, lengthOf: (id: string) => WeaponLength | null, reposed: ReadonlySet<string>): string[] {
  return [...engaged].filter(k => {
    const [a, m] = k.split('>');
    if (reposed.has(a)) return true;
    const ta = after.tokens.find(t => t.id === a), tm = after.tokens.find(t => t.id === m);
    const len = lengthOf(a);
    return !ta || !tm || !len || rangeIndex(engagementBetween(ta, tm)) > lengthReach(len);
  });
}

/** An opportunity attack someone may make, waiting on the screen that runs the attacker. */
export interface OpportunityOffer extends OpportunityTrigger {
  id: string;
  at_: number;
  /** The round it belongs to: it lapses when the round ends. */
  key: string;
}

export function parseOffer(raw: unknown): OpportunityOffer | null {
  const r = raw as Record<string, unknown> | null;
  if (!r || typeof r.id !== 'string' || typeof r.attackerId !== 'string' || typeof r.targetId !== 'string' || typeof r.key !== 'string') return null;
  if (r.reason !== 'enter' && r.reason !== 'leave') return null;
  if (!ENGAGEMENTS.includes(r.at as Engagement)) return null;
  return { id: r.id.slice(0, 40), attackerId: r.attackerId.slice(0, 80), targetId: r.targetId.slice(0, 80), reason: r.reason, at: r.at as Engagement,
    gap: typeof r.gap === 'number' && Number.isFinite(r.gap) ? Math.max(0, Math.min(500, r.gap)) : 0, at_: typeof r.at_ === 'number' ? r.at_ : Date.now(), key: r.key.slice(0, 80) };
}

export function parseStance(raw: unknown): { charId: string; stance: Stance } | null {
  const r = raw as Record<string, unknown> | null;
  if (!r || typeof r.charId !== 'string' || typeof r.key !== 'string' || (r.kind !== 'disengage' && r.kind !== 'repose')) return null;
  return { charId: r.charId.slice(0, 80), stance: { kind: r.kind, key: r.key.slice(0, 80) } };
}
