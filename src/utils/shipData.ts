import type { Ship, ShipHit, ShipMapPos, ShipAttrKey, ShipSkillKey, ShipSizeKey, ShipStation, CrewRef, ModuleSize, ModuleSlot, ShipModule, SlotOp, PowerSystem } from '../types/ship';
import { RP_SYSTEM, MODULE_MAX_POINTS, SHIP_ATTR_KEYS, SHIP_SKILL_KEYS, SHIP_SKILLS, SHIP_SKILL_STATION, MODULE_LINKS, MODULE_SIZES, moduleSizeIndex, moduleSizeInfo, getShipSize } from '../types/ship';
import type { Character, SkillKey } from '../types/character';
import { SKILL_TO_ATTR, SKILL_LABELS } from '../types/character';
import { calcCostToLevel, getStatChangeCost, effAttr, effSkill, getProfDice } from './mechanics';
import { getLocalCharacter } from './storage';

export function genShipId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substring(2, 9);
}

/** PLACEHOLDER: the pools a ship gets when point limits are switched on (ships are built free for now, and the ship's
 * level gives no points). */
export const SHIP_POINTS = { attrBase: 6, skillBase: 12 };
/** PLACEHOLDER: reactor points a ship generates each turn before its Reactor attribute is added. */
export const REACTOR_BASE = 3;

export const MAX_SHIP_ATTR = 8, MIN_SHIP_ATTR = -3;
export const MAX_SHIP_SKILL = 5, MIN_SHIP_SKILL = -3;

export function createDefaultShip(name = 'New Ship', shipClass = '', owner = '', size: ShipSizeKey = 'medium', length = 10): Ship {
  const zeroAttr = Object.fromEntries(SHIP_ATTR_KEYS.map(k => [k, 0])) as Record<ShipAttrKey, number>;
  const zeroSkill = Object.fromEntries(SHIP_SKILL_KEYS.map(k => [k, 0])) as Record<ShipSkillKey, number>;
  return {
    id: genShipId(), name, shipClass, size, length, model: '', owner, captain: '', crew: '',
    level: 1, freeBuild: true, stations: {}, operatorBonus: {}, modules: [], extraSlots: [], slotOps: [],
    attributes: { ...zeroAttr }, skills: { ...zeroSkill },
    modifiers: { attributes: { ...zeroAttr }, skills: { ...zeroSkill } },
    bonusPoints: { attribute: 0, skill: 0 },
    hull: {}, structure: {}, shields: {},
    power: { weapons: 0, shields: 0, propulsion: 0 },
    notes: '', createdAt: new Date().toISOString(),
  };
}

/** Fills in anything an older saved ship is missing. */
export function normalizeShip(s: Ship): Ship {
  const d = createDefaultShip();
  return {
    ...d, ...s,
    size: getShipSize(s.size).key,
    stations: { ...(s.stations ?? {}) }, operatorBonus: { ...(s.operatorBonus ?? {}) },
    modules: (s.modules ?? []).map(m => ({ ...m, effects: m.effects ?? [], notes: m.notes ?? '', options: m.options ?? {}, custom: m.custom ?? [], rp: Math.max(0, Math.round(Number(m.rp) || 0)), size: MODULE_SIZES.some(z => z.key === m.size) ? m.size : 'tiny' })),
    extraSlots: (s.extraSlots ?? []).filter(x => MODULE_SIZES.some(z => z.key === x.size)),
    // (older saves kept only merges, in slotMerges)
    slotOps: ((s.slotOps ?? ((s as unknown as { slotMerges?: { id: string; size: ModuleSize; consumed: string[] }[] }).slotMerges ?? []).map(m => ({ kind: 'merge' as const, ...m }))) as SlotOp[])
      .filter(o => MODULE_SIZES.some(z => z.key === o.size) && (o.kind === 'merge' ? Array.isArray(o.consumed) : typeof o.source === 'string' && o.count > 0)),
    length: typeof s.length === 'number' && s.length > 0 ? s.length : d.length,
    attributes: { ...d.attributes, ...s.attributes },
    skills: { ...d.skills, ...s.skills },
    modifiers: { attributes: { ...d.modifiers.attributes, ...s.modifiers?.attributes }, skills: { ...d.modifiers.skills, ...s.modifiers?.skills } },
    bonusPoints: { ...d.bonusPoints, ...s.bonusPoints },
    hull: { current: typeof s.hull?.current === 'number' ? s.hull.current : undefined },
    structure: { current: typeof s.structure?.current === 'number' ? s.structure.current : undefined },
    shields: { current: typeof s.shields?.current === 'number' ? s.shields.current : undefined },
    power: { ...d.power, ...s.power },
  };
}

/** What the modules add to one attribute or skill. */
export function moduleBonus(s: Ship, stat: ShipAttrKey | ShipSkillKey): number {
  let n = 0;
  for (const m of s.modules ?? []) for (const e of m.effects ?? []) if (e.stat === stat) n += e.value;
  return n;
}
export const effShipAttr = (s: Ship, k: ShipAttrKey) => s.attributes[k] + s.modifiers.attributes[k] + moduleBonus(s, k);
export const effShipSkill = (s: Ship, k: ShipSkillKey) => s.skills[k] + s.modifiers.skills[k] + moduleBonus(s, k);

// ── Crew: a character at a station adds to the ship's roll ──
/** The character connected at a station, read fresh from where it is saved (so changes to the character show up). */
export function getStationCharacter(s: Ship, station: ShipStation): { ref?: CrewRef; character?: Character } {
  // Unless a separate pilot is set, the captain is the pilot (a fighter has one person, who rolls everything)
  const ref = s.stations?.[station] ?? (station === 'pilot' ? s.stations?.captain : undefined);
  return { ref, character: ref ? getLocalCharacter(ref.characterId) ?? undefined : undefined };
}
/** The dice a station's character adds to an active ship roll, and where they come from. Null when nothing is set up. */
export function getOperatorBonus(s: Ship, k: ShipSkillKey): { bonus: number; from: string; station: ShipStation; who?: string } | null {
  const setup = s.operatorBonus?.[k];
  const station = SHIP_SKILL_STATION[k];
  if (!setup) return null;
  const { ref, character } = getStationCharacter(s, station);
  if (!ref || !character) return null;
  if (setup.kind === 'skill') {
    const sk = setup.key as SkillKey;
    if (!(sk in SKILL_TO_ATTR)) return null;
    return { bonus: effAttr(character, SKILL_TO_ATTR[sk]) + effSkill(character, sk), from: SKILL_LABELS[sk], station, who: ref.name };
  }
  const voc = character.proficiencies.find(p => p.profType === 'vocation' && p.name === setup.key);
  if (!voc) return null;
  return { bonus: getProfDice(character, voc) - 3, from: voc.name, station, who: ref.name };
}

// ── Modules: the slots a ship has, and what fits in them ──
/** PLACEHOLDER: the size of a ship's module slots follows its size: Tiny ships have Tiny slots, Small ships Small, and so on up to
 * Gigantic for Gigantic ships and everything bigger. */
export function moduleSlotSizeForShip(size: ShipSizeKey): ModuleSize {
  if (size.startsWith('tiny')) return 'tiny';
  if (size.startsWith('small')) return 'small';
  if (size.startsWith('medium')) return 'medium';
  if (size.startsWith('large')) return 'large';
  if (size.startsWith('huge')) return 'huge';
  return 'gigantic';
}
/** A starting layout: `up` slots one module size above the ship's own, plus `own` slots of its own module size. */
const baseLayout = (own: ModuleSize, up: ModuleSize, upCount: number, ownCount: number): ModuleSize[] =>
  [...Array<ModuleSize>(upCount).fill(up), ...Array<ModuleSize>(ownCount).fill(own)];
/** The module slots a ship starts with, by ship size. Tiny and Tiny+ are Amdrick's; Small to Large+ follow the same pattern one
 * size up each step (PLACEHOLDER until confirmed): a plain size gets 2 slots one size above its own + 8 of its own, a "+" size 4 + 10.
 * Sizes past Large+ start with none (add slots by hand until their layout is given). */
export const SHIP_BASE_SLOTS: Partial<Record<ShipSizeKey, ModuleSize[]>> = {
  tiny: baseLayout('tiny', 'small', 2, 8),
  tinyPlus: baseLayout('tiny', 'small', 4, 10),
  small: baseLayout('small', 'medium', 2, 8),
  smallPlus: baseLayout('small', 'medium', 4, 10),
  medium: baseLayout('medium', 'large', 2, 8),
  mediumPlus: baseLayout('medium', 'large', 4, 10),
  large: baseLayout('large', 'huge', 2, 8),
  largePlus: baseLayout('large', 'huge', 4, 10),
};
/** The biggest module (and slot) a ship can have: 2 sizes larger than its own module size (a Tiny ship goes up to Medium). */
export function maxModuleSizeForShip(size: ShipSizeKey): ModuleSize {
  const i = Math.min(MODULE_SIZES.length - 1, moduleSizeIndex(moduleSlotSizeForShip(size)) + 2);
  return MODULE_SIZES[i].key;
}
/** The module sizes a ship may use (its own and smaller up to the maximum). */
export const allowedModuleSizes = (size: ShipSizeKey) => MODULE_SIZES.slice(0, moduleSizeIndex(maxModuleSizeForShip(size)) + 1);
export type SlotSource = 'base' | 'level' | 'added' | 'merged' | 'split';
/** `levelDerived`: the slot comes from the ship's levels (or is made from such slots). Only those can be merged into bigger ones.
 * `opId` is the merge or split that made the slot (to undo it). */
export interface SlotEntry { slot: ModuleSlot; source: SlotSource; opId?: string; levelDerived: boolean }

const producedIds = (op: SlotOp): string[] => (op.kind === 'merge' ? [op.id] : Array.from({ length: op.count }, (_, k) => `${op.id}_${k}`));
const dependsOn = (op: SlotOp): string[] => (op.kind === 'merge' ? op.consumed : [op.source]);

/** The ship's slots: the layout for its size, plus one slot per ship level (at the ship's own module size), plus slots added by
 * hand; then the merges and decreases applied in the order they were made. A merge takes empty level slots of one size into one of the
 * next size up (2 Tiny make a Small, 3 Small a Medium, 5 Medium a Large, 5 Large a Huge, 4 Huge a Gigantic); a decrease turns one slot
 * into the slots of the next size down. */
export function getShipSlotsDetailed(s: Ship): SlotEntry[] {
  let list: SlotEntry[] = [
    ...(SHIP_BASE_SLOTS[s.size] ?? []).map((size, i): SlotEntry => ({ slot: { id: `b${i}`, size }, source: 'base', levelDerived: false })),
    // PLACEHOLDER: each level adds one slot of the ship's own module size
    ...Array.from({ length: Math.max(0, Math.round(s.level)) }, (_, i): SlotEntry => ({ slot: { id: `d${i}`, size: moduleSlotSizeForShip(s.size) }, source: 'level', levelDerived: true })),
    ...(s.extraSlots ?? []).map((slot): SlotEntry => ({ slot, source: 'added', levelDerived: false })),
  ];
  for (const op of s.slotOps ?? []) {
    if (op.kind === 'merge') {
      if (!op.consumed.every(id => list.some(e => e.slot.id === id))) continue; // a slot it used is gone (for example the level was lowered)
      const at = list.findIndex(e => op.consumed.includes(e.slot.id));
      const levelDerived = list.filter(e => op.consumed.includes(e.slot.id)).every(e => e.levelDerived);
      const rest = list.filter(e => !op.consumed.includes(e.slot.id));
      rest.splice(Math.min(at, rest.length), 0, { slot: { id: op.id, size: op.size }, source: 'merged', opId: op.id, levelDerived });
      list = rest;
    } else {
      const at = list.findIndex(e => e.slot.id === op.source);
      if (at < 0) continue;
      const kids = producedIds(op).map((id): SlotEntry => ({ slot: { id, size: op.size }, source: 'split', opId: op.id, levelDerived: list[at].levelDerived }));
      list = [...list.slice(0, at), ...kids, ...list.slice(at + 1)];
    }
  }
  return list;
}
export const getShipSlots = (s: Ship): ModuleSlot[] => getShipSlotsDetailed(s).map(e => e.slot);

/** Merge empty slots of one size into one of the next size up (it takes as many as that size holds). Only slots that come from the
 * ship's levels can be merged (the starting slots for the ship's size and slots added by hand cannot). Null when there are not enough. */
export function mergeSlots(s: Ship, from: ModuleSize): Ship | null {
  const i = moduleSizeIndex(from);
  if (i < 0 || i >= MODULE_SIZES.length - 1) return null;
  const up = MODULE_SIZES[i + 1];
  if (i + 1 > moduleSizeIndex(maxModuleSizeForShip(s.size))) return null; // bigger than this ship can have
  const empty = getShipSlotsDetailed(s).filter(e => e.levelDerived && e.slot.size === from && slotUsedUnits(s, e.slot.id) === 0).map(e => e.slot);
  if (empty.length < up.holds) return null;
  return { ...s, slotOps: [...(s.slotOps ?? []), { kind: 'merge', id: `m${genShipId()}`, size: up.key, consumed: empty.slice(0, up.holds).map(x => x.id) }] };
}
export const canMergeSlots = (s: Ship, from: ModuleSize) => mergeSlots(s, from) !== null;

/** Decrease an empty slot of any kind (a starting slot, a level slot, one added by hand, a merged one) into the slots of the next size
 * down: a Medium into 3 Small, a Large into 5 Medium, and so on. Null for a Tiny slot or one with a module in it. */
export function decreaseSlot(s: Ship, slotId: string): Ship | null {
  const e = getShipSlotsDetailed(s).find(x => x.slot.id === slotId);
  if (!e || e.slot.size === 'tiny' || slotUsedUnits(s, slotId) > 0) return null;
  const down = MODULE_SIZES[moduleSizeIndex(e.slot.size) - 1];
  return { ...s, slotOps: [...(s.slotOps ?? []), { kind: 'split', id: `s${genShipId()}`, source: slotId, size: down.key, count: moduleSizeInfo(e.slot.size).holds }] };
}
export const canDecreaseSlot = (s: Ship, slotId: string) => decreaseSlot(s, slotId) !== null;

/** Take away slots (and anything built on them): merges and decreases that used them are undone, and modules sitting in a lost slot
 * become not placed. `undoOpIds` are operations to undo outright. */
function withoutSlots(s: Ship, ids: string[], undoOpIds: string[] = []): Ship {
  const gone = new Set(ids);
  const removed = new Set(undoOpIds);
  for (const op of s.slotOps ?? []) if (removed.has(op.id)) producedIds(op).forEach(id => gone.add(id));
  let changed = true;
  while (changed) {
    changed = false;
    for (const op of s.slotOps ?? []) {
      if (removed.has(op.id) || !dependsOn(op).some(id => gone.has(id))) continue;
      removed.add(op.id); producedIds(op).forEach(id => gone.add(id)); changed = true;
    }
  }
  return {
    ...s,
    extraSlots: (s.extraSlots ?? []).filter(x => !gone.has(x.id)),
    slotOps: (s.slotOps ?? []).filter(op => !removed.has(op.id)),
    modules: (s.modules ?? []).map(m => (m.slotId && gone.has(m.slotId) ? { ...m, slotId: undefined } : m)),
  };
}
export const dropSlots = (s: Ship, ids: string[]): Ship => withoutSlots(s, ids);
/** Undo one merge or decrease: the slots it used come back, and modules that sat in the slots it made become not placed. */
export const undoSlotOp = (s: Ship, opId: string): Ship => withoutSlots(s, [], [opId]);
export const moduleUnits = (size: ModuleSize) => moduleSizeInfo(size).units;
/** How much of a slot is taken (in Tiny units), leaving out one module (the one being moved). */
export function slotUsedUnits(s: Ship, slotId: string, exceptModuleId?: string): number {
  return (s.modules ?? []).filter(m => m.slotId === slotId && m.id !== exceptModuleId).reduce((n, m) => n + moduleUnits(m.size), 0);
}
/** A module fits a slot if the slot is its size or bigger and there is room left (a slot holds smaller modules, up to its room). */
export function canPlaceModule(s: Ship, m: { id?: string; size: ModuleSize }, slot: ModuleSlot): boolean {
  return moduleSizeIndex(m.size) <= moduleSizeIndex(slot.size) && moduleUnits(slot.size) - slotUsedUnits(s, slot.id, m.id) >= moduleUnits(m.size);
}
/** The tightest slot a new module fits in (the smallest that has room), or undefined when there is none. */
export function autoSlotFor(s: Ship, m: { id?: string; size: ModuleSize }): string | undefined {
  const fits = getShipSlots(s).filter(slot => canPlaceModule(s, m, slot));
  fits.sort((a, b) => moduleSizeIndex(a.size) - moduleSizeIndex(b.size) || (moduleUnits(a.size) - slotUsedUnits(s, a.id)) - (moduleUnits(b.size) - slotUsedUnits(s, b.id)));
  return fits[0]?.id;
}
/** Modules that are not sitting in a slot of this ship (no slot picked, or the slot is gone). */
export function getUnplacedModules(s: Ship): ShipModule[] {
  const ids = new Set(getShipSlots(s).map(x => x.id));
  return (s.modules ?? []).filter(m => !m.slotId || !ids.has(m.slotId));
}
export { MODULE_SIZES };

// ── Engines: acceleration, speed and how they slow the ship's handling ──
/** Each reactor point put into an engine gives this share of its acceleration and max speed (5 points is all of it). */
export const ENGINE_POINT_SHARE = 0.2;
// ── Weapons: damage at full power, attacks per round ──
/** Each reactor point put into a weapon gives this share of its base damage (5 points is the full amount). */
export const WEAPON_POINT_SHARE = 0.2;
/** What a weapon module does right now: the damage of one attack (20% of its full-power damage per reactor point, diminishing in
 * overdrive), the attacks it can make in a round, and the most it could do at full power. */
export function getWeaponOutput(m: ShipModule): { damageNow: number; damageFull: number; attacks: number; perRoundNow: number; perRoundFull: number } {
  const damageFull = Math.max(0, getModuleOption(m, 'damage'));
  const attacks = Math.max(1, Math.round(getModuleOption(m, 'attacks', 1)));
  const damageNow = damageFull * WEAPON_POINT_SHARE * getEffectivePoints(m);
  return { damageNow, damageFull, attacks, perRoundNow: damageNow * attacks, perRoundFull: damageFull * attacks };
}
// ── Ship attacks: the user's example formula (still being tested) ──
/** The multiplier starts here... */
export const HIT_MULT_BASE = 0.5;
/** ...plus this for each maneuvering success we have above the target's... */
export const HIT_MULT_PER_SUCCESS_ABOVE = 0.1;
/** ...minus this for each of the target's successes above ours. */
export const HIT_MULT_PER_SUCCESS_BELOW = 0.1;
/** The highest static targeting any targeting computer module gives (0 with none). */
export const getStaticTargeting = (s: Ship) => (s.modules ?? []).filter(m => m.category === 'targeting').reduce((t, m) => Math.max(t, Math.max(0, getModuleOption(m, 'targeting'))), 0);
export interface AttackResult {
  staticTargeting: number; rolledTargeting: number; targeting: number;
  maneuvering: number; sum: number;
  diff: number; multiplier: number;
  /** The formula's result as a plain number (1.8); the share of attacks that hit is that moved over one place (18%), never over 100%. */
  result: number; percent: number; rawPercent: number;
  /** Every weapon module, with whether it is taking part in this attack (only those hit). */
  weapons: { id: string; name: string; attacks: number; damageEach: number; hits: number; damage: number; included: boolean; range: number | null; inRange: boolean; arcWidth: number; inArc: boolean }[];
}
/** (targeting + the difference in maneuvering successes) x (0.5 + 0.1 for each of our successes above theirs, or - 0.1 for each of theirs above ours)
 * = a number like 1.8, and the share of attacks that hit is that with the decimal moved over one place (1.8 becomes 18%). Targeting is the targeting computer's static value or our own targeting roll, whichever is higher; the difference is ours minus theirs, so it adds when we out-maneuver them and subtracts when they out-maneuver us (the sum never goes below 0).
 * Each weapon's hits = its attacks x that share, rounded down (a part of a hit does not count). */
export function computeAttack(s: Ship, input: { ourManeuvering: number; targetManeuvering: number; targetingRoll: number; excluded?: string[]; distance?: number; bearing?: number }): AttackResult {
  const staticTargeting = getStaticTargeting(s);
  const rolledTargeting = Math.max(0, input.targetingRoll);
  const targeting = Math.max(staticTargeting, rolledTargeting);
  const maneuvering = Math.max(0, input.ourManeuvering);
  const diff = input.ourManeuvering - input.targetManeuvering;
  const sum = Math.max(0, targeting + diff);
  const multiplier = Math.max(0, HIT_MULT_BASE + (diff > 0 ? HIT_MULT_PER_SUCCESS_ABOVE * diff : -HIT_MULT_PER_SUCCESS_BELOW * -diff));
  const result = sum * multiplier;
  const rawPercent = result / 10; // 1.8 -> 18%
  const percent = Math.max(0, Math.min(1, rawPercent));
  const weapons = (s.modules ?? []).filter(m => m.category === 'weapon').map(m => {
    const w = getWeaponOutput(m);
    const included = !(input.excluded ?? []).includes(m.id);
    const range = getWeaponRange(m);
    const inRange = input.distance === undefined || range === null || input.distance <= range;
    // "staying on target": the target must be inside the weapon's firing arc (how far off our nose it is)
    const arcWidth = getWeaponArc(m);
    const inArc = input.bearing === undefined || arcWidth >= 360 || input.bearing <= arcWidth / 2;
    const hits = included && inRange && inArc ? Math.floor(w.attacks * percent + 1e-9) : 0; // a part of a hit does not count: round down
    return { id: m.id, name: m.name, attacks: w.attacks, damageEach: w.damageNow, hits, damage: hits * w.damageNow, included, range, inRange, arcWidth, inArc };
  });
  return { staticTargeting, rolledTargeting, targeting, maneuvering, sum, diff, multiplier, result, percent, rawPercent, weapons };
}
// ── Position: the campaign's space map (2D, no grid), movement, range and firing arcs ──
/** The space map's size in map units. One unit is one speed unit, the same unit as an engine's Max speed, and weapon ranges use it too. */
export const SPACE_MAP = { width: 600, height: 400, grid: 50 };
/** PLACEHOLDER: degrees a ship may turn in a round for each Sublight Maneuvering success. */
export const TURN_PER_SUCCESS = 5;
/** A weapon's firing arc when none is set (Amdrick 2026-12-05: about 10°, straight ahead). 360 = a turret that fires any way. */
export const DEFAULT_FIRING_ARC = 10;
/** How far a ship may fly this round: its engines' speed right now (Max speed × 20% per reactor point, see getEngineOutput). */
export const getMoveAllowance = (s: Ship) => Math.max(0, getEngineOutput(s).speed);
/** How far a ship may turn this round: its maneuvering successes × TURN_PER_SUCCESS. */
export const getTurnAllowance = (pos: ShipMapPos | undefined) => Math.max(0, (pos?.maneuver ?? 0) * TURN_PER_SUCCESS);
/** A weapon's range in map units (null = no limit). */
export const getWeaponRange = (m: ShipModule): number | null => { const r = getModuleOption(m, 'range'); return r > 0 ? r : null; };
/** A weapon's firing arc in degrees (90 = straight ahead, 360 = any way). */
export const getWeaponArc = (m: ShipModule) => Math.max(1, Math.min(360, getModuleOption(m, 'arc', DEFAULT_FIRING_ARC) || DEFAULT_FIRING_ARC));
/** A new round on the space map: nothing flown or turned yet, no maneuvering roll, no target and nothing to return to. */
export const resetMapForRound = (p: ShipMapPos): ShipMapPos => ({ x: p.x, y: p.y, facing: p.facing, moved: 0, turned: 0, maneuver: 0 });
/** Link groups a weapon can be put in. */
export const WEAPON_LINKS = ['A', 'B', 'C', 'D', 'E', 'F'];
/** The ship's attacks (Amdrick 2026-12-19): linked weapons (the same link letter) fire together as one attack; a weapon that is not
 * linked is an attack of its own. Each attack can be made once a round, at any target. */
export interface WeaponGroup { key: string; label: string; weaponIds: string[] }
export function getWeaponGroups(s: Ship): WeaponGroup[] {
  const out: WeaponGroup[] = [];
  for (const m of (s.modules ?? []).filter(x => x.category === 'weapon')) {
    const key = m.link ? `link:${m.link}` : `w:${m.id}`;
    const g = out.find(x => x.key === key);
    if (g) { g.weaponIds.push(m.id); continue; }
    out.push({ key, label: m.link ? `Linked ${m.link}` : m.name || 'Weapon', weaponIds: [m.id] });
  }
  return out.map(g => (g.key.startsWith('link:') ? { ...g, label: `${g.label}: ${g.weaponIds.map(id => s.modules.find(m => m.id === id)?.name || 'Weapon').join(' + ')}` } : g));
}
/** The weapon groups that have not fired yet this round. */
export const getUnfiredGroups = (s: Ship) => getWeaponGroups(s).filter(g => !(s.map?.fired ?? []).includes(g.key));
/** A ship round has three phases (Amdrick 2026-12-20): every ship makes its first move; once ALL ships on the space map have made
 * theirs, they attack; after its attack (or passing) a ship finishes its move (it must still fly its full distance before New round).
 * A ship with nothing left to fly, a wreck and a ship off the map count as moved. */
export type ShipRoundPhase = 'move' | 'attack' | 'finish';
export const hasMadeFirstMove = (s: Ship) => !s.map || isShipDestroyed(s) || !!s.map.firstMove || getMoveAllowance(s) - (s.map.moved ?? 0) < 1;
export const getShipPhase = (s: Ship): ShipRoundPhase => (!hasMadeFirstMove(s) ? 'move' : s.map?.attacked ? 'finish' : 'attack');
/** The ships on the map still making their first move (attacks wait for them). */
export const shipsStillMoving = <T extends { name: string; ship: Ship }>(list: T[]) => list.filter(x => x.ship.map && !hasMadeFirstMove(x.ship));
/** Straight-line distance between two ships on the map, rounded to whole units. */
export const shipDistance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.round(Math.hypot(a.x - b.x, a.y - b.y));
/** The direction from one point to another, in the same degrees as facing (0 = up, clockwise). */
export const directionTo = (from: { x: number; y: number }, to: { x: number; y: number }) => ((Math.atan2(to.x - from.x, -(to.y - from.y)) * 180) / Math.PI + 360) % 360;
/** How far off a ship's nose a direction is: 0 = dead ahead, 180 = dead behind. */
export const angleOff = (facing: number, direction: number) => Math.abs((((direction - facing) % 360) + 540) % 360 - 180);
/** Ships only fly forward, along a curve: flying to a point θ off the nose follows the circle that leaves along the nose and
 * reaches that point, so the ship ends up turned 2θ (straight ahead = no turn). The turn uses the round's turning (maneuvering
 * successes) and the curve's length uses its flying (engine speed). Points outside what is left are pulled back inside. */
export interface ForwardMove { to: { x: number; y: number }; length: number; turn: number; facing: number }
export function planForwardMove(pos: ShipMapPos, want: { x: number; y: number }, flyLeft: number, turnLeft: number): ForwardMove {
  const chord0 = Math.hypot(want.x - pos.x, want.y - pos.y);
  if (chord0 < 0.5) return { to: { x: pos.x, y: pos.y }, length: 0, turn: 0, facing: pos.facing };
  // signed angle off the nose (+ = to the right), never more than half the turning left, and never behind
  const wanted = ((((directionTo(pos, want) - pos.facing) % 360) + 540) % 360) - 180;
  const maxTheta = Math.min(89, turnLeft / 2);
  const theta = Math.max(-maxTheta, Math.min(maxTheta, wanted));
  // a point outside the arc is brought onto its edge (as close to the wanted point as the edge goes)
  const off = (Math.abs(wanted - theta) * Math.PI) / 180;
  const t = (Math.abs(theta) * Math.PI) / 180;
  const arcPerChord = t < 1e-6 ? 1 : t / Math.sin(t); // the curve is a little longer than the straight line
  const chord = Math.min(off >= Math.PI / 2 ? 0 : chord0 * Math.cos(off), flyLeft / arcPerChord);
  const dir = ((pos.facing + theta) * Math.PI) / 180;
  return {
    to: { x: pos.x + Math.sin(dir) * chord, y: pos.y - Math.cos(dir) * chord },
    length: chord * arcPerChord, turn: Math.abs(2 * theta), facing: pos.facing + 2 * theta,
  };
}
/** The outline of where a ship can fly this round (its movement arc), as points for a polygon. */
export function forwardMoveFan(pos: ShipMapPos, flyLeft: number, turnLeft: number, steps = 16): { x: number; y: number }[] {
  const maxTheta = Math.min(89, turnLeft / 2);
  const pts = [{ x: pos.x, y: pos.y }];
  for (let i = 0; i <= steps; i++) {
    const theta = -maxTheta + (2 * maxTheta * i) / steps;
    const t = (Math.abs(theta) * Math.PI) / 180;
    const chord = flyLeft * (t < 1e-6 ? 1 : Math.sin(t) / t);
    const dir = ((pos.facing + theta) * Math.PI) / 180;
    pts.push({ x: pos.x + Math.sin(dir) * chord, y: pos.y - Math.cos(dir) * chord });
  }
  return pts;
}

/** How far past where a ship may fly the GM has to keep dragging before the GM overrides the limits (first guess, like the
 * battle map's OVERRIDE_RESISTANCE), in map units. */
export const SHIP_OVERRIDE_RESISTANCE = 30;
/** The GM's override: the ship goes exactly where it was dragged. It still faces along the curve it would have flown (or the
 * way it travelled, for a point behind it), and the distance and turn still count toward the round. */
export function overrideMove(pos: ShipMapPos, want: { x: number; y: number }): ForwardMove {
  const wanted = ((((directionTo(pos, want) - pos.facing) % 360) + 540) % 360) - 180;
  const facing = Math.abs(wanted) <= 89 ? pos.facing + 2 * wanted : directionTo(pos, want);
  const turn = Math.abs(((((facing - pos.facing) % 360) + 540) % 360) - 180);
  return { to: { x: want.x, y: want.y }, length: Math.hypot(want.x - pos.x, want.y - pos.y), turn, facing };
}
/** A few sample curves through the movement cone (straight ahead plus even bends to each side, at full flying length), each
 * with where it ends and which way the ship faces there: the paths drawn inside the cone on the map. */
export function forwardMovePaths(pos: ShipMapPos, flyLeft: number, turnLeft: number, perSide = 2): { to: { x: number; y: number }; theta: number; facing: number }[] {
  const maxTheta = Math.min(89, turnLeft / 2);
  const sides = maxTheta < 0.5 ? 0 : perSide;
  const out: { to: { x: number; y: number }; theta: number; facing: number }[] = [];
  for (let i = -sides; i <= sides; i++) {
    const theta = sides ? (maxTheta * i) / sides : 0;
    const t = (Math.abs(theta) * Math.PI) / 180;
    const chord = flyLeft * (t < 1e-6 ? 1 : Math.sin(t) / t);
    const dir = ((pos.facing + theta) * Math.PI) / 180;
    out.push({ to: { x: pos.x + Math.sin(dir) * chord, y: pos.y - Math.cos(dir) * chord }, theta, facing: pos.facing + 2 * theta });
  }
  return out;
}

/** Where one ship sits around another, from that ship's facing (shown for information only: it adds nothing to the roll). */
export type ShipArc = 'front' | 'side' | 'behind';
export const ARC_LABELS: Record<ShipArc, string> = { front: 'in front of it', side: 'to its side', behind: 'behind it' };
export function attackArc(attacker: { x: number; y: number }, target: ShipMapPos): ShipArc {
  const off = angleOff(target.facing, directionTo(target, attacker));
  return off <= 45 ? 'front' : off >= 135 ? 'behind' : 'side';
}

/** Is the pilot's Piloting vocation added to the Sublight Maneuvering roll (the test version)? */
export const isPilotingAddedToManeuvering = (s: Ship) => { const b = s.operatorBonus?.sublightManeuvering; return !!b && b.kind === 'vocation' && b.key.toLowerCase() === 'piloting'; };

/** Reactor points put into the engine modules this turn. */
export const getEnginePower = (s: Ship) => (s.modules ?? []).filter(m => m.category === 'engine').reduce((t, m) => t + (m.rp ?? 0), 0);
/** What the engines give right now: each engine gives 20% of its Acceleration (units/s) and Max speed (units) per reactor point, up to all of it. */
export function getEngineOutput(s: Ship): { acceleration: number; speed: number; maxAcceleration: number; maxSpeed: number } {
  const engines = (s.modules ?? []).filter(m => m.category === 'engine');
  const sum = (key: string, scaled: boolean) => engines.reduce((t, m) => t + Math.max(0, getModuleOption(m, key)) * (scaled ? getEffectivePoints(m) * ENGINE_POINT_SHARE : 1), 0);
  return { acceleration: sum('acceleration', true), speed: sum('maxSpeed', true), maxAcceleration: sum('acceleration', false), maxSpeed: sum('maxSpeed', false) };
}
/** The Sublight Maneuvering roll is divided by half of the engines' power (their reactor points). With 2 points or fewer nothing is lost
 * (PLACEHOLDER reading: a divisor below 1 would make the roll better, so it stops at 1). */
export const getManeuverDivisor = (s: Ship) => Math.max(1, getEnginePower(s) / 2);

/** Dice for an active skill roll: 3 + attribute + skill, never below 3d6 (the same as a character's skill roll). */
export function shipSkillDice(s: Ship, k: ShipSkillKey): number {
  return Math.max(3, 3 + effShipAttr(s, SHIP_SKILLS[k].attr) + effShipSkill(s, k) + (getOperatorBonus(s, k)?.bonus ?? 0) + (k === 'hyperdriveNavComp' ? getNavcompBonus(s)?.bonus ?? 0 : 0));
}
/** The skill's rating: 3 + attribute + skill. A passive stat is read as this number. */
export function shipSkillRating(s: Ship, k: ShipSkillKey): number {
  return 3 + effShipAttr(s, SHIP_SKILLS[k].attr) + effShipSkill(s, k);
}
/** A low combined stat makes a roll harder (0 normal, 1: 5+, 2: 6 only, or an automatic failure), as for characters. */
export function shipSkillDisadv(s: Ship, k: ShipSkillKey): 0 | 1 | 2 | 'auto-fail' {
  const combined = effShipAttr(s, SHIP_SKILLS[k].attr) + effShipSkill(s, k) + (getOperatorBonus(s, k)?.bonus ?? 0) + (k === 'hyperdriveNavComp' ? getNavcompBonus(s)?.bonus ?? 0 : 0);
  if (combined <= -5) return 'auto-fail';
  if (combined <= -3) return 2;
  if (combined <= -1) return 1;
  return 0;
}

// ── Points (ships are built free for now; these apply if limits are switched on) ──
const spent = (v: number) => (v > 0 ? calcCostToLevel(v) : v < 0 ? -calcCostToLevel(-v) : 0);
export const shipSpentAttr = (s: Ship) => SHIP_ATTR_KEYS.reduce((n, k) => n + spent(s.attributes[k]), 0);
export const shipSpentSkill = (s: Ship) => SHIP_SKILL_KEYS.reduce((n, k) => n + spent(s.skills[k]), 0);
export function getShipAvailAttrPts(s: Ship): number {
  return s.freeBuild ? Infinity : SHIP_POINTS.attrBase + s.bonusPoints.attribute - shipSpentAttr(s);
}
export function getShipAvailSkillPts(s: Ship): number {
  return s.freeBuild ? Infinity : SHIP_POINTS.skillBase + s.bonusPoints.skill - shipSpentSkill(s);
}
export { getStatChangeCost as shipStatChangeCost, calcCostToLevel as shipCostToLevel };

// ── Hull Integrity, Structural Integrity and Shields ──
export const shipSizeMultiplier = (s: Ship) => getShipSize(s.size).multiplier;

/** Hull Integrity = [(10 + Hull + Hull Reinforcement) x level + 20] x hull size multiplier x ship length (m). */
export function getHullIntegrityMax(s: Ship): number {
  const inner = (10 + effShipAttr(s, 'hul') + effShipSkill(s, 'hullReinforcement')) * s.level + 20;
  return Math.max(0, Math.round(inner * shipSizeMultiplier(s) * s.length));
}
/** Structural Integrity = [(5 + Structure + Stress Tolerance) x level + 10] x hull size multiplier x ship length (m). */
export function getStructuralIntegrityMax(s: Ship): number {
  const inner = (5 + effShipAttr(s, 'strc') + effShipSkill(s, 'stressTolerance')) * s.level + 10;
  return Math.max(0, Math.round(inner * shipSizeMultiplier(s) * s.length));
}
/** The shield component: the shield amounts of the ship's shield generators added together. */
export const getShieldAmount = (s: Ship) => (s.modules ?? []).filter(m => m.category === 'shield').reduce((t, m) => t + Math.max(0, m.options?.shieldAmount ?? 0), 0);
/** What a ship needs before it has shields at all: at least one level in Shield Systems and a shield generator module with a shield
 * amount. Returns what is missing (empty when the ship has shields). */
export function getShieldsMissing(s: Ship): string[] {
  const missing: string[] = [];
  if (effShipSkill(s, 'shieldSystems') < 1) missing.push('at least 1 level in Shield Systems');
  if (!(s.modules ?? []).some(m => m.category === 'shield')) missing.push('a shield generator module');
  else if (getShieldAmount(s) <= 0) missing.push('a shield amount on its shield generator');
  return missing;
}
export const hasShields = (s: Ship) => getShieldsMissing(s).length === 0;
/** Shields = Shield Systems x the shield component (the generators' shield amount), but only when the ship has shields. */
export function getShieldMax(s: Ship): number {
  if (!hasShields(s)) return 0;
  return Math.max(0, Math.round(effShipSkill(s, 'shieldSystems') * getShieldAmount(s)));
}
/** The three formulas written out with this ship's numbers, so they can be checked by eye. */
export function describeIntegrityFormulas(s: Ship) {
  const m = shipSizeMultiplier(s);
  const size = `${getShipSize(s.size).label} ×${m}`;
  const hul = effShipAttr(s, 'hul'), reinf = effShipSkill(s, 'hullReinforcement');
  const strc = effShipAttr(s, 'strc'), st = effShipSkill(s, 'stressTolerance');
  const sh = effShipSkill(s, 'shieldSystems');
  return {
    hull: `[(10 + HUL ${hul} + Reinforcement ${reinf}) × level ${s.level} + 20] × ${size} × ${s.length} m`,
    structure: `[(5 + STRC ${strc} + Stress Tolerance ${st}) × level ${s.level} + 10] × ${size} × ${s.length} m`,
    shields: `Shield Systems ${sh} × shield component ${getShieldAmount(s)}`,
  };
}
/** The tracker values, never above the formula maximum (missing = full). */
export const getHullNow = (s: Ship) => Math.min(s.hull.current ?? Infinity, getHullIntegrityMax(s));
export const getStructureNow = (s: Ship) => Math.min(s.structure.current ?? Infinity, getStructuralIntegrityMax(s));
/** A ship is destroyed when its Hull or its Structural Integrity is down to 0 (PLACEHOLDER reading: either one). It can no longer fly,
 * fire or be targeted; repairing either pool above 0 (on its Hull & Reactor tab) brings it back. */
export const isShipDestroyed = (s: Ship) =>
  (getHullIntegrityMax(s) > 0 && getHullNow(s) <= 0) || (getStructuralIntegrityMax(s) > 0 && getStructureNow(s) <= 0);
export const getShieldsNow = (s: Ship) => Math.min(s.shields.current ?? Infinity, getShieldMax(s));

// ── Taking damage (ship-vs-ship combat in a campaign) ──
/** Amdrick's rule (2026-12-05): shields soak the damage first; whatever gets through is taken off BOTH Hull Integrity and Structural
 * Integrity at the same time. */
export interface ShipDamageResult {
  ship: Ship; damage: number;
  toShields: number; toHull: number; toStructure: number;
  shieldsBefore: number; shieldsAfter: number; hullAfter: number; structureAfter: number;
  shieldsDown: boolean; hullGone: boolean; structureGone: boolean;
}
export function applyShipDamage(s: Ship, damage: number): ShipDamageResult {
  const dmg = Math.max(0, damage);
  const shieldMax = getShieldMax(s), hullMax = getHullIntegrityMax(s), structMax = getStructuralIntegrityMax(s);
  const shieldsBefore = Math.max(0, getShieldsNow(s)), hullBefore = Math.max(0, getHullNow(s)), structBefore = Math.max(0, getStructureNow(s));
  const toShields = Math.min(shieldsBefore, dmg);
  const through = dmg - toShields;
  const toHull = Math.min(hullBefore, through);
  const toStructure = Math.min(structBefore, through);
  // missing = full, as everywhere else on the sheet
  const pool = (n: number, max: number) => (n >= max ? {} : { current: Math.max(0, Math.round(n)) });
  const shieldsAfter = shieldsBefore - toShields, hullAfter = hullBefore - toHull, structureAfter = structBefore - toStructure;
  const ship: Ship = {
    ...s,
    shields: toShields > 0 ? pool(shieldsAfter, shieldMax) : s.shields,
    hull: toHull > 0 ? pool(hullAfter, hullMax) : s.hull,
    structure: toStructure > 0 ? pool(structureAfter, structMax) : s.structure,
  };
  return {
    ship, damage: dmg, toShields, toHull, toStructure, shieldsBefore,
    shieldsAfter: Math.round(shieldsAfter), hullAfter: Math.round(hullAfter), structureAfter: Math.round(structureAfter),
    shieldsDown: shieldsBefore > 0 && shieldsAfter <= 0, hullGone: hullAfter <= 0, structureGone: structureAfter <= 0,
  };
}

/** One line about a hit, e.g. "1,200 damage from Raven: 800 to shields, 400 to hull and structure". */
export function describeShipHit(h: Pick<ShipHit, 'damage' | 'toShields' | 'toHull' | 'toStructure'> & { attacker?: string }): string {
  const f = (n: number) => Math.round(n).toLocaleString();
  const parts: string[] = [];
  if (h.toShields > 0) parts.push(`${f(h.toShields)} to shields`);
  if (h.toHull > 0 && h.toHull === h.toStructure) parts.push(`${f(h.toHull)} to hull and structure`);
  else {
    if (h.toHull > 0) parts.push(`${f(h.toHull)} to hull`);
    if (h.toStructure > 0) parts.push(`${f(h.toStructure)} to structure`);
  }
  return `${f(h.damage)} damage${h.attacker ? ` from ${h.attacker}` : ''}${parts.length ? `: ${parts.join(', ')}` : ''}`;
}

// ── Reactor ──
/** A module's setting (see MODULE_OPTIONS), or the default when it was never set. */
export const getModuleOption = (m: ShipModule, key: string, fallback = 0) => m.options?.[key] ?? fallback;
/** The Reactor attribute multiplies what the reactor modules make: (Reactor attribute x 0.5 + 0.5) x the power output (PLACEHOLDER, like shields). */
export const getReactorMultiplier = (s: Ship) => effShipAttr(s, 'rctr') * 0.5 + 0.5;
/** The power the ship makes: its reactor modules' power output added together, times the reactor multiplier. Without a reactor module: 0. */
export function getPowerGenerated(s: Ship): number {
  const base = (s.modules ?? []).filter(m => m.category === 'reactor').reduce((t, m) => t + Math.max(0, getModuleOption(m, 'powerOutput')), 0);
  return Math.max(0, Math.round(base * getReactorMultiplier(s)));
}
/** Reactor points to give to the modules each turn: the power the reactor makes. Modules take their power as reactor points. */
export const getReactorPerTurn = (s: Ship) => getPowerGenerated(s);

// ── Overdrive: more reactor points than a module's max ──
/** Each overdrive point gives this share of the one before it (PLACEHOLDER: half). */
export const OVERDRIVE_FALLOFF = 0.5;
/** The overload chance added by each overdrive point (PLACEHOLDER: 10%). Only shown for now; nothing is rolled automatically. */
export const OVERLOAD_CHANCE_PER_POINT = 0.1;
/** The reactor points a module takes for its full output. */
export const getModuleMaxPoints = (m: ShipModule) => Math.max(1, Math.round(getModuleOption(m, 'maxPoints', MODULE_MAX_POINTS[m.category] ?? 5)));
/** Points past the module's max. */
export const getOverdrivePoints = (m: ShipModule) => Math.max(0, (m.rp ?? 0) - getModuleMaxPoints(m));
/** The points that count toward the module's output: up to the max in full, then each overdrive point gives half of the last (1/2, 1/4, 1/8...). */
export function getEffectivePoints(m: ShipModule): number {
  const over = getOverdrivePoints(m);
  return Math.min(m.rp ?? 0, getModuleMaxPoints(m)) + (1 - Math.pow(OVERDRIVE_FALLOFF, over));
}
/** The chance that an overdriven module overloads (0 when it is not in overdrive). */
export const getOverloadChance = (m: ShipModule) => Math.min(1, getOverdrivePoints(m) * OVERLOAD_CHANCE_PER_POINT);

/** Reactor points put into the modules of one system, all together, except for one module. Every point counts against the system's
 * shared limit, overdrive points included: the limit is a hard cap. */
export function getSystemAssigned(s: Ship, sys: PowerSystem, exceptId?: string): number {
  return (s.modules ?? []).filter(m => RP_SYSTEM[m.category] === sys && m.id !== exceptId).reduce((t, m) => t + (m.rp ?? 0), 0);
}
/** All the reactor points put into modules this turn. */
export const getTotalAssigned = (s: Ship) => (s.modules ?? []).filter(m => RP_SYSTEM[m.category]).reduce((t, m) => t + (m.rp ?? 0), 0);
/** Put reactor points into one module. A system's limit (its attribute and skill) is shared by all its modules and is a hard cap, and
 * the total cannot pass what is left of the reactor's points. Points past the module's own max are overdrive, but they still have to
 * fit inside the system's limit. */
export function setModuleRp(s: Ship, moduleId: string, value: number): Ship {
  const m = (s.modules ?? []).find(x => x.id === moduleId);
  const sys = m ? RP_SYSTEM[m.category] : undefined;
  if (!m || !sys) return s;
  const roomSystem = getPowerCaps(s)[sys] - getSystemAssigned(s, sys, m.id);
  const roomPool = getReactorPerTurn(s) - (getTotalAssigned(s) - (m.rp ?? 0));
  const wanted = Math.max(0, Math.round(value));
  const n = Math.max(0, Math.min(wanted, roomSystem, roomPool));
  return { ...s, modules: s.modules.map(x => (x.id === moduleId ? { ...x, rp: n } : x)) };
}
export const clearModuleRp = (s: Ship): Ship => ({ ...s, power: { weapons: 0, shields: 0, propulsion: 0 }, modules: (s.modules ?? []).map(x => ({ ...x, rp: 0 })) });

// ── Shield upkeep and recharge ──
/** Each reactor point put into a shield generator recharges this share of that generator's shield amount (750 gives 112.5 a point). */
export const SHIELD_RECHARGE = 0.15;
/** Reactor points that must go into the shield generators in ONE turn to bring shields back up from nothing: enough to recharge the
 * generators' full amount (not the shield's full maximum). At 15% a point that is 7 points. */
export const SHIELD_JUMP_START_POINTS = Math.ceil(1 / SHIELD_RECHARGE);
/** Reactor points put into shield generators this turn. */
export const getShieldPoints = (s: Ship) => (s.modules ?? []).filter(m => m.category === 'shield').reduce((t, m) => t + (m.rp ?? 0), 0);
/** What this turn's reactor points would recharge: each point is 15% of its own generator's shield amount. */
export const getShieldRecharge = (s: Ship) => (s.modules ?? []).filter(m => m.category === 'shield').reduce((t, m) => t + getEffectivePoints(m) * SHIELD_RECHARGE * Math.max(0, getModuleOption(m, 'shieldAmount')), 0);

/** A new turn starts with 1 reactor point in each module that takes them (as far as each system's shared limit and the reactor's points
 * allow, in the order the modules are listed); the players move them from there. */
export function withDefaultReactorPoints(s: Ship): Ship {
  return (s.modules ?? []).filter(m => RP_SYSTEM[m.category]).reduce((ship, m) => setModuleRp(ship, m.id, 1), s);
}

/** End the round (New round, the one action for a new turn and a new round): shields are kept up by at least 1 reactor point in a
 * shield generator (otherwise they go down), every point recharges 15% of its generator's amount, and shields that are down need
 * enough points in one round to recharge the generators' full amount to come back. The reactor points stay as they were set
 * (Amdrick 2026-12-19: you pick your power use at the end of your turn, and it carries into the next round). */
export function endTurn(s: Ship): { ship: Ship; note: string | null } {
  let shields = s.shields;
  let note: string | null = null;
  if (hasShields(s)) {
    const max = getShieldMax(s), now = getShieldsNow(s), points = getShieldPoints(s), recharge = getShieldRecharge(s), full = getShieldAmount(s);
    const setTo = (n: number) => { shields = n >= max ? {} : { current: Math.max(0, Math.round(n)) }; };
    if (now <= 0) {
      if (points > 0 && recharge >= full) { setTo(recharge); note = `Shields are back up: ${points} reactor points recharged ${Math.round(recharge).toLocaleString()}.`; }
      else if (points > 0) note = `Shields are still down: ${points} reactor point${points === 1 ? '' : 's'} recharge ${Math.round(recharge).toLocaleString()}, but ${Math.round(full).toLocaleString()} (the generator amount) is needed to jump start them.`;
    } else if (points < 1) {
      setTo(0); note = 'Shields went down: no reactor point was put into the shield generator to maintain them.';
    } else if (recharge > 0) {
      setTo(now + recharge); note = `Shields recharged by ${Math.round(Math.min(recharge, max - now)).toLocaleString()}.`;
    }
  }
  return { ship: { ...s, shields }, note };
}

/** The NavComp module multiplies the dice the operator's vocation (Navcomp by default) adds to the Hyperdrive NavComp roll. The operator is
 * the module's own crew, else the copilot, else the pilot. Null when there is no NavComp module or nobody to operate it. */
export function getNavcompBonus(s: Ship): { bonus: number; who: string; source: string; vocation: string; multiplier: number; missing?: boolean } | null {
  const nav = (s.modules ?? []).find(m => m.category === 'navcomp');
  if (!nav) return null;
  const multiplier = getModuleOption(nav, 'navMultiplier', 1);
  const vocation = nav.vocation?.trim() || 'Navcomp';
  const astro = (s.modules ?? []).find(m => m.category === 'copilot' && m.crew);
  const ref = nav.crew ?? astro?.crew ?? getStationCharacter(s, 'pilot').ref;
  const source = nav.crew ? 'NavComp crew' : astro?.crew ? 'copilot' : 'pilot';
  const character = ref ? getLocalCharacter(ref.characterId) ?? undefined : undefined;
  if (!ref || !character) return null;
  const voc = character.proficiencies.find(p => p.profType === 'vocation' && p.name.toLowerCase() === vocation.toLowerCase());
  if (!voc) return { bonus: 0, who: ref.name, source, vocation, multiplier, missing: true };
  return { bonus: Math.max(0, Math.round((getProfDice(character, voc) - 3) * multiplier)), who: ref.name, source, vocation, multiplier };
}
/** What a module connects to on the ship, with the current value (an attribute or skill level). */
export function describeModuleLink(s: Ship, m: ShipModule): string | null {
  const link = MODULE_LINKS[m.category];
  if (!link) return null;
  const isAttr = (SHIP_ATTR_KEYS as string[]).includes(link.stat);
  const v = isAttr ? effShipAttr(s, link.stat as ShipAttrKey) : effShipSkill(s, link.stat as ShipSkillKey);
  return `${link.label} (${isAttr ? 'system' : 'subsystem'} ${v >= 0 ? '+' : ''}${v})`;
}
/** The most reactor points each system can be given in a turn, shared by all its modules: Weapons and Shield Systems ratings, and 3 + the
 * attribute for Propulsion, Sensors (SNSR) and Comms (COMM). */
export function getPowerCaps(s: Ship): Record<PowerSystem, number> {
  return {
    weapons: Math.max(0, shipSkillRating(s, 'weaponsSystems')),
    shields: Math.max(0, shipSkillRating(s, 'shieldSystems')),
    propulsion: Math.max(0, REACTOR_BASE + effShipAttr(s, 'prop')),
    sensors: Math.max(0, REACTOR_BASE + effShipAttr(s, 'snsr')),
    comms: Math.max(0, REACTOR_BASE + effShipAttr(s, 'comm')),
    // each copilot seat can take 1 reactor point
    copilot: (s.modules ?? []).filter(m => m.category === 'copilot').length,
  };
}
