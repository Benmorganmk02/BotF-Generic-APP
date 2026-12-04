/** Burst fire, in one place: the sheet's firearm cards, the campaign NPC cards, the battle map's Attack tab and the
 * declarations all use these.
 *
 * A burst is 3 rounds. It is one roll that makes one attack per bullet: the same dice are read once for each bullet.
 * The 1st bullet is read as normal, the 2nd with disadvantage (one level: 5+), the 3rd with double disadvantage (two
 * levels: 6 only). Advantage or disadvantage chosen for the roll shifts every bullet the same way.
 * Amdrick (2026-12-04): the 2nd and 3rd bullets also lose dice (first guess: 1 and 2 dice, read as the roll without its
 * last dice). Bursts follow the semi-auto Familiarity rules (utils/gunFamiliarity): shots per round, the shot's time to
 * turn to another target, and the extra-target dice loss.
 *
 * Confirmed by Amdrick (2026-12-04): each bullet is its own hit, so it checks armor and rolls damage on its own; a burst
 * uses 3 rounds, and with fewer loaded it fires only as many bullets as there are rounds; a burst fires at ONE target
 * (its bullets can't be split across targets); the target makes one defense roll against the whole burst. */
import { computeEffectiveThreshold, type Advantage } from './diceThreshold';

export const BURST_ROUNDS = 3;

/** Disadvantage levels of bullet `index` (from 0): 0, 1, 2. */
export const burstBulletDis = (index: number) => Math.max(0, index);
/** Dice bullet `index` (from 0) loses: 0, 1, 2 (first guess). */
export const burstBulletDiceLoss = (index: number) => Math.max(0, index);

/** How many bullets a burst fires with this many rounds loaded (3, or fewer when the magazine runs low). */
export const burstBullets = (roundsLeft: number) => Math.max(0, Math.min(BURST_ROUNDS, Math.floor(roundsLeft)));

export interface BurstBullet { bullet: number; disLvl: number; threshold: number; successes: number; /** dice this bullet lost */ lost: number }

/** Reads one roll once per bullet. `inherentDis` is disadvantage the whole roll already has; `advDice` dice count from 3
 * and `guaranteed` successes are added to every bullet (the dice roller's own rules). */
export function readBurst(dice: number[], bullets: number, advantage: Advantage = 'normal', inherentDis = 0, advDice = 0, guaranteed = 0): BurstBullet[] {
  return Array.from({ length: Math.max(0, bullets) }, (_, i) => {
    const disLvl = burstBulletDis(i);
    const threshold = computeEffectiveThreshold(advantage, inherentDis + disLvl);
    const lost = Math.min(dice.length, burstBulletDiceLoss(i));
    const read = dice.slice(0, dice.length - lost);
    const rolled = read.reduce((s, d, k) => s + (d >= (k < advDice ? Math.min(3, threshold) : threshold) ? 1 : 0), 0);
    return { bullet: i + 1, disLvl, threshold, successes: rolled + guaranteed, lost };
  });
}

/** Rolls a burst: one pool of d6, read once per bullet. */
export function rollBurst(count: number, bullets: number, advantage: Advantage = 'normal'): { dice: number[]; bullets: BurstBullet[] } {
  const dice = Array.from({ length: Math.max(0, Math.floor(count)) }, () => Math.floor(Math.random() * 6) + 1);
  return { dice, bullets: readBurst(dice, bullets, advantage) };
}

const ORD = ['1st', '2nd', '3rd'];
const thresholdText = (t: number) => (t >= 6 ? '6 only' : `${t}+`);

/** In words: "3-round burst, one roll: 1st bullet as normal (4+), 2nd with disadvantage (5+), 3rd with double
 * disadvantage (6 only)". */
export function burstNote(bullets = BURST_ROUNDS): string {
  const parts = Array.from({ length: Math.max(1, bullets) }, (_, i) => {
    const t = computeEffectiveThreshold('normal', burstBulletDis(i));
    const how = i === 0 ? 'as normal' : `${i === 1 ? 'with disadvantage' : i === 2 ? 'with double disadvantage' : `with ${i} disadvantage`} and -${burstBulletDiceLoss(i)} ${burstBulletDiceLoss(i) === 1 ? 'die' : 'dice'}`;
    return `${ORD[i] ?? `${i + 1}th`} bullet ${how} (${thresholdText(t)})`;
  });
  return `${bullets < BURST_ROUNDS ? `${bullets}-round burst (only ${bullets} loaded)` : `${BURST_ROUNDS}-round burst`}, one roll: ${parts.join(', ')}`;
}
