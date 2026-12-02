/** Combat on the campaign battle map: a character picks an attack, picks a target in range, rolls; the target rolls a
 * defense; the app works out hit or miss; the attacker rolls damage and the target's sheet takes it.
 *
 * Every rule here that the game has not settled yet is a first guess, marked "First guess" so it is easy to find. */
import type { BattleState, BattleToken } from './battle';
import { TOKEN_SIZE } from './battle';
import type { Character, InjuryLocation, Weapon } from '../types/character';
import { INJURY_LOCATIONS } from '../types/character';
import { effAttr, effSkill, getProfDice, getBowAttackDice, getCrossbowAttackDice, getMagicRollDice } from './mechanics';
import { getWeaponModifier, getTotalMultiplierForHandedness, getMultiplierDisplay, getDamageDie, parseDieSides, HEAD_CATEGORIES } from './weaponData';
import { getWeaponProficiency, getSwordProfDef, getSwordBonusTotals, getSwordBonusDice } from './swordData';
import { getBowMultiplier, getBowDie, getCrossbowMultiplier, getCrossbowDie } from './rangedData';
import { getGunAttackDice, getLoadedAmmo, getLoadedRound, getRoundsLeft, getHitTier, getTierDamage, hitTierLabel } from './gunData';
import type { HitTierKey } from './gunData';
import { computeEffectiveThreshold } from '../context/DiceRollContext';
import type { Advantage } from '../context/DiceRollContext';
import { getTotalInjuryDiceLoss, resolveHitVsArmor, applyArmorDegrade, INJURY_LEVELS } from './armorInjury';

export type AttackKind = 'melee' | 'ranged' | 'magic';

// ── Range ─────────────────────────────────────────────────────────────────────

/** Metres between two tokens: the empty squares between their edges, a diagonal counting as one (like walking).
 * Tokens standing side by side are 0 m apart. */
export function tokenGap(a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = Math.max(0, Math.abs(a.x - b.x) - TOKEN_SIZE);
  const dy = Math.max(0, Math.abs(a.y - b.y) - TOKEN_SIZE);
  return Math.max(dx, dy);
}

/** First guess: how far each kind of attack reaches, in metres between the two tokens. */
export const MELEE_REACH = 1;
export const POLEARM_REACH = 2;
export const BOW_RANGE = 60;
export const CROSSBOW_RANGE = 50;
export const GUN_RANGE: Record<string, number> = { rimfire: 30, handgun: 25, smg: 30, carbine: 60, rifle: 120 };
export const GUN_RANGE_DEFAULT = 40;

/** The two sides on the map: the players with their friendly NPCs, and the hostile NPCs. */
export const sideOf = (t: Pick<BattleToken, 'kind' | 'hostile'>) => (t.kind === 'npc' && t.hostile ? 'foe' : 'party');

/** Who a character could attack with this reach: everyone else on the map, each with its distance and whether it is in range. */
export function targetsInReach(b: BattleState, attackerId: string, range: number): { token: BattleToken; gap: number; inRange: boolean; enemy: boolean }[] {
  const me = b.tokens.find(t => t.id === attackerId);
  if (!me) return [];
  return b.tokens.filter(t => t.id !== attackerId)
    .map(t => { const gap = tokenGap(me, t); return { token: t, gap, inRange: gap <= range, enemy: sideOf(t) !== sideOf(me) }; })
    .sort((p, q) => Number(q.enemy) - Number(p.enemy) || p.gap - q.gap);
}

// ── Dice ──────────────────────────────────────────────────────────────────────

export interface PoolRoll { dice: number[]; successes: number; threshold: number }

/** Rolls a pool of d6: each die at or over the threshold is a success (the first `advDice` dice count from 3), plus
 * any automatic successes. Same rules as the sheet's dice roller. */
export function rollPool(count: number, advantage: Advantage = 'normal', opts: { advDice?: number; guaranteed?: number; disLvl?: number } = {}): PoolRoll {
  const n = Math.max(0, Math.floor(count));
  const threshold = computeEffectiveThreshold(advantage, opts.disLvl ?? 0);
  const dice = Array.from({ length: n }, () => Math.floor(Math.random() * 6) + 1);
  const adv = Math.min(opts.advDice ?? 0, n);
  const rolled = dice.reduce((s, d, i) => s + (d >= (i < adv ? Math.min(3, threshold) : threshold) ? 1 : 0), 0);
  return { dice, successes: rolled + (opts.guaranteed ?? 0), threshold };
}
const rollDie = (sides: number) => Math.floor(Math.random() * Math.max(2, sides)) + 1;

// ── Damage ────────────────────────────────────────────────────────────────────

/** How an attack's damage is worked out once it hits.
 * - perSuccess: the weapon's die (or dice) × its multiplier × the successes it won by (the sheet's damage roll, with
 *   the margin over the defense as the successes).
 * - gun: the cartridge's dice × the hit tier's multiplier (the sheet's firearm damage roll; the defense roll is the
 *   Challenge to Hit).
 * - fixed: a set amount (a spell's damage). */
export interface DamageSpec {
  kind: 'perSuccess' | 'gun' | 'fixed';
  sides: number; count: number; mult: number;
  roundMult?: number; baseInjury?: number;
  amount?: number;
  /** "D8 × 2.5", shown on the attack. */
  label: string;
}

// ── Attacks a character has ──────────────────────────────────────────────────

export interface AttackOption {
  key: string;
  kind: AttackKind;
  name: string;
  /** Dice rolled to attack, after any injury penalty. */
  dice: number;
  range: number;
  damage: DamageSpec;
  /** A firearm: the shot uses a round. */
  gunId?: string;
  /** Why it cannot be used now (no proficiency, empty magazine). */
  blocked?: string;
}

/** A melee weapon's attack dice: the same sum as its row on the NPC card and the sheet. */
export function meleeAttackDice(c: Character, w: Weapon, opponents = 1): { dice: number; advDice: number; challenge: number; linked: boolean } {
  const prof = getWeaponProficiency(c, w);
  const grip = w.handedness === '1h2h' ? (w.currentGrip ?? '1h') : w.handedness;
  const mod = w.attackModOverride != null ? w.attackModOverride : getWeaponModifier(w.swordProfKey ? 'martial' : w.classification, grip, w.weight);
  const swordDef = getSwordProfDef(w.swordProfKey ?? prof?.swordKey);
  const totals = prof && swordDef ? getSwordBonusTotals(swordDef, prof.level) : undefined;
  const bonus = totals ? getSwordBonusDice(totals, { twoHanded: grip === '2h', opponents }) : 0;
  return { dice: prof ? Math.max(0, getProfDice(c, prof) + mod + bonus) : 0, advDice: totals?.defenseAdvantageDice ?? 0, challenge: totals?.challenge ?? 0, linked: !!prof };
}

/** Every attack a character can make on the map: each melee weapon head, bow, crossbow and firearm. Spells are cast
 * from the Magic tab and come in through castSpellAttack. Injuries take their dice off every attack. */
export function attackOptions(c: Character, opponents = 1): AttackOption[] {
  const loss = getTotalInjuryDiceLoss(c.injuries);
  const less = (n: number) => Math.max(0, n - loss);
  const out: AttackOption[] = [];
  for (const w of c.weapons ?? []) {
    const m = meleeAttackDice(c, w, opponents);
    const grip = w.handedness === '1h2h' ? (w.currentGrip ?? '1h') : w.handedness;
    const heads = w.heads.filter(h => h.category && h.subType);
    const range = w.handleType === 'polearm' ? POLEARM_REACH : MELEE_REACH;
    const list = heads.length ? heads : [null];
    list.forEach((h, i) => {
      const cat = h ? HEAD_CATEGORIES.find(x => x.id === h.category) : undefined;
      const die = h ? getDamageDie(h.category, h.subType) : 'D4';
      const mult = h ? getTotalMultiplierForHandedness(h.category, h.subType, grip) : 1;
      out.push({
        key: `melee:${w.id}:${i}`, kind: 'melee', name: heads.length > 1 ? `${w.name} (${cat?.label ?? 'head'})` : w.name,
        dice: less(m.dice), range,
        damage: { kind: 'perSuccess', sides: parseDieSides(die), count: 1, mult, label: `${die} × ${h ? getMultiplierDisplay(h.category, h.subType, grip) : '1'}` },
        blocked: m.linked ? undefined : 'No proficiency linked (set it on the full sheet)',
      });
    });
  }
  for (const b of c.bows ?? []) {
    const prof = b.linkedProficiencyId ? c.proficiencies.find(p => p.id === b.linkedProficiencyId) : undefined;
    const die = getBowDie(b.drawWeight), mult = getBowMultiplier(b.style, b.drawWeight);
    out.push({ key: `bow:${b.id}`, kind: 'ranged', name: b.name, dice: less(getBowAttackDice(c, prof)), range: BOW_RANGE,
      damage: { kind: 'perSuccess', sides: parseDieSides(die), count: 1, mult, label: `${die} × ${mult}` } });
  }
  for (const x of c.crossbows ?? []) {
    const die = getCrossbowDie(x.drawWeight), mult = getCrossbowMultiplier(x.drawWeight);
    out.push({ key: `xbow:${x.id}`, kind: 'ranged', name: x.name, dice: less(getCrossbowAttackDice(c)), range: CROSSBOW_RANGE,
      damage: { kind: 'perSuccess', sides: parseDieSides(die), count: 1, mult, label: `${die} × ${mult}` } });
  }
  for (const g of c.firearms ?? []) {
    const ammo = getLoadedAmmo(g), round = getLoadedRound(g);
    out.push({
      key: `gun:${g.id}`, kind: 'ranged', name: g.name, dice: less(getGunAttackDice(c, g)), range: GUN_RANGE[g.receiver] ?? GUN_RANGE_DEFAULT, gunId: g.id,
      damage: ammo && round
        ? { kind: 'gun', sides: ammo.sides, count: ammo.count, mult: 1, roundMult: round.multiplier, baseInjury: ammo.baseInjury, label: `${ammo.count}D${ammo.sides} by hit tier` }
        : { kind: 'gun', sides: 6, count: 1, mult: 1, roundMult: 1, label: '1D6 by hit tier' },
      blocked: getRoundsLeft(g) <= 0 ? 'Empty: reload it on the Weapons tab' : !ammo ? 'No ammunition chosen' : undefined,
    });
  }
  return out;
}

/** First guess: a spell's attack roll is the caster's Magic roll dice (less injuries), rolled when it is cast. */
export const spellAttackDice = (c: Character) => Math.max(0, getMagicRollDice(c) - getTotalInjuryDiceLoss(c.injuries));

// ── Defenses a character has ─────────────────────────────────────────────────

export interface DefenseOption {
  key: string;
  name: string;
  dice: number;
  /** Dice that count from 3 (a sword's defense advantage). */
  advDice: number;
  /** Automatic successes (a sword's Challenge to Hit). */
  guaranteed: number;
  /** Disadvantage from a negative skill (0 to 2). */
  disLvl: number;
  note?: string;
}

function skillDefense(c: Character, key: 'acrobatics' | 'intuition', name: string, attr: 'dex' | 'wis', note: string): DefenseOption {
  const combined = effAttr(c, attr) + effSkill(c, key);
  const autoFail = combined <= -5;
  const disLvl = combined <= -3 ? 2 : combined <= -1 ? 1 : 0;
  return { key, name, dice: autoFail ? 0 : Math.max(3, 3 + combined), advDice: 0, guaranteed: 0, disLvl, note: autoFail ? 'Auto-fail' : note };
}

/** First guess at what a target can defend with:
 * - any attack: Dodge, an Acrobatics roll;
 * - a melee attack: also Parry with one of its own melee weapons (that weapon's attack dice, with a sword's defense
 *   advantage dice and Challenge to Hit);
 * - a spell: also Resist, an Intuition roll. */
export function defenseOptions(c: Character, kind: AttackKind): DefenseOption[] {
  const out: DefenseOption[] = [skillDefense(c, 'acrobatics', 'Dodge', 'dex', 'Acrobatics')];
  if (kind === 'melee') {
    for (const w of c.weapons ?? []) {
      const m = meleeAttackDice(c, w);
      if (!m.linked || m.dice <= 0) continue;
      out.push({ key: `parry:${w.id}`, name: `Parry with ${w.name}`, dice: m.dice, advDice: m.advDice, guaranteed: m.challenge, disLvl: 0,
        note: [m.advDice ? `advantage on ${m.advDice}` : '', m.challenge ? `+${m.challenge} Challenge to Hit` : ''].filter(Boolean).join(', ') || undefined });
    }
  }
  if (kind === 'magic') out.push(skillDefense(c, 'intuition', 'Resist', 'wis', 'Intuition'));
  return out;
}

// ── One attack, from roll to damage ──────────────────────────────────────────

export type ExchangeStage = 'defend' | 'damage' | 'miss' | 'done';
const STAGE_RANK: Record<ExchangeStage, number> = { defend: 0, damage: 1, miss: 2, done: 2 };

export interface RollRecord { name: string; dice: number; rolls: number[]; successes: number; threshold: number }

/** One attack on the map, shared live with everyone in the campaign (nothing is saved). */
export interface CombatExchange {
  id: string;
  at: number;
  /** The user who made the attack (they roll its damage). */
  senderId: string;
  attackerId: string;
  targetId: string;
  kind: AttackKind;
  /** Metres between the two when the attack was made. */
  gap: number;
  attack: RollRecord;
  damage: DamageSpec;
  /** The target's roll; `by` says if it was rolled, typed in from real dice, or skipped. */
  defense?: RollRecord & { by: 'roll' | 'typed' | 'none' };
  /** Hit or miss, the successes the attack won by, and for a firearm its hit tier. */
  outcome?: { hit: boolean; net: number; tier?: HitTierKey };
  /** The damage roll and where it landed. */
  dmg?: { rolls: number[]; total: number; formula: string; location?: InjuryLocation };
  /** What the target's sheet took, said by the screen that runs the target. */
  applied?: { auto: boolean; note: string };
  stage: ExchangeStage;
}

/** The defense is in: hit or miss. A firearm uses its hit tiers with the defense roll as the Challenge to Hit (matching
 * it is a graze); every other attack must beat the defense (a tie goes to the defender). A spell that hits does its
 * set damage at once. */
export function resolveDefense(ex: CombatExchange, defense: NonNullable<CombatExchange['defense']>): CombatExchange {
  if (ex.defense) return ex;
  const a = ex.attack.successes, d = defense.successes;
  if (ex.damage.kind === 'gun') {
    const tier = getHitTier(a, d).key;
    const hit = tier !== 'miss';
    return { ...ex, defense, outcome: { hit, net: Math.max(0, a - d), tier }, stage: hit ? 'damage' : 'miss' };
  }
  const hit = a > d;
  const next: CombatExchange = { ...ex, defense, outcome: { hit, net: Math.max(0, a - d) }, stage: hit ? 'damage' : 'miss' };
  if (hit && ex.damage.kind === 'fixed') {
    const amount = Math.round(ex.damage.amount ?? 0);
    return { ...next, dmg: { rolls: [], total: amount, formula: `${amount} spell damage` }, stage: 'done' };
  }
  return next;
}

/** The attacker rolls damage. */
export function rollExchangeDamage(ex: CombatExchange, location: InjuryLocation): CombatExchange {
  if (!ex.outcome?.hit || ex.dmg) return ex;
  const s = ex.damage;
  const rolls = Array.from({ length: Math.max(1, s.count) }, () => rollDie(s.sides));
  const sum = rolls.reduce((p, q) => p + q, 0);
  let total = 0, formula = '';
  if (s.kind === 'gun') {
    const td = getTierDamage(ex.outcome.tier ?? 'graze', s.roundMult ?? 1, s.baseInjury);
    const mult = td?.multiplier ?? 1;
    total = Math.round(sum * mult);
    formula = `${s.count}D${s.sides} (${sum}) × ${mult} for a ${hitTierLabel(ex.outcome.tier ?? 'graze').toLowerCase()}`;
  } else if (s.kind === 'fixed') {
    total = Math.round(s.amount ?? 0);
    formula = `${total} spell damage`;
  } else {
    total = Math.round(sum * s.mult * ex.outcome.net);
    formula = `${s.count > 1 ? `${s.count}D${s.sides}` : `D${s.sides}`} (${sum}) × ${s.mult} × ${ex.outcome.net} won by`;
  }
  return { ...ex, dmg: { rolls, total, formula, location }, stage: 'done' };
}

/** What the target's sheet takes from a finished attack: the damage off its health, and (for a weapon) the successes it
 * won by against the armor where it landed, which can wear the armor down and leave an injury, like "Apply hit". */
export function applyHit(c: Character, ex: CombatExchange): { character: Character; note: string } {
  if (!ex.dmg) return { character: c, note: '' };
  const before = c.hitPoints.current;
  const hp = Math.max(0, before - ex.dmg.total);
  let next: Character = { ...c, hitPoints: { ...c.hitPoints, current: hp } };
  const parts = [`${ex.dmg.total} damage (health ${before} → ${hp})`];
  const loc = ex.dmg.location;
  if (loc && ex.kind !== 'magic' && ex.outcome) {
    const res = resolveHitVsArmor(next, ex.outcome.net, loc, false);
    if (res.armorDegradeTarget) next = { ...next, armor: applyArmorDegrade(next, res.armorDegradeTarget) };
    if (res.injuryLevel !== 'none') {
      const inj = (next.injuries ?? {}) as Record<string, unknown>;
      const list = Array.isArray(inj[loc]) ? (inj[loc] as string[]) : [];
      next = { ...next, injuries: { ...(next.injuries as object), [loc]: [...list, res.injuryLevel] } as Character['injuries'] };
      parts.push(INJURY_LEVELS[res.injuryLevel as Exclude<typeof res.injuryLevel, 'none'>].label);
    } else if (res.armorValue > 0) {
      parts.push(res.absorbed ? `armor ${res.armorValue} stopped any injury` : 'no injury');
    }
    if (res.armorDegradeTarget) parts.push('armor worn down');
  }
  if (hp === 0) parts.push('down to 0 health');
  return { character: next, note: parts.join(', ') };
}

/** Two copies of the same attack (from this screen and from someone else's): the further along wins, and a roll made
 * once is never replaced. */
export function mergeExchange(a: CombatExchange | undefined, b: CombatExchange): CombatExchange {
  if (!a) return b;
  const ahead = STAGE_RANK[b.stage] >= STAGE_RANK[a.stage] ? b : a;
  return {
    ...ahead,
    defense: a.defense ?? b.defense,
    outcome: a.defense ? a.outcome : b.outcome ?? a.outcome,
    dmg: a.dmg ?? b.dmg,
    applied: a.applied ?? b.applied,
  };
}

// ── Reading an attack sent by someone else ───────────────────────────────────

const clampN = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const num = (v: unknown, lo: number, hi: number, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? clampN(v, lo, hi) : d);
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const dice = (v: unknown, sides = 100) => (Array.isArray(v) ? v.slice(0, 60).map(d => num(d, 1, sides, 1)) : []);
const STAGES: ExchangeStage[] = ['defend', 'damage', 'miss', 'done'];
const KINDS: AttackKind[] = ['melee', 'ranged', 'magic'];
const TIERS: HitTierKey[] = ['miss', 'graze', 'flesh', 'solid', 'vital'];

function parseRoll(v: unknown): RollRecord | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  return { name: str(r.name, 80), dice: num(r.dice, 0, 60), rolls: dice(r.rolls, 6), successes: num(r.successes, 0, 100), threshold: num(r.threshold, 3, 6, 4) };
}

/** Reads an attack sent by someone else, ignoring anything that is not one. */
export function parseExchange(raw: unknown): CombatExchange | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const attack = parseRoll(r.attack);
  const dm = (r.damage ?? {}) as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.attackerId !== 'string' || typeof r.targetId !== 'string' || !attack) return null;
  const stage = STAGES.includes(r.stage as ExchangeStage) ? (r.stage as ExchangeStage) : 'defend';
  const def = parseRoll(r.defense);
  const by = (r.defense as Record<string, unknown> | undefined)?.by;
  const out = r.outcome as Record<string, unknown> | undefined;
  const dg = r.dmg as Record<string, unknown> | undefined;
  const ap = r.applied as Record<string, unknown> | undefined;
  return {
    id: r.id.slice(0, 40), at: num(r.at, 0, 1e15), senderId: str(r.senderId, 80), attackerId: r.attackerId.slice(0, 80), targetId: r.targetId.slice(0, 80),
    kind: KINDS.includes(r.kind as AttackKind) ? (r.kind as AttackKind) : 'melee', gap: num(r.gap, 0, 500), attack,
    damage: {
      kind: dm.kind === 'gun' || dm.kind === 'fixed' ? dm.kind : 'perSuccess', sides: num(dm.sides, 2, 100, 6), count: num(dm.count, 1, 20, 1), mult: num(dm.mult, 0, 100, 1),
      roundMult: dm.roundMult === undefined ? undefined : num(dm.roundMult, 0, 100, 1), baseInjury: dm.baseInjury === undefined ? undefined : num(dm.baseInjury, 0, 10),
      amount: dm.amount === undefined ? undefined : num(dm.amount, 0, 100000), label: str(dm.label, 60),
    },
    defense: def ? { ...def, by: by === 'typed' || by === 'none' ? by : 'roll' } : undefined,
    outcome: out ? { hit: !!out.hit, net: num(out.net, 0, 100), tier: TIERS.includes(out.tier as HitTierKey) ? (out.tier as HitTierKey) : undefined } : undefined,
    dmg: dg ? { rolls: dice(dg.rolls), total: num(dg.total, 0, 1000000), formula: str(dg.formula, 120), location: INJURY_LOCATIONS.includes(dg.location as InjuryLocation) ? (dg.location as InjuryLocation) : undefined } : undefined,
    applied: ap ? { auto: !!ap.auto, note: str(ap.note, 200) } : undefined,
    stage,
  };
}

export const newExchangeId = () => `x${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
