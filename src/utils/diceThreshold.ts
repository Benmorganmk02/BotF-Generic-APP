/** Advantage on a d6 pool roll, and the success threshold it gives. Lives here (not in the dice context) so rule files
 * can use it without importing the context. */
export type Advantage = 'normal' | 'advantage' | 'disadvantage';

/** Net disadvantage level → success threshold */
export function computeEffectiveThreshold(advantage: Advantage, inherentDisadvLvl = 0): number {
  const chosenLevel = advantage === 'advantage' ? -1 : advantage === 'disadvantage' ? 1 : 0;
  const net = inherentDisadvLvl + chosenLevel;
  if (net <= -1) return 3;
  if (net === 0)  return 4;
  if (net === 1)  return 5;
  return 6;
}
