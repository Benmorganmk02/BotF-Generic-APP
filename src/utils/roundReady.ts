import type { BattleState } from './battle';

/** Ready for the next round: every player with a character on the battle map presses Ready before the next round
 * starts (the GM can still start it anyway). Readiness belongs to the round it was given in, so a new round clears it. */

/** The round the readiness counts for: the turn order's round, or the map's New round count without one. */
export function roundReadyKey(b: BattleState | null | undefined): string {
  if (!b?.active || b.combat === false) return '';
  return b.turns ? `${b.startedAt ?? ''}:${b.turns.round}` : `${b.startedAt ?? ''}:free${b.round ?? 0}`;
}

/** The players who have to be ready: the owners of player characters on the map that are not down (the GM is not one). */
export function playersToReady(b: BattleState | null | undefined, gmId?: string): { id: string; names: string[] }[] {
  const out = new Map<string, string[]>();
  for (const t of b?.tokens ?? []) {
    if (t.kind !== 'pc' || !t.owner || t.down || t.owner === gmId) continue;
    out.set(t.owner, [...(out.get(t.owner) ?? []), t.name]);
  }
  return [...out].map(([id, names]) => ({ id, names }));
}

/** Who is ready for the round that is running now. */
export function readyIds(b: BattleState | null | undefined): string[] {
  const k = roundReadyKey(b);
  return k && b?.ready?.key === k ? b.ready.ids : [];
}

/** The players still to press Ready. */
export function notReady(b: BattleState | null | undefined, gmId?: string) {
  const ready = new Set(readyIds(b));
  return playersToReady(b, gmId).filter(p => !ready.has(p.id));
}

/** A player says they are ready (or not ready after all) for the next round. */
export function setReady(b: BattleState, userId: string, ready: boolean): BattleState {
  const key = roundReadyKey(b);
  if (!key) return b;
  const ids = readyIds(b).filter(id => id !== userId);
  return { ...b, ready: { key, ids: ready ? [...ids, userId] : ids } };
}
