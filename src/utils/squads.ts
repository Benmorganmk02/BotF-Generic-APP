/** NPC squads on the campaign battle map: the GM groups several NPC tokens into one squad, so a group of troops can be
 * run together in a large battle. Everything a squad does goes through the normal rules (utils/combat.ts,
 * utils/turnOrder.ts): a squad is just a list of NPC tokens that share a turn, move together and attack together.
 *
 *  - Turn order: a squad takes ONE place in the turn order. Every member has the same initiative (the leader's), and
 *    the squad's place is held by its "front" member: the first member in the list who is still standing. Its
 *    declaration is the squad's declaration; when the front member goes down, the next one takes its place.
 *  - Moving: dragging any member moves the whole squad the same distance and direction (it keeps its formation),
 *    unless the GM switches "Move together" off for that squad.
 *  - Attacking: the member shown on the GM's screen picks the weapon and targets and rolls; every other standing member
 *    then makes the same attack with its own sheet (its own dice, weapon, ammo, action, range, penalties).
 *  - Taking damage: each member is still its own NPC with its own sheet, so a hit lands on the member it was aimed at.
 *
 * First guesses (not settled by the game yet) are marked "First guess". Nothing here is specific to one app, so this file
 * is the same in both apps. */
import type { BattleState, BattleToken } from './battle';
import { TOKEN_SIZE, moveToken } from './battle';

export interface Squad {
  id: string;
  /** The GM's name for the squad ("Bandits", "City guard"). Only the GM sees it. */
  name: string;
  /** Its members (NPC token ids), in order: the first one still standing leads it in the turn order. */
  members: string[];
  /** False: members move one at a time. Missing or true: dragging one moves the whole squad. */
  together?: boolean;
}

export const MAX_SQUADS = 20;
export const MAX_SQUAD_SIZE = 30;
export const newSquadId = () => `sq${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const squadsOf = (b: BattleState | null | undefined): Squad[] => b?.squads ?? [];

/** The squad a token is in, if any. */
export const squadOf = (b: BattleState | null | undefined, id: string): Squad | undefined => squadsOf(b).find(s => s.members.includes(id));

/** The squad's members that are on the map, in squad order. */
export const squadTokens = (b: BattleState | null | undefined, s: Squad): BattleToken[] =>
  s.members.map(id => b?.tokens.find(t => t.id === id)).filter((t): t is BattleToken => !!t);

/** Members on the map and still standing (not down). */
export const standingMembers = (b: BattleState | null | undefined, s: Squad): BattleToken[] => squadTokens(b, s).filter(t => !t.down);

/** The member that holds the squad's place in the turn order: the first one still standing. */
export const squadFront = (b: BattleState | null | undefined, s: Squad): BattleToken | undefined => standingMembers(b, s)[0];

/** The token whose place in the turn order this token uses: its squad's front member, or itself. */
export function slotOf(b: BattleState | null | undefined, id: string): string {
  const s = squadOf(b, id);
  return (s && squadFront(b, s)?.id) || id;
}

/** True for a squad member that is not its squad's front member: it has no place of its own in the turn order. */
export const isFollower = (b: BattleState | null | undefined, id: string): boolean => slotOf(b, id) !== id;

/** The other standing members of this token's squad (the ones that follow its lead in an attack). */
export function followersOf(b: BattleState | null | undefined, id: string): BattleToken[] {
  const s = squadOf(b, id);
  return s ? standingMembers(b, s).filter(t => t.id !== id) : [];
}

/** First guess: the squad uses its leader's initiative (the first member in the list that has one), so every member
 * shares it. A new member joining mid-combat takes the squad's number. */
function shareInitiative(b: BattleState): BattleState {
  const t = b.turns;
  if (!t) return b;
  const init = { ...t.init };
  let changed = false;
  for (const s of squadsOf(b)) {
    const front = squadFront(b, s)?.id;
    const lead = front && init[front] ? front : s.members.find(id => init[id]);
    if (!lead) continue;
    for (const id of s.members) {
      if (b.tokens.some(k => k.id === id) && (init[id]?.v !== init[lead].v || init[id]?.tb !== init[lead].tb)) { init[id] = init[lead]; changed = true; }
    }
  }
  return changed ? { ...b, turns: { ...t, init } } : b;
}
export { shareInitiative as shareSquadInitiative };

/** After a change to the squads: a squad whose front member changed hands its place in the turn order (whose step it
 * is, and its declaration) to the new front member. */
function carrySlots(prev: BattleState, next: BattleState): BattleState {
  const t = next.turns;
  if (!t) return next;
  let decl = t.decl ?? {}, currentId = t.currentId, changed = false;
  for (const s of squadsOf(next)) {
    const now = squadFront(next, s)?.id;
    // its members before the change too (one that just left still held the place)
    const was = squadsOf(prev).find(p => p.id === s.id)?.members ?? [];
    for (const id of [...new Set([...was, ...s.members])]) {
      const before = slotOf(prev, id);
      if (!now || before === now || before !== id) continue;
      // this member held the place before: the place moves to the new front
      if (decl[id] && !decl[now]) { decl = { ...decl, [now]: decl[id] }; delete decl[id]; changed = true; }
      if (currentId === id) { currentId = now; changed = true; }
    }
  }
  return changed ? { ...next, turns: { ...t, decl, currentId } } : next;
}

/** Groups NPC tokens into a new squad (anyone already in another squad leaves it). Needs at least 2 NPCs. */
export function makeSquad(b: BattleState, name: string, ids: string[]): BattleState {
  const members = [...new Set(ids)].filter(id => b.tokens.some(t => t.id === id && t.kind === 'npc')).slice(0, MAX_SQUAD_SIZE);
  if (members.length < 2 || squadsOf(b).length >= MAX_SQUADS) return b;
  const rest = squadsOf(b).map(s => ({ ...s, members: s.members.filter(id => !members.includes(id)) })).filter(s => s.members.length > 1);
  const n = rest.length + 1;
  return carrySlots(b, shareInitiative({ ...b, squads: [...rest, { id: newSquadId(), name: name.trim().slice(0, 40) || `Squad ${n}`, members }] }));
}

/** Adds an NPC token to a squad (leaving any other squad). */
export function joinSquad(b: BattleState, squadId: string, id: string): BattleState {
  if (!b.tokens.some(t => t.id === id && t.kind === 'npc')) return b;
  const squads = squadsOf(b).map(s => (s.id === squadId
    ? (s.members.includes(id) || s.members.length >= MAX_SQUAD_SIZE ? s : { ...s, members: [...s.members, id] })
    : { ...s, members: s.members.filter(k => k !== id) })).filter(s => s.id === squadId || s.members.length > 1);
  return carrySlots(b, shareInitiative({ ...b, squads }));
}

/** Takes a token out of its squad (it stays on the map and keeps its initiative). A squad left with one member ends. */
export function leaveSquad(b: BattleState, id: string): BattleState {
  if (!squadOf(b, id)) return b;
  return carrySlots(b, { ...b, squads: squadsOf(b).map(s => ({ ...s, members: s.members.filter(k => k !== id) })).filter(s => s.members.length > 1) });
}

/** Breaks a squad up: its members carry on as single NPCs (each keeps the squad's initiative). */
export const disbandSquad = (b: BattleState, squadId: string): BattleState => ({ ...b, squads: squadsOf(b).filter(s => s.id !== squadId) });

export const renameSquad = (b: BattleState, squadId: string, name: string): BattleState => ({
  ...b, squads: squadsOf(b).map(s => (s.id === squadId ? { ...s, name: name.trim().slice(0, 40) || s.name } : s)),
});
export const setSquadTogether = (b: BattleState, squadId: string, together: boolean): BattleState => ({
  ...b, squads: squadsOf(b).map(s => (s.id === squadId ? { ...s, together: together ? undefined : false } : s)),
});
/** Puts a member first in the list, so it leads the squad (its place in the turn order). */
export const setSquadLeader = (b: BattleState, id: string): BattleState => carrySlots(b, {
  ...b, squads: squadsOf(b).map(s => (s.members.includes(id) ? { ...s, members: [id, ...s.members.filter(k => k !== id)] } : s)),
});

/** The tokens that move when this one is dragged: its whole squad (the standing members) when it moves together. */
export function movesWith(b: BattleState | null | undefined, id: string): string[] {
  const s = squadOf(b, id);
  if (!s || s.together === false) return [id];
  const standing = standingMembers(b, s).map(t => t.id);
  return standing.includes(id) ? standing : [id];
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** Where every member of the moving group ends up when `id` goes to (x, y): each moves the same distance and direction,
 * kept on the map. The walking each one uses is counted on its own token, like any move. */
export function squadDestinations(b: BattleState, id: string, x: number, y: number): { id: string; x: number; y: number }[] {
  const lead = b.tokens.find(t => t.id === id);
  if (!lead) return [];
  const dx = Math.round(x) - lead.x, dy = Math.round(y) - lead.y;
  return movesWith(b, id).map(mid => {
    const t = b.tokens.find(k => k.id === mid)!;
    return { id: mid, x: clamp(t.x + dx, 0, b.cols - TOKEN_SIZE), y: clamp(t.y + dy, 0, b.rows - TOKEN_SIZE) };
  });
}

/** The GM moves a token: with "Move together" its whole squad moves the same way (each member's walking is counted). */
export function moveGroup(b: BattleState, id: string, x: number, y: number): BattleState {
  return squadDestinations(b, id, x, y).reduce((acc, d) => moveToken(acc, d.id, d.x, d.y), b);
}

/** A planned (declared) move of one member, turned into the same move for the squad's front member (the plan the
 * squad declares). */
export function planForSlot(b: BattleState, id: string, x: number, y: number): { id: string; x: number; y: number } {
  const slot = slotOf(b, id);
  if (slot === id) return { id, x, y };
  const me = b.tokens.find(t => t.id === id), front = b.tokens.find(t => t.id === slot);
  if (!me || !front) return { id, x, y };
  return { id: slot, x: clamp(front.x + (x - me.x), 0, b.cols - TOKEN_SIZE), y: clamp(front.y + (y - me.y), 0, b.rows - TOKEN_SIZE) };
}

/** The name of a squad's place in the turn order. The GM sees the squad's name; a player sees the front member's
 * name (Enemy 3) and how many are in the squad. */
export function squadLabel(b: BattleState | null | undefined, id: string, nameOf: (id: string) => string, isGM: boolean): string | undefined {
  const s = squadOf(b, id);
  if (!s) return undefined;
  const n = standingMembers(b, s).length;
  return isGM ? `${s.name} (${n})` : `${nameOf(slotOf(b, id))} and squad (${n})`;
}

/** Reads stored squads, keeping only members that are NPC tokens on the map and squads of 2 or more. */
export function parseSquads(raw: unknown, tokens: BattleToken[]): Squad[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const npc = new Set(tokens.filter(t => t.kind === 'npc').map(t => t.id));
  const seen = new Set<string>();
  const out: Squad[] = [];
  for (const s of raw) {
    if (!s || typeof s.id !== 'string' || !Array.isArray(s.members)) continue;
    const members = (s.members as unknown[]).filter((m): m is string => typeof m === 'string' && npc.has(m) && !seen.has(m)).slice(0, MAX_SQUAD_SIZE);
    if (members.length < 2) continue;
    members.forEach(m => seen.add(m));
    out.push({ id: s.id, name: typeof s.name === 'string' && s.name.trim() ? s.name.slice(0, 40) : 'Squad', members, ...(s.together === false ? { together: false } : {}) });
  }
  return out.slice(0, MAX_SQUADS);
}
