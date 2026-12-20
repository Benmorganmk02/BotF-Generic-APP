/** Opportunity attacks, Disengage and Repose on the battle map (Amdrick, 2026-12-20).
 * - Coming into engagement range (your weapon's reach) with an enemy whose weapon reaches further: it may make an
 *   opportunity attack.
 * - Running out of an enemy's reach without disengaging: it may make an opportunity attack.
 * - An opportunity attack costs the attacker a reaction and hits with advantage; the target defends normally.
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

/** The melee attacks a character can make an opportunity attack with (not blocked, with dice), longest reach first. */
export function opportunityOptions(c: Character | null): AttackOption[] {
  if (!c) return [];
  return attackOptions(c).filter(o => o.kind === 'melee' && !o.blocked && o.dice > 0 && o.length)
    .sort((a, b) => lengthReach(b.length!) - lengthReach(a.length!) || b.dice - a.dice);
}

/** How far a character reaches in melee: its longest melee weapon (first guess: the longest one it has, whatever is in
 * hand). -1 with no melee weapon (it can't make opportunity attacks). */
export function characterReach(c: Character | null): number {
  const o = opportunityOptions(c)[0];
  return o?.length ? lengthReach(o.length) : -1;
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

/** Who gets an opportunity attack on a token that moved from `from` to where it is in `after`:
 * - an enemy it came into engagement range with (its own weapon's reach), when that enemy reaches further (one each);
 * - an enemy whose reach it was in and left, unless it disengaged this round, or this is its Repose step back.
 * Only while combat runs; nobody who is down. */
export function opportunityTriggers(after: BattleState, moverId: string, from: { x: number; y: number }, reachOf: (id: string) => number, stance: Stance | undefined): OpportunityTrigger[] {
  if (after.combat === false) return [];
  const mover = after.tokens.find(t => t.id === moverId);
  if (!mover || mover.down) return [];
  const path = pathOf(from, mover);
  if (path.length < 2) return [];
  const key = stanceKey(after);
  const disengaged = stance?.key === key && stance.kind === 'disengage';
  const reposing = stance?.key === key && stance.kind === 'repose' && stepCost(from, mover) <= REPOSE_STEP;
  const myReach = reachOf(moverId);
  const out: OpportunityTrigger[] = [];
  for (const foe of after.tokens) {
    if (foe.id === moverId || foe.down || sideOf(foe) === sideOf(mover)) continue;
    const reach = reachOf(foe.id);
    if (reach < 0) continue;
    const idx = path.map(p => rangeIndex(engagementBetween(foe, p)));
    const inside = idx.map(i => i <= reach);
    const endIn = inside[inside.length - 1];
    if (!inside.some(Boolean)) continue;
    // it strikes where the mover is furthest off inside its reach: that is always one of its weapon's own ranges
    const best = idx.reduce((k, i, n) => (i <= reach && (k < 0 || i > idx[k]) ? n : k), -1);
    const hit = { at: ENGAGEMENTS[idx[best]], gap: tokenGap(foe, path[best]) };
    // running out of its reach (or through it) without disengaging
    if (!endIn && !disengaged && !reposing) {
      out.push({ attackerId: foe.id, targetId: moverId, reason: 'leave', ...hit });
      continue;
    }
    // coming into engagement range (the mover's own reach; without a melee weapon, the foe's) with a longer weapon:
    // a Repose step back makes the mover come in again
    const entry = myReach >= 0 ? myReach : reach;
    const engagedAt = idx.map(i => i <= entry);
    if (reach > myReach && !engagedAt[0] && engagedAt.some(Boolean)) out.push({ attackerId: foe.id, targetId: moverId, reason: 'enter', ...hit });
  }
  return out;
}

/** Every opportunity attack a move of the map gives (several tokens can move at once: a squad). */
export function opportunitiesForMove(before: BattleState, after: BattleState, reachOf: (id: string) => number, stanceOf: (id: string) => Stance | undefined): OpportunityTrigger[] {
  const was = new Map<string, BattleToken>(before.tokens.map(t => [t.id, t]));
  return after.tokens.flatMap(t => {
    const b = was.get(t.id);
    return b && (b.x !== t.x || b.y !== t.y) ? opportunityTriggers(after, t.id, b, reachOf, stanceOf(t.id)) : [];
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
