/** Casting a Spell Builder spell on the campaign battle map: who counts as an enemy or an ally of the caster, and the
 * cast that is sent to everyone in the campaign so they see the spell go off. */
import type { BattleState } from './battle';
import { TOKEN_SIZE } from './battle';
import { spellArea, tokenCenter, pointInToken, clamp } from './spellGeometry';
import type { Point, SpellShape, Token, SpellArea } from './spellGeometry';

/** The two sides on the map: the players with their friendly NPCs, and the hostile NPCs. */
const side = (t: { kind: 'pc' | 'npc'; hostile?: boolean }) => (t.kind === 'npc' && t.hostile ? 'foe' : 'party');

/** The map's tokens as the spell geometry sees them, from the caster's point of view: the caster, the other side's
 * tokens as enemies (Chain only jumps between these), and the caster's own side as allies. Null when the caster is
 * not on the map. */
export function spellTokens(b: BattleState, casterId: string): { caster: Token; tokens: Token[] } | null {
  const me = b.tokens.find(t => t.id === casterId);
  if (!me) return null;
  const mine = side(me);
  return {
    caster: { id: me.id, kind: 'caster', x: me.x, y: me.y },
    tokens: b.tokens.filter(t => t.id !== casterId && !t.down).map(t => ({ id: t.id, kind: side(t) === mine ? 'ally' : 'enemy', x: t.x, y: t.y })),
  };
}

/** Who a Shield spell protects: an area shield covers the caster's side inside it (the caster too, if inside); a
 * plain one goes on the ally it is aimed at, or on the caster when aimed at itself. */
export function shieldRecipients(b: BattleState, casterId: string, area: SpellArea, aim: Point): string[] {
  const st = spellTokens(b, casterId);
  if (!st) return [];
  const allies = new Set(st.tokens.filter(t => t.kind === 'ally').map(t => t.id));
  const shaped = area.areas.length > 0 || area.followSquares.size > 0;
  if (!shaped) {
    if (area.primary) return allies.has(area.primary.id) ? [area.primary.id] : [];
    return pointInToken(aim, st.caster) ? [casterId] : [];
  }
  const out = [...area.hitIds].filter(id => allies.has(id));
  if (area.casterInArea) out.push(casterId);
  return out;
}

/** Where the crosshair starts when a spell is first aimed: on the nearest enemy, or a few metres in front of the caster. */
export function startingAim(b: BattleState, casterId: string): Point {
  const st = spellTokens(b, casterId);
  if (!st) return { x: b.cols / 2, y: b.rows / 2 };
  const c = tokenCenter(st.caster);
  const enemies = st.tokens.filter(t => t.kind === 'enemy').map(tokenCenter);
  enemies.sort((p, q) => Math.hypot(p.x - c.x, p.y - c.y) - Math.hypot(q.x - c.x, q.y - c.y));
  if (enemies[0]) return enemies[0];
  return { x: clamp(c.x + (c.x < b.cols / 2 ? 6 : -6), 0, b.cols), y: c.y };
}

/** The spell's area on this map, aimed at `aim`, cast from the caster's token (or from `from`, where a cast was sent from). */
export function battleSpellArea(b: BattleState, casterId: string, shape: SpellShape, aim: Point, hops: Array<string | undefined>, from?: Point): SpellArea | null {
  const st = spellTokens(b, casterId);
  if (!st && !from) return null;
  const caster: Token = from ? { id: casterId, kind: 'caster', x: from.x, y: from.y } : st!.caster;
  return spellArea(shape, caster, aim, st?.tokens ?? [], hops, { w: b.cols, h: b.rows });
}

/** The token whose square a point falls on (used when a Chain jump marker is dropped). */
export const tokenAt = (b: BattleState, p: Point) => b.tokens.find(t => pointInToken(p, t));

/** A spell someone cast on the map: sent over Realtime to everyone in the campaign (nothing is saved). */
export interface SpellCast {
  id: string;
  senderId: string;
  casterId: string;
  /** Where the caster stood when they cast, and where they aimed. */
  from: Point;
  aim: Point;
  hops: Array<string | undefined>;
  shape: SpellShape;
  /** The tokens it hit (ids), and how much it did to each: damage, or HP healed. */
  hitIds: string[];
  amount: number;
  /** The spell's name with its shapes ("Fire Bolt + Blast"). */
  label: string;
}

const num = (v: unknown, lo: number, hi: number, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : d);
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const MAX_MAP = 200;

/** Reads a cast sent by someone else, ignoring anything that is not one. */
export function parseSpellCast(raw: unknown): SpellCast | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const s = (r.shape ?? {}) as Record<string, unknown>;
  const pt = (v: unknown): Point | null => {
    const p = v as Record<string, unknown> | null;
    return p && typeof p.x === 'number' && typeof p.y === 'number' && Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: clamp(p.x, -TOKEN_SIZE, MAX_MAP), y: clamp(p.y, -TOKEN_SIZE, MAX_MAP) } : null;
  };
  const from = pt(r.from), aim = pt(r.aim);
  if (typeof r.id !== 'string' || typeof r.casterId !== 'string' || !from || !aim) return null;
  const follow = s.followShape === 'blast' || s.followShape === 'cone' ? s.followShape : null;
  return {
    id: r.id.slice(0, 40), senderId: str(r.senderId, 80), casterId: r.casterId.slice(0, 80), from, aim,
    hops: Array.isArray(r.hops) ? r.hops.slice(0, 40).map(h => (typeof h === 'string' ? h.slice(0, 80) : undefined)) : [],
    shape: {
      boltName: str(s.boltName, 40) || 'Spell', element: str(s.element, 20), isHealing: !!s.isHealing, ...(s.isShield ? { isShield: true } : {}),
      blastMana: num(s.blastMana, 0, 30), waveConeMana: num(s.waveConeMana, 0, 30), chainMana: num(s.chainMana, 0, 15),
      followShape: follow, followCount: num(s.followCount, 0, 40), followSize: num(s.followSize, 0, 5),
    },
    hitIds: Array.isArray(r.hitIds) ? r.hitIds.filter((h): h is string => typeof h === 'string').slice(0, 100) : [],
    amount: num(r.amount, 0, 100000),
    label: str(r.label, 120) || 'a spell',
  };
}
