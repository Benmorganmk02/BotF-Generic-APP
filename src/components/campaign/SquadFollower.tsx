import { useEffect } from 'react';
import { useChar } from '../../context/CharacterContext';
import { useBattleCombat } from '../../context/BattleCombatContext';
import type { SquadOrder } from '../../context/BattleCombatContext';
import { attackOptions } from '../../utils/combat';
import { useAttackPlan } from './useAttackPlan';

// each member makes each squad attack once, even if its card is put back on the page
const handled = new Set<string>();

/** Sits inside a squad member's card (shown or not): when the squad's leader attacks, this member makes the same attack
 * with its own sheet, by exactly the rules of the Attack tab (useAttackPlan). */
export default function SquadFollower({ id }: { id: string }) {
  const link = useBattleCombat();
  const order = link?.squadOrder;
  if (!order || !order.members.includes(id) || handled.has(`${order.id}:${id}`)) return null;
  return <FollowOrder key={order.id} order={order} id={id} />;
}

function FollowOrder({ order, id }: { order: SquadOrder; id: string }) {
  const { character: c } = useChar();
  const link = useBattleCombat()!;
  const attackers = link.meleeAttackers(id);
  const targets = order.targetIds.filter(t => t !== id);
  const opponents = Math.max(1, new Set([...targets, ...attackers]).size);
  const options = attackOptions(c, opponents);
  // the same weapon (same key), else one with the same name, else its first ready weapon of the same kind (first guess)
  const match = options.find(o => o.key === order.key) ?? options.find(o => o.name === order.name && !o.blocked) ?? options.find(o => o.kind === order.kind && !o.blocked);
  const fought = match?.kind === 'melee' ? link.foughtThisRound(id) : [];
  const plan = useAttackPlan({
    key: match?.key ?? '', adv: order.adv, targeted: order.targeted, loc: order.loc, typedDiff: order.typedDiff,
    targetIds: targets.filter(t => !fought.includes(t)), pulls: order.pulls, faWant: order.faWant, faSecond: order.faSecond, noPenalty: order.noPenalty, opponents,
  });
  useEffect(() => {
    const k = `${order.id}:${id}`;
    if (handled.has(k)) return;
    handled.add(k);
    if (!match) { link.squadDone?.(order.id, id, `no ${order.kind} weapon`); return; }
    if (plan.why) { link.squadDone?.(order.id, id, plan.why); return; }
    plan.roll();
    link.squadDone?.(order.id, id, null);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
