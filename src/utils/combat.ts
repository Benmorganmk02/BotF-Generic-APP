/** Combat on the campaign battle map: a character picks an attack, picks a target in range, rolls; the target rolls a
 * defense; the app works out hit or miss; the attacker rolls damage and the target's sheet takes it.
 *
 * Every rule here that the game has not settled yet is a first guess, marked "First guess" so it is easy to find. */
import type { BattleState, BattleToken } from './battle';
import { TOKEN_SIZE } from './battle';
import type { Character, InjuryLocation, Weapon } from '../types/character';
import { INJURY_LOCATIONS } from '../types/character';
import { effAttr, effSkill, getProfDice, getBowAttackDice, getCrossbowAttackDice } from './mechanics';
import { getWeaponModifier, getTotalMultiplierForHandedness, getMultiplierDisplay, getDamageDie, parseDieSides, HEAD_CATEGORIES } from './weaponData';
import { getWeaponProficiency, getSwordProfDef, getSwordBonusTotals, getSwordBonusDice } from './swordData';
import { getBowMultiplier, getBowDie, getCrossbowMultiplier, getCrossbowDie } from './rangedData';
import { getGunAttackDice, getLoadedAmmo, getLoadedRound, getRoundsLeft, getHitTier, getTierDamage, hitTierLabel, gunIsFullAuto, gunIsBurst, gunUsesFamiliarity } from './gunData';
import type { HitTierKey } from './gunData';
import { computeEffectiveThreshold } from '../context/DiceRollContext';
import type { Advantage } from '../context/DiceRollContext';
import { getTotalInjuryDiceLoss, injuryAttackPenalty, resolveHitVsArmor, applyArmorDegrade, findArmorDegradeTarget, getArmorForLocation, ARMOR_SLOTS_FOR_LOCATION, INJURY_LEVELS, addInjuryTo, isInstantKill } from './armorInjury';
import { combatStr } from './mechanics';
import { weaponFreeTargets } from './multiTarget';
import { gunVolley, gunFamiliarity, gunProfLevel } from './gunFamiliarity';
import { MELEE_MAX_GAP, weaponLength } from './engagement';
import type { WeaponLength } from './engagement';
export { multiTargetPenalty, multiTargetNote, weaponFreeTargets, singleShotPenalty, singleShotRolls, singleShotNote, isSingleShot, rollsPerTarget, targetsNote } from './multiTarget';
export { FAMILIARITY_MAX, semiTargetPenalty, targetPenalty, targetRolls, targetNote, fullAutoAttacks, fullAutoNote, fullAutoFreeBullets, fullAutoMaxTargets, shotTimeUsed, shotStaminaCost, gunFamiliarity, gunProfLevel, gunVolley } from './gunFamiliarity';
export { BURST_ROUNDS, burstBullets, burstNote, rollBurst, readBurst } from './burstFire';

/** Dodging and resisting spells are built but switched off for now (open combat: melee is an opposed melee roll, and
 * spells land). Turn them on here. */
export const DODGE_ENABLED = false;
export const RESIST_ENABLED = false;

/** The armor a hit really meets, after its armor pierce (a firearm round's AP: + takes armor off, - adds to it). */
export const effectiveArmor = (armor: number, ap = 0) => (armor > 0 ? Math.max(0, armor - ap) : 0);

/** The armor protecting one spot on a sheet (0 when the sheet is not known). */
export const armorAt = (c: Character | null, loc: InjuryLocation) => (c ? getArmorForLocation(c, loc) : 0);

/** Where an attack lands when it is not a targeted attack. */
export const DEFAULT_LOCATION: InjuryLocation = 'torso';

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
/** Every melee weapon reaches the Melee range (2 squares between tiles); outside a weapon's own ranges it attacks
 * with disadvantage (utils/engagement). */
export const MELEE_REACH = MELEE_MAX_GAP;
export const BOW_RANGE = 60;
export const CROSSBOW_RANGE = 50;
export const GUN_RANGE: Record<string, number> = { rimfire: 30, handgun: 25, smg: 30, carbine: 60, rifle: 120 };
export const GUN_RANGE_DEFAULT = 40;

/** Cover the target is behind, for a ranged attack. First guess: partial cover +1 to the difficulty, heavy cover +2. */
export type Cover = 'none' | 'partial' | 'heavy';
export const COVER_INFO: Record<Cover, { label: string; add: number }> = {
  none: { label: 'No cover', add: 0 }, partial: { label: 'Partial cover', add: 1 }, heavy: { label: 'Heavy cover', add: 2 },
};
/** First guess at a ranged attack's base difficulty to hit, by how far away the target is out of the weapon's range:
 * up to a quarter of it 1, up to half 2, further 3. Cover adds to it. */
export function rangeDifficulty(gap: number, range: number): number {
  if (gap <= range / 4) return 1;
  if (gap <= range / 2) return 2;
  return 3;
}

/** The two sides on the map: the players with their friendly NPCs, and the hostile NPCs. */
export const sideOf = (t: Pick<BattleToken, 'kind' | 'hostile'>) => (t.kind === 'npc' && t.hostile ? 'foe' : 'party');

/** Who a character could attack with this reach: everyone else on the map, each with its distance and whether it is in range. */
export function targetsInReach(b: BattleState, attackerId: string, range: number): { token: BattleToken; gap: number; inRange: boolean; enemy: boolean }[] {
  const me = b.tokens.find(t => t.id === attackerId);
  if (!me) return [];
  return b.tokens.filter(t => t.id !== attackerId && !t.down)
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
  /** Armor pierce of a firearm's round: positive takes that much off the armor it meets, negative (hollow points) adds. */
  ap?: number;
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
  /** Extra targets this attack can add without the multi-target penalty (a Greatsword's "additional opponent for free"). */
  freeTargets?: number;
  /** A firearm on full-auto: several targets share one roll (the melee rule). Other ranged weapons roll per target. */
  automatic?: boolean;
  /** A firearm on burst: one roll, one attack per bullet (utils/burstFire). */
  burst?: boolean;
  /** An automatic firearm on semi-auto or burst: the Familiarity rules (utils/gunFamiliarity) set how many shots it has
   * this round and the dice it loses at each extra target. */
  volley?: NonNullable<ReturnType<typeof gunVolley>>;
  /** A firearm on full-auto: choose the bullets; every 2 are an attack (fullAutoAttacks in utils/gunFamiliarity). */
  fullAuto?: { familiarity: number; profLevel: number };
  /** A melee weapon's length: the engagement ranges it works at without disadvantage (utils/engagement). */
  length?: WeaponLength;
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
  const loss = injuryAttackPenalty(c);
  const less = (n: number) => Math.max(0, n - loss);
  const out: AttackOption[] = [];
  for (const w of c.weapons ?? []) {
    const m = meleeAttackDice(c, w, opponents);
    const grip = w.handedness === '1h2h' ? (w.currentGrip ?? '1h') : w.handedness;
    const heads = w.heads.filter(h => h.category && h.subType);
    const range = MELEE_REACH, length = weaponLength(w);
    const freeTargets = weaponFreeTargets(c, w);
    const list = heads.length ? heads : [null];
    list.forEach((h, i) => {
      const cat = h ? HEAD_CATEGORIES.find(x => x.id === h.category) : undefined;
      const die = h ? getDamageDie(h.category, h.subType) : 'D4';
      const mult = h ? getTotalMultiplierForHandedness(h.category, h.subType, grip) : 1;
      out.push({
        key: `melee:${w.id}:${i}`, kind: 'melee', name: heads.length > 1 ? `${w.name} (${cat?.label ?? 'head'})` : w.name,
        dice: less(m.dice), range,
        damage: { kind: 'perSuccess', sides: parseDieSides(die), count: 1, mult, label: `${die} × ${h ? getMultiplierDisplay(h.category, h.subType, grip) : '1'}` },
        blocked: m.linked ? undefined : 'No proficiency linked (set it on the full sheet)', freeTargets, length,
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
      key: `gun:${g.id}`, kind: 'ranged', name: g.name, burst: gunIsBurst(g) || undefined,
      fullAuto: gunIsFullAuto(g) ? { familiarity: gunFamiliarity(c, g), profLevel: gunProfLevel(c, g) } : undefined,
      volley: gunUsesFamiliarity(g) ? gunVolley(c, g) ?? undefined : undefined, dice: less(getGunAttackDice(c, g)), range: GUN_RANGE[g.receiver] ?? GUN_RANGE_DEFAULT, gunId: g.id,
      damage: ammo && round
        ? { kind: 'gun', sides: ammo.sides, count: ammo.count, mult: 1, roundMult: round.multiplier, baseInjury: ammo.baseInjury, ap: round.ap || undefined, label: `${ammo.count}D${ammo.sides} by hit tier${round.ap ? `, AP ${round.ap > 0 ? '+' : ''}${round.ap}` : ''}` }
        : { kind: 'gun', sides: 6, count: 1, mult: 1, roundMult: 1, label: '1D6 by hit tier' },
      blocked: getRoundsLeft(g) <= 0 ? 'Empty: reload it on the Weapons tab' : !ammo ? 'No ammunition chosen' : undefined,
    });
  }
  return out;
}

/** A spell has no attack roll (the magic roll already went into its mana). Its strength is in points: one per 10 damage
 * (the bolt's mana plus each mana of empowerment). A shield point or a defense success cancels one point. */
export const SPELL_POINT_DAMAGE = 10;
/** Healing stays at 6 HP per mana (first guess: only spell damage went up to 10). */
export const SPELL_HEAL_PER_MANA = 6;
export const spellPoints = (damage: number) => Math.max(0, Math.round(damage / SPELL_POINT_DAMAGE));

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

/** What a target can defend with in open combat:
 * - a melee attack: an opposed melee roll with one of its own melee weapons (that weapon's attack dice, with a sword's
 *   defense advantage dice and Challenge to Hit), or bare hands (3 + Strength) when it has none;
 * - a ranged attack: an Acrobatics or Intuition roll that can raise the shot's difficulty;
 * - Dodge and spell Resist only while they are switched on (DODGE_ENABLED, RESIST_ENABLED). */
export function defenseOptions(c: Character, kind: AttackKind): DefenseOption[] {
  const out: DefenseOption[] = [];
  if (kind === 'melee') {
    // a melee defense is the character's melee roll (one melee roll each: it can be its attack too), so injuries take
    // their dice off it like any attack
    const loss = injuryAttackPenalty(c);
    const hurt = loss ? `-${loss} from injuries` : '';
    for (const w of c.weapons ?? []) {
      const m = meleeAttackDice(c, w);
      if (!m.linked || m.dice <= 0) continue;
      out.push({ key: `melee:${w.id}`, name: `Melee with ${w.name}`, dice: Math.max(0, m.dice - loss), advDice: m.advDice, guaranteed: m.challenge, disLvl: 0,
        note: [m.advDice ? `advantage on ${m.advDice}` : '', m.challenge ? `+${m.challenge} Challenge to Hit` : '', hurt].filter(Boolean).join(', ') || undefined });
    }
    if (!out.length) out.push({ key: 'melee:bare', name: 'Melee, bare hands', dice: Math.max(loss ? 0 : 1, 3 + combatStr(c) - loss), advDice: 0, guaranteed: 0, disLvl: 0, note: ['3 + Strength', hurt].filter(Boolean).join(', ') });
    if (DODGE_ENABLED) out.push(skillDefense(c, 'acrobatics', 'Dodge', 'dex', 'Acrobatics'));
  } else if (kind === 'ranged') {
    out.push(skillDefense(c, 'acrobatics', 'Acrobatics', 'dex', 'DEX'));
    out.push(skillDefense(c, 'intuition', 'Intuition', 'wis', 'WIS'));
  } else {
    if (DODGE_ENABLED) out.push(skillDefense(c, 'acrobatics', 'Dodge', 'dex', 'Acrobatics'));
    if (RESIST_ENABLED) out.push(skillDefense(c, 'intuition', 'Resist', 'wis', 'Intuition'));
  }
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
  /** Where it lands: the torso, or the spot a targeted attack aimed at. */
  location: InjuryLocation;
  targeted?: boolean;
  /** A ranged attack's difficulty to hit before the defender's roll: from the range, plus cover. */
  difficulty?: { base: number; cover: Cover };
  /** The target's roll; `by` says if it was rolled, typed in from real dice, or skipped. */
  defense?: RollRecord & { by: 'roll' | 'typed' | 'none' };
  /** Hit or miss; the successes it won by; the armor where it lands and how many successes got past it; for a ranged
   * attack the difficulty it had to beat; for a firearm its hit tier. */
  outcome?: { hit: boolean; net: number; armor: number; through: number; challenge?: number; tier?: HitTierKey };
  /** The damage roll and where it landed. */
  dmg?: { rolls: number[]; total: number; formula: string; location?: InjuryLocation };
  /** What the target's sheet took, said by the screen that runs the target. */
  applied?: { auto: boolean; note: string };
  stage: ExchangeStage;
  /** Melee in the turn order: the target had declared a melee attack on the attacker, so its defense roll was also its
   * attack (one melee roll each). The value says which round, so its own attack on that round skips this attacker. */
  mutual?: string;
  /** This exchange is that counter: the defender won the opposed roll and its extra successes hit the attacker. */
  counter?: boolean;
  /** The turn order round it was made in (empty outside a turn order). */
  rk?: string;
  /** The target's Shield spell: the points it had and how many this attack used up (each cancels one success, or one
   * point of a spell). */
  shield?: { had: number; used: number };
  /** The target went down to 0 health taking it (its screen says so; the GM's screen greys it out on the map). */
  down?: boolean;
  /** One bullet of a burst: every bullet of the same burst shares `id`; the target's one defense roll counts against all
   * of its bullets aimed at it. */
  burst?: { id: string; bullet: number; of: number };
  /** An opportunity attack (utils/opportunity): a reaction, its own roll with advantage; it is not the attacker's melee
   * roll for the round, and the defender can't counter it. */
  opportunity?: boolean;
}

/** The defense is in (with the armor where the attack lands, read from the target's sheet): hit or miss.
 * - Melee: opposed melee rolls; equal successes cancel out, so the attacker must roll more.
 * - Ranged: the defender's Acrobatics or Intuition successes raise the difficulty if they beat it (first guess: the
 *   higher of the two counts); the shot must beat it. A firearm uses its hit tiers against it (matching it is a graze).
 * - The successes it won by then meet the armor: what armor stops does no damage but still wears the armor down.
 * - A shield (Shield spell) cancels successes first, one per point. A spell has points (one per 10 damage), not an attack
 *   roll: shield points and defense successes (Resist, when switched on) each cancel one; the rest does 10 damage each. */
export function resolveDefense(ex0: CombatExchange, defense: NonNullable<CombatExchange['defense']>, armor: number, shield = 0): CombatExchange {
  if (ex0.defense) return ex0;
  // A Shield spell goes first: each point cancels one success of the attack (or one point of a spell) and is used up
  const had = Math.max(0, Math.round(shield));
  const used = Math.min(had, ex0.attack.successes);
  const ex: CombatExchange = used > 0 ? { ...ex0, shield: { had, used } } : ex0;
  const a = ex0.attack.successes - used, d = defense.successes;
  if (ex.kind === 'magic') {
    // a spell: its points, less the shield, less one per success of a defense roll (Resist, when it is switched on)
    const left = Math.max(0, a - (defense.by === 'none' ? 0 : d));
    const per = ex.attack.successes > 0 ? (ex.damage.amount ?? 0) / ex.attack.successes : SPELL_POINT_DAMAGE;
    if (left <= 0) return { ...ex, defense, outcome: { hit: false, net: 0, armor: 0, through: 0 }, stage: 'miss' };
    const amount = Math.round(left * per);
    const blocked = ex.attack.successes - left;
    return { ...ex, defense, outcome: { hit: true, net: left, armor: 0, through: 0 }, dmg: { rolls: [], total: amount, formula: blocked > 0 ? `${left} of ${ex.attack.successes} spell points × ${Math.round(per)}` : `${amount} spell damage` }, stage: 'done' };
  }
  const challenge = ex.difficulty ? Math.max(ex.difficulty.base + COVER_INFO[ex.difficulty.cover].add, d) : d;
  // armor pierce (a firearm's round) changes the armor the hit meets
  const eff = effectiveArmor(armor, ex.damage.ap);
  if (ex.damage.kind === 'gun') {
    const margin = a - challenge;
    if (a <= 0 || margin < 0) return { ...ex, defense, outcome: { hit: false, net: 0, armor, through: 0, challenge, tier: 'miss' }, stage: 'miss' };
    // armor works like on any weapon: the successes it won by must get past it (matching it is stopped). What gets
    // through sets the hit tier; stopped, it does no damage but still wears the armor down.
    if (eff > 0 && margin <= eff) return { ...ex, defense, outcome: { hit: true, net: margin, armor, through: 0, challenge }, dmg: { rolls: [], total: 0, formula: `armor ${eff} stopped all ${margin}`, location: ex.location }, stage: 'done' };
    const through = margin - eff;
    const tier = getHitTier(challenge + through, challenge).key;
    return { ...ex, defense, outcome: { hit: true, net: margin, armor, through, challenge, tier }, stage: 'damage' };
  }
  const net = Math.max(0, a - challenge);
  const through = Math.max(0, net - eff);
  const outcome = { hit: net > 0, net, armor, through, ...(ex.difficulty ? { challenge } : {}) };
  if (!outcome.hit) return { ...ex, defense, outcome, stage: 'miss' };
  // stopped by armor: no damage, but the armor takes it
  if (through === 0) return { ...ex, defense, outcome, dmg: { rolls: [], total: 0, formula: `armor ${eff} stopped all ${net}`, location: ex.location }, stage: 'done' };
  return { ...ex, defense, outcome, stage: 'damage' };
}

/** The attacker rolls damage. */
export function rollExchangeDamage(ex: CombatExchange, location: InjuryLocation = ex.location): CombatExchange {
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
    total = Math.round(sum * s.mult * ex.outcome.through);
    formula = `${s.count > 1 ? `${s.count}D${s.sides}` : `D${s.sides}`} (${sum}) × ${s.mult} × ${ex.outcome.through} past armor`;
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
  const parts = [ex.dmg.total > 0 ? `${ex.dmg.total} damage (health ${before} → ${hp})` : 'no damage'];
  const loc = ex.dmg.location;
  if (loc && ex.kind !== 'magic' && ex.outcome) {
    // armor pierce counts against the armor here too (the successes meet less armor, or more for hollow points)
    const raw = getArmorForLocation(next, loc) > 0 ? Math.max(0, ex.outcome.net + Math.min(ex.damage.ap ?? 0, getArmorForLocation(next, loc))) : ex.outcome.net;
    const res = resolveHitVsArmor(next, raw, loc, false);
    // armor that stops a hit is still worn down by it
    // armor-piercing rounds (positive AP) go through armor without destroying it: they never wear it down
    const piercing = (ex.damage.ap ?? 0) > 0;
    const wear = piercing ? null : res.armorDegradeTarget ?? (ex.outcome.net > 0 && res.armorValue > 0 ? findArmorDegradeTarget(next, ARMOR_SLOTS_FOR_LOCATION[loc], false) : null);
    if (wear) next = { ...next, armor: applyArmorDegrade(next, wear) };
    if (res.injuryLevel !== 'none') {
      next = addInjuryTo(next, loc, res.injuryLevel);
      if (isInstantKill(res.injuryLevel)) {
        parts[0] = `Instant Kill: health ${before} → 0`;
      } else {
        parts.push(INJURY_LEVELS[res.injuryLevel as Exclude<typeof res.injuryLevel, 'none'>].label);
      }
    } else if (res.armorValue > 0) {
      parts.push(res.absorbed ? `armor ${res.armorValue} stopped any injury` : 'no injury');
    }
    if (wear) parts.push('armor worn down');
  }
  if (next.hitPoints.current === 0 && !parts[0].startsWith('Instant Kill')) parts.push('down to 0 health');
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
    shield: a.defense ? a.shield : b.shield ?? a.shield,
    down: a.down || b.down || undefined,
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
      amount: dm.amount === undefined ? undefined : num(dm.amount, 0, 100000), ap: dm.ap === undefined ? undefined : num(dm.ap, -20, 20), label: str(dm.label, 60),
    },
    defense: def ? { ...def, by: by === 'typed' || by === 'none' ? by : 'roll' } : undefined,
    outcome: out ? { hit: !!out.hit, net: num(out.net, 0, 100), armor: num(out.armor, 0, 100), through: num(out.through, 0, 100), challenge: out.challenge === undefined ? undefined : num(out.challenge, 0, 100), tier: TIERS.includes(out.tier as HitTierKey) ? (out.tier as HitTierKey) : undefined } : undefined,
    location: INJURY_LOCATIONS.includes(r.location as InjuryLocation) ? (r.location as InjuryLocation) : DEFAULT_LOCATION, targeted: !!r.targeted,
    difficulty: r.difficulty && typeof r.difficulty === 'object' ? { base: num((r.difficulty as Record<string, unknown>).base, 0, 20), cover: (['none', 'partial', 'heavy'] as Cover[]).includes((r.difficulty as Record<string, unknown>).cover as Cover) ? (r.difficulty as Record<string, unknown>).cover as Cover : 'none' } : undefined,
    dmg: dg ? { rolls: dice(dg.rolls), total: num(dg.total, 0, 1000000), formula: str(dg.formula, 120), location: INJURY_LOCATIONS.includes(dg.location as InjuryLocation) ? (dg.location as InjuryLocation) : undefined } : undefined,
    applied: ap ? { auto: !!ap.auto, note: str(ap.note, 200) } : undefined,
    stage,
    mutual: typeof r.mutual === 'string' ? r.mutual.slice(0, 80) : undefined,
    counter: r.counter === true ? true : undefined,
    rk: typeof r.rk === 'string' ? r.rk.slice(0, 80) : undefined,
    shield: r.shield && typeof r.shield === 'object' ? { had: num((r.shield as Record<string, unknown>).had, 0, 1000), used: num((r.shield as Record<string, unknown>).used, 0, 1000) } : undefined,
    down: r.down === true ? true : undefined,
    opportunity: r.opportunity === true ? true : undefined,
  };
}

export const newExchangeId = () => `x${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
