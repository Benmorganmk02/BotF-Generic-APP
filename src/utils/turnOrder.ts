/** The turn order for a combat on the campaign battle map. Each round has two phases:
 *  1. Declare: the LOWEST initiative declares first and the highest declares last, so the quick can react to the slow.
 *  2. Act: the HIGHEST initiative goes first and the lowest goes last.
 * Then a new round starts with Declare again. The GM runs it; it is saved in the battle state, so everyone sees it. */
import type { BattleState, BattleToken } from './battle';

export type TurnPhase = 'declare' | 'act';
export interface Initiative { /** The initiative number (rolled successes, or typed in by the GM). */ v: number; /** Breaks a tie (higher goes first); random when rolled. */ tb: number }
export interface TurnState {
  round: number;
  phase: TurnPhase;
  /** The character whose step it is (a token id). */
  currentId?: string;
  /** Initiative per token id. A token on the map without one is not in the order yet. */
  init: Record<string, Initiative>;
}

/** Everyone in the order, highest initiative first (the Act order). */
export function actOrder(b: BattleState): BattleToken[] {
  const init = b.turns?.init ?? {};
  return b.tokens.filter(t => init[t.id]).sort((a, c) => {
    const x = init[a.id], y = init[c.id];
    return y.v - x.v || y.tb - x.tb || a.name.localeCompare(c.name);
  });
}
/** The order for a phase: Declare is the Act order backwards (lowest first). */
export const phaseOrder = (b: BattleState, phase: TurnPhase): BattleToken[] => (phase === 'act' ? actOrder(b) : [...actOrder(b)].reverse());
/** Tokens on the map that have no initiative yet. */
export const missingInitiative = (b: BattleState): BattleToken[] => b.tokens.filter(t => !b.turns?.init[t.id]);

/** Sets initiative for some tokens (keeping the rest). Starts the order at round 1, Declare, if it was not running. */
export function setInitiative(b: BattleState, values: Record<string, Initiative>): BattleState {
  const prev = b.turns;
  const next: BattleState = { ...b, turns: { round: prev?.round ?? 1, phase: prev?.phase ?? 'declare', currentId: prev?.currentId, init: { ...(prev?.init ?? {}), ...values } } };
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
  const fresh: BattleState = { ...b, tokens: b.tokens.map(k => ({ ...k, moved: 0 })) };
  return { ...fresh, turns: { ...t, round: t.round + 1, phase: 'declare', currentId: phaseOrder(b, 'declare')[0]?.id } };
}

/** Goes back one step (the GM pressed Next by mistake). Does not go back past the start of the round. */
export function prevStep(b: BattleState): BattleState {
  const t = b.turns;
  if (!t) return b;
  const order = phaseOrder(b, t.phase);
  const i = order.findIndex(k => k.id === t.currentId);
  if (i > 0) return { ...b, turns: { ...t, currentId: order[i - 1].id } };
  if (t.phase === 'act') { const d = phaseOrder(b, 'declare'); return { ...b, turns: { ...t, phase: 'declare', currentId: d[d.length - 1]?.id } }; }
  return b;
}

/** Takes a token out of the order (it stays on the map). */
export function dropFromOrder(b: BattleState, id: string): BattleState {
  const t = b.turns;
  if (!t?.init[id]) return b;
  let next = b;
  if (t.currentId === id) next = nextStep(b);
  const init = { ...(next.turns?.init ?? {}) };
  delete init[id];
  const after: BattleState = { ...next, turns: { ...next.turns!, init } };
  if (after.turns!.currentId === id) after.turns!.currentId = phaseOrder(after, after.turns!.phase)[0]?.id;
  return after;
}

/** A key that changes each time a character's Act step begins (used to start that character's turn on its card). */
export const actSignal = (b: BattleState | null, id: string): string | undefined =>
  b?.turns && b.turns.phase === 'act' && b.turns.currentId === id ? `${b.startedAt ?? ''}:${b.turns.round}` : undefined;

export function parseTurns(raw: unknown): TurnState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const t = raw as Partial<TurnState>;
  if (typeof t.round !== 'number' || (t.phase !== 'declare' && t.phase !== 'act') || !t.init || typeof t.init !== 'object') return undefined;
  const init: Record<string, Initiative> = {};
  for (const [id, v] of Object.entries(t.init as Record<string, unknown>)) {
    const x = v as Partial<Initiative>;
    if (x && typeof x.v === 'number') init[id] = { v: x.v, tb: typeof x.tb === 'number' ? x.tb : 0 };
  }
  return { round: Math.max(1, Math.floor(t.round)), phase: t.phase, currentId: typeof t.currentId === 'string' ? t.currentId : undefined, init };
}
