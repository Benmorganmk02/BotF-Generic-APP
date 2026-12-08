/** The turn order for a combat on the campaign battle map. Each round has three phases (the third: anyone with walking
 * left can still move before the round ends). The first two:
 *  1. Declare: the LOWEST initiative declares first and the highest declares last, so the quick can react to the slow.
 *  2. Act: the HIGHEST initiative goes first and the lowest goes last.
 * Then a new round starts with Declare again. The GM runs it; it is saved in the battle state, so everyone sees it. */
import type { BattleState, BattleToken } from './battle';
import { isFollower, slotOf, squadOf, squadFront, standingMembers, shareSquadInitiative } from './squads';

export type TurnPhase = 'declare' | 'act' | 'move';
export interface Initiative { /** The initiative number (rolled successes, or typed in by the GM). */ v: number; /** Breaks a tie (higher goes first); random when rolled. */ tb: number }
/** What a character says it will do this round, in the Declare phase. */
export type DeclKind = 'attack' | 'spell' | 'move' | 'defend' | 'other';
export const DECL_KINDS: { key: DeclKind; label: string }[] = [
  { key: 'attack', label: 'Attack' }, { key: 'spell', label: 'Cast a spell' }, { key: 'move', label: 'Move' }, { key: 'defend', label: 'Defend / hold' }, { key: 'other', label: 'Something else' },
];
export interface Declaration {
  kind: DeclKind;
  /** For an attack: the attack's key on the character (its weapon) and its name. */
  attack?: string; attackName?: string;
  /** Who it is aimed at (token ids). Several targets on an attack bring in the multi-target rule. */
  targets: string[];
  /** Anything else, in the player's words. */
  note: string;
  /** Where it plans to move (the token's top-left square), dragged on the map while declaring. */
  move?: { x: number; y: number };
  at: number;
}
export const MAX_NOTE = 200;

export interface TurnState {
  round: number;
  phase: TurnPhase;
  /** The character whose step it is (a token id). */
  currentId?: string;
  /** Initiative per token id. A token on the map without one is not in the order yet. */
  init: Record<string, Initiative>;
  /** This round's declarations, by token id. Cleared when a new round starts. */
  decl?: Record<string, Declaration>;
}

/** Everyone in the order, highest initiative first (the Act order). A squad has one place, held by its front member. */
export function actOrder(b: BattleState): BattleToken[] {
  const init = b.turns?.init ?? {};
  return b.tokens.filter(t => init[t.id] && !t.down && !isFollower(b, t.id)).sort((a, c) => {
    const x = init[a.id], y = init[c.id];
    return y.v - x.v || y.tb - x.tb || a.name.localeCompare(c.name);
  });
}
/** The order for a phase: Declare is the Act order backwards (lowest first). */
export const phaseOrder = (b: BattleState, phase: TurnPhase): BattleToken[] => (phase === 'declare' ? [...actOrder(b)].reverse() : actOrder(b));
/** Tokens on the map that have no initiative yet. */
export const missingInitiative = (b: BattleState): BattleToken[] => b.tokens.filter(t => !t.down && !b.turns?.init[t.id] && !isFollower(b, t.id));

/** Sets initiative for some tokens (keeping the rest). Starts the order at round 1, Declare, if it was not running. */
export function setInitiative(b: BattleState, values: Record<string, Initiative>): BattleState {
  const prev = b.turns;
  // a squad shares one initiative: a number given to one member goes to all of them
  const spread: Record<string, Initiative> = { ...values };
  for (const [id, v] of Object.entries(values)) {
    const s = squadOf(b, id);
    if (!s) continue;
    // several members rolled at once (Reroll all): the squad's leader's roll counts
    const slot = slotOf(b, id);
    if (id !== slot && values[slot]) continue;
    for (const m of s.members) spread[m] = v;
  }
  const next: BattleState = shareSquadInitiative({ ...b, turns: { round: prev?.round ?? 1, phase: prev?.phase ?? 'declare', currentId: prev?.currentId, init: { ...(prev?.init ?? {}), ...spread } } });
  if (!next.turns!.currentId || !next.tokens.some(t => t.id === next.turns!.currentId)) next.turns!.currentId = phaseOrder(next, next.turns!.phase)[0]?.id;
  return next;
}

/** Moves to the next step: through Declare (lowest first), then Act (highest first), then a new round. A new round
 * gives every token its walking speed back. */
export function nextStep(b: BattleState): BattleState {
  const t = b.turns;
  if (!t) return b;
  const order = phaseOrder(b, t.phase);
  if (!order.length) return b;
  const i = order.findIndex(k => k.id === t.currentId);
  if (i >= 0 && i < order.length - 1) return { ...b, turns: { ...t, currentId: order[i + 1].id } };
  if (t.phase === 'declare') return { ...b, turns: { ...t, phase: 'act', currentId: phaseOrder(b, 'act')[0]?.id } };
  // after the last one acts: anyone with walking left can still move before the round is over
  if (t.phase === 'act') return { ...b, turns: { ...t, phase: 'move', currentId: undefined } };
  // a new round: walking comes back, and Shield spells (they last one round) are gone
  const fresh: BattleState = { ...b, tokens: b.tokens.map(k => ({ ...k, moved: 0, shield: undefined })) };
  return { ...fresh, turns: { ...t, round: t.round + 1, phase: 'declare', currentId: phaseOrder(b, 'declare')[0]?.id, decl: {} } };
}

/** Goes back one step (the GM pressed Next by mistake). Does not go back past the start of the round. */
export function prevStep(b: BattleState): BattleState {
  const t = b.turns;
  if (!t) return b;
  if (t.phase === 'move') { const a = phaseOrder(b, 'act'); return { ...b, turns: { ...t, phase: 'act', currentId: a[a.length - 1]?.id } }; }
  const order = phaseOrder(b, t.phase);
  const i = order.findIndex(k => k.id === t.currentId);
  if (i > 0) return { ...b, turns: { ...t, currentId: order[i - 1].id } };
  if (t.phase === 'act') { const d = phaseOrder(b, 'declare'); return { ...b, turns: { ...t, phase: 'declare', currentId: d[d.length - 1]?.id } }; }
  return b;
}

/** A character at 0 health is down: out of active play (skipped in the order, not a target), greyed out on the map.
 * It keeps its initiative, so bringing it back puts it in its old place. */
export function setDown(b: BattleState, id: string, down: boolean): BattleState {
  const tok = b.tokens.find(t => t.id === id);
  if (!tok || !!tok.down === down) return b;
  // a squad's front member going down hands the squad's place (and its declaration) to the next member standing
  const squad = squadOf(b, id);
  const oldFront = squad ? squadFront(b, squad)?.id : undefined;
  const heir = down && squad && oldFront === id ? standingMembers(b, squad).find(t => t.id !== id) : undefined;
  // a character going down on its own step hands the step on first
  const before = down && b.turns?.currentId === id && !heir ? nextStep(b) : b;
  const next: BattleState = { ...before, tokens: before.tokens.map(t => (t.id === id ? { ...t, down: down || undefined, ...(down ? { shield: undefined } : {}) } : t)) };
  const newFront = squad ? squadFront(next, squad)?.id : undefined;
  if (next.turns && oldFront && newFront && oldFront !== newFront) {
    const decl = { ...(next.turns.decl ?? {}) };
    if (decl[oldFront]) { decl[newFront] = decl[oldFront]; delete decl[oldFront]; }
    next.turns = { ...next.turns, decl, currentId: next.turns.currentId === oldFront ? newFront : next.turns.currentId };
  }
  if (next.turns && next.turns.currentId === id && down) next.turns = { ...next.turns, currentId: phaseOrder(next, next.turns.phase)[0]?.id };
  if (next.turns && !down && next.turns.phase !== 'move' && !next.turns.currentId) next.turns = { ...next.turns, currentId: phaseOrder(next, next.turns.phase)[0]?.id };
  return next;
}

/** Takes a token out of the order (it stays on the map). */
export function dropFromOrder(b: BattleState, id: string): BattleState {
  const t = b.turns;
  if (!t?.init[id]) return b;
  // a squad leaves the order all together
  const ids = squadOf(b, id)?.members ?? [id];
  let next = b;
  if (t.currentId && ids.includes(t.currentId)) next = nextStep(b);
  const init = { ...(next.turns?.init ?? {}) };
  for (const k of ids) delete init[k];
  const after: BattleState = { ...next, turns: { ...next.turns!, init } };
  if (after.turns!.currentId && ids.includes(after.turns!.currentId)) after.turns!.currentId = phaseOrder(after, after.turns!.phase)[0]?.id;
  return after;
}

/** A key that changes each time a new round starts for a character in the order: every character's actions,
 * reactions and walking are refilled together then (round 1 starts its combat). */
export const roundSignal = (b: BattleState | null, id: string): string | undefined => {
  if (!b?.active || b.combat === false) return undefined;
  if (b.turns) return b.turns.init[id] ? `${b.startedAt ?? ''}:${b.turns.round}` : undefined;
  // no turn order: the map's New round button counts the rounds for everyone on the map
  return b.round && b.tokens.some(t => t.id === id) ? `${b.startedAt ?? ''}:free${b.round}` : undefined;
};

/** The next round right away (the map's New round button): with a turn order, it goes to the next round's Declare
 * phase; without one, it counts a round. Either way everyone's walking, actions and reactions come back. */
export function newRound(b: BattleState): BattleState {
  const fresh: BattleState = { ...b, tokens: b.tokens.map(k => ({ ...k, moved: 0, shield: undefined })) };
  if (!b.turns) return { ...fresh, round: (b.round ?? 0) + 1 };
  return { ...fresh, turns: { ...b.turns, round: b.turns.round + 1, phase: 'declare', currentId: phaseOrder(b, 'declare')[0]?.id, decl: {} } };
}

/** A key that changes each time a character's Act step begins (used to start that character's turn on its card). */
export const actSignal = (b: BattleState | null, id: string): string | undefined =>
  b?.turns && b.turns.phase === 'act' && b.turns.currentId === slotOf(b, id) ? `${b.startedAt ?? ''}:${b.turns.round}` : undefined;

/** Who declared a melee attack on this character this round. Being attacked in melee by several opponents makes a
 * character count all of them as targets (the multi-target rule and its effects), even though its own attack only
 * lands on the ones it chose. That is why declaring later is better. */
export function meleeAttackersOf(b: BattleState | null, id: string): string[] {
  const decl = b?.combat !== false ? b?.turns?.decl : undefined;
  if (!decl) return [];
  const out = Object.entries(decl).filter(([who, d]) => who !== id && d.kind === 'attack' && d.attack?.startsWith('melee:') && d.targets.includes(id)
    && b!.tokens.some(t => t.id === who && !t.down)).map(([who]) => who);
  // a squad's declaration is every standing member's: all of them count as coming at this character (first guess)
  return [...new Set(out.flatMap(who => { const s = squadOf(b, who); return s ? standingMembers(b, s).map(t => t.id) : [who]; }))].filter(k => k !== id);
}
/** Everyone a character counts as fighting: who it targets, plus everyone attacking it in melee. */
export const engagedWith = (b: BattleState | null, id: string, targets: string[]): string[] => [...new Set([...targets, ...meleeAttackersOf(b, id)])];

/** Records a character's declaration. If it was that character's step to declare, the order moves on to the next one. */
export function declare(b: BattleState, charId: string, d: Declaration): BattleState {
  const t = b.turns;
  if (!t) return b;
  // a squad member declares for the whole squad (its place in the order)
  const id = slotOf(b, charId);
  const next: BattleState = { ...b, turns: { ...t, decl: { ...(t.decl ?? {}), [id]: d } } };
  return t.phase === 'declare' && t.currentId === id ? nextStep(next) : next;
}

/** Reads a declaration sent over the network, or stored. */
export function parseDeclaration(raw: unknown): Declaration | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const d = raw as Partial<Declaration>;
  if (!DECL_KINDS.some(k => k.key === d.kind)) return undefined;
  return {
    kind: d.kind as DeclKind,
    attack: typeof d.attack === 'string' ? d.attack.slice(0, 80) : undefined,
    attackName: typeof d.attackName === 'string' ? d.attackName.slice(0, 80) : undefined,
    targets: Array.isArray(d.targets) ? d.targets.filter((x): x is string => typeof x === 'string').slice(0, 30) : [],
    note: typeof d.note === 'string' ? d.note.slice(0, MAX_NOTE) : '',
    move: d.move && typeof d.move.x === 'number' && typeof d.move.y === 'number' ? { x: Math.round(d.move.x), y: Math.round(d.move.y) } : undefined,
    at: typeof d.at === 'number' ? d.at : Date.now(),
  };
}

export function parseTurns(raw: unknown): TurnState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const t = raw as Partial<TurnState>;
  if (typeof t.round !== 'number' || (t.phase !== 'declare' && t.phase !== 'act' && t.phase !== 'move') || !t.init || typeof t.init !== 'object') return undefined;
  const init: Record<string, Initiative> = {};
  for (const [id, v] of Object.entries(t.init as Record<string, unknown>)) {
    const x = v as Partial<Initiative>;
    if (x && typeof x.v === 'number') init[id] = { v: x.v, tb: typeof x.tb === 'number' ? x.tb : 0 };
  }
  const decl: Record<string, Declaration> = {};
  if (t.decl && typeof t.decl === 'object') for (const [id, v] of Object.entries(t.decl as Record<string, unknown>)) { const d = parseDeclaration(v); if (d) decl[id] = d; }
  return { round: Math.max(1, Math.floor(t.round)), phase: t.phase, currentId: typeof t.currentId === 'string' ? t.currentId : undefined, init, decl };
}
