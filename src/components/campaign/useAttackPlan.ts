import { useChar } from '../../context/CharacterContext';
import { useCombat } from '../../context/CombatContext';
import { useBattleCombat } from '../../context/BattleCombatContext';
import { engagementBetween, rangeDis, ENGAGEMENT_LABELS, WEAPON_LENGTH_LABELS } from '../../utils/engagement';
import type { Advantage } from '../../context/DiceRollContext';
import { getRoundsLeft } from '../../utils/gunData';
import { attackOptions, targetsInReach, rollPool, newExchangeId, rangeDifficulty, DEFAULT_LOCATION, multiTargetPenalty, isSingleShot, singleShotRolls, singleShotPenalty, burstBullets, rollBurst, targetPenalty, shotTimeUsed, shotStaminaCost, fullAutoAttacks, fullAutoMaxTargets } from '../../utils/combat';
import type { CombatExchange } from '../../utils/combat';
import type { InjuryLocation } from '../../types/character';
import { toast } from 'sonner';

/** Everything a character's map attack needs, picked on its Attack tab (or handed on by its squad's leader). */
export interface AttackChoice {
  key: string; adv: Advantage; targeted: boolean; loc: InjuryLocation;
  /** A ranged attack's difficulty to hit, typed in (empty: worked out from the range). */
  typedDiff: string;
  targetIds: string[];
  /** Semi-auto and burst: shots (or bursts) at each target. */
  pulls: Record<string, number>;
  /** Full-auto: bullets wanted, and how many attacks go at a 2nd target. */
  faWant: number; faSecond: number;
  /** A weapon or ability removes the multi-target penalty. */
  noPenalty: boolean;
  /** How many opponents it counts as fighting (sets dice that depend on it). */
  opponents: number;
  /** Set when it may not attack now (not its turn to act): the reason. */
  locked?: string;
}

/** One map attack, worked out from the choices and the character's own sheet: the dice, every rule that changes them
 * (multi-target, single shots, Familiarity volleys, bursts, full-auto), why it can't be made yet, and
 * `roll`, which makes it (spending the action, the ammo and any stamina). The Attack tab and a squad's members both use
 * it, so a squad attack follows exactly the same rules as one character's attack. */
export function useAttackPlan(choice: AttackChoice) {
  const { key, adv, targeted, loc, typedDiff, targetIds, pulls, faWant, faSecond, noPenalty, opponents, locked } = choice;
  const { character: c, setCharacter } = useChar();
  const { inCombat, actionsLeft, spendAction } = useCombat();
  const link = useBattleCombat();
  const myId = c.cloudId ?? c.id;
  const battle = link?.battle ?? null;
  const onMap = !!battle?.active && battle.tokens.some(t => t.id === myId);
  const options = attackOptions(c, opponents);
  const typed = typedDiff.trim() === '' || !Number.isFinite(Number(typedDiff)) ? null : Math.max(0, Math.round(Number(typedDiff)));
  const chosen = options.find(o => o.key === key) ?? null;
  // The multi-target rule: -2 attack dice for the first added target, -1 for each after (unless a weapon or ability says otherwise)
  // The opponent counter follows the number of targets picked here
  // Melee attackers declared against this character count as its targets too (only the picked ones are hit)
  const attackers = (link?.meleeAttackers(myId) ?? []).filter(id => !targetIds.includes(id));
  // single-shot ranged weapons roll once per target: melee attackers are not shots, so they do not count there
  const singleShot = !!chosen && isSingleShot(chosen);
  // a burst: one roll, one attack per bullet, all at one target (one burst's bullets can't be split across targets)
  const burst = chosen?.kind === 'ranged' && !!chosen.burst;
  // semi-auto and burst: Familiarity sets the shots (or bursts) this round; each target added takes one shot's time
  const volley = chosen?.kind === 'ranged' ? chosen.volley ?? null : null;
  const perTarget = singleShot || burst || !!volley;
  // full-auto: how many bullets to fire (every 2 are an attack)
  const fullAuto = chosen?.kind === 'ranged' ? chosen.fullAuto ?? null : null;
  const engaged = perTarget ? targetIds.length : targetIds.length + attackers.length;

  const targets = chosen && link && onMap ? targetsInReach(battle!, myId, chosen.range) : [];
  // one melee roll each: anyone it already fought with its defense roll this round can't be attacked again in melee
  const fought = chosen?.kind === 'melee' && link ? link.foughtThisRound(myId) : [];
  const picked = targetIds.filter(id => !fought.includes(id)).map(id => targets.find(t => t.token.id === id)).filter((t): t is NonNullable<typeof t> => !!t);
  const target = picked[0];
  const outOfReach = picked.find(t => !t.inRange);
  // a tap adds a target, or takes it off again: several targets are one attack roll against all of them
  const pick = (id: string) => link?.setTargeting({ attackerId: myId, range: chosen?.range ?? 0, label: chosen?.name, targetIds: targetIds.includes(id) ? targetIds.filter(k => k !== id) : [...targetIds, id] });
  // everyone it counts as fighting: who it attacks now, plus everyone who declared a melee attack on it
  const engagedNow = perTarget ? picked.length : new Set([...picked.map(t => t.token.id), ...(link?.meleeAttackers(myId) ?? [])]).size;
  // melee and automatic firearms: one roll against everyone, less the multi-target penalty. Single-shot ranged: one
  // roll per target, each later target at fewer dice and more disadvantage (the first is rolled as normal).
  const shots = chosen && singleShot && !volley ? singleShotRolls(chosen.dice, picked.length, chosen.freeTargets ?? 0, noPenalty) : [];
  const penalty = chosen && !perTarget ? multiTargetPenalty(engagedNow, chosen.freeTargets ?? 0, noPenalty) : 0;
  const dice = chosen ? Math.max(0, chosen.dice - penalty) : 0;
  // engagement ranges (utils/engagement): a melee weapon outside its ranges attacks with disadvantage (one shared roll:
  // the worst range among the targets counts)
  const meTok = battle?.tokens.find(t => t.id === myId);
  const len = chosen?.kind === 'melee' ? chosen.length : undefined;
  const badRange = len && meTok ? picked.map(t => engagementBetween(meTok, t.token)).filter(r => rangeDis(len, r) > 0).sort((a, b) => rangeDis(len, b) - rangeDis(len, a))[0] ?? null : null;
  const rangeLvl = badRange && len ? rangeDis(len, badRange) : 0;
  const hilt = { disLvl: rangeLvl, note: badRange && len ? `${WEAPON_LENGTH_LABELS[len]} at ${ENGAGEMENT_LABELS[badRange]}: ${rangeLvl >= 2 ? 'double ' : ''}disadvantage` : '' };
  const gun = chosen?.gunId ? (c.firearms ?? []).find(g => g.id === chosen.gunId) : undefined;
  // a burst fires 3 bullets (fewer when the magazine is low, for a single burst), all at one target
  const bullets = gun && burst ? burstBullets(getRoundsLeft(gun)) : 0;
  const pullsFor = (id: string) => Math.max(1, pulls[id] ?? 1);
  const totalPulls = picked.reduce((n, t) => n + pullsFor(t.token.id), 0);
  const timeUsed = volley ? shotTimeUsed(picked.map(t => pullsFor(t.token.id)), volley.switchShots) : 0;
  // shots past the free ones cost 1 stamina each (bolt-action Familiarity 2 and 4)
  const staminaCost = volley ? shotStaminaCost(timeUsed, volley.freeShots) : 0;
  const volleyPen = (i: number) => (volley ? targetPenalty(volley.kind, i, volley.profLevel, noPenalty) : { dice: 0, disLvl: 0 });
  const volleyDice = (i: number) => Math.max(0, dice - volleyPen(i).dice);
  const faBullets = gun && fullAuto ? Math.max(1, Math.min(faWant, getRoundsLeft(gun))) : 0;
  const faTwo = !!fullAuto && picked.length === 2 && fullAutoMaxTargets(fullAuto.familiarity) >= 2;
  const faAttacks = fullAuto ? fullAutoAttacks(faBullets, fullAuto.familiarity, fullAuto.profLevel, faTwo ? faSecond : 0) : [];
  const roundsNeeded = gun ? (fullAuto ? faBullets : volley ? (burst ? (totalPulls <= 1 ? Math.max(1, bullets) : totalPulls * 3) : Math.max(1, totalPulls)) : singleShot ? Math.max(1, picked.length) : 1) : 0;
  const noAction = inCombat && actionsLeft <= 0;
  const why = !chosen ? 'Pick an attack' : chosen.blocked ? chosen.blocked : !target ? 'Pick a target' : fullAuto && picked.length > fullAutoMaxTargets(fullAuto.familiarity) ? (fullAutoMaxTargets(fullAuto.familiarity) === 1 ? 'Full-auto fires at one target below Familiarity 2: pick just one' : 'Full-auto fires at 2 targets at most') : fullAuto && faTwo && faAttacks.length < 2 ? 'Fire at least 3 bullets to reach a 2nd target' : volley && timeUsed > volley.shots ? `That takes ${timeUsed} ${burst ? 'bursts' : 'shots'}' time; ${volley.label} Familiarity ${volley.familiarity} gives ${volley.shots} this round` : staminaCost > c.stamina.current ? `Needs ${staminaCost} stamina (${c.stamina.current} left)` : dice <= 0 ? 'No dice to roll'
    : outOfReach ? `${link?.nameOf(outOfReach.token.id)} is out of reach (${outOfReach.gap} m, reach ${chosen.range} m)` : noAction ? 'No action left this turn'
    : gun && getRoundsLeft(gun) < roundsNeeded ? `Only ${getRoundsLeft(gun)} round${getRoundsLeft(gun) === 1 ? '' : 's'} loaded for ${roundsNeeded} shots` : (locked ?? '');

  const difficulty = chosen?.kind === 'ranged' && target ? rangeDifficulty(target.gap, chosen.range) : null;

  const roll = () => {
    if (!link || !chosen || !target || why) return;
    if (inCombat && !spendAction()) { toast.error('No action left this turn', { description: 'New Turn gives it back.' }); return; }
    if (chosen.gunId) {
      const gid = chosen.gunId;
      setCharacter(p => ({ ...p, firearms: (p.firearms ?? []).map(x => (x.id === gid ? { ...x, rounds: Math.max(0, getRoundsLeft(x) - roundsNeeded) } : x)) }));
    }
    const make = (t: (typeof picked)[number], name: string, n: number, r: ReturnType<typeof rollPool>): CombatExchange => {
      const diff = chosen.kind === 'ranged' ? (typed ?? rangeDifficulty(t.gap, chosen.range)) : null;
      return {
        id: newExchangeId(), at: Date.now(), senderId: '', attackerId: myId, targetId: t.token.id, kind: chosen.kind, gap: t.gap,
        attack: { name, dice: n, rolls: r.dice, successes: r.successes, threshold: r.threshold },
        damage: chosen.damage, stage: 'defend',
        location: targeted ? loc : DEFAULT_LOCATION, targeted,
        ...(diff !== null ? { difficulty: { base: diff, cover: 'none' as const } } : {}),
      };
    };
    // semi-auto and burst (the Familiarity rules): every shot (or burst) at a target rolls that target's dice, less 2 per
    // extra target (less Proficiency); a burst is one roll read once per bullet. One defense roll per target covers all
    // the shots it takes from this attack.
    // full-auto: every 2 bullets are an attack with its own roll, later ones losing dice and (past the Familiarity's
    // free bullets) gaining disadvantage; one defense roll covers them all
    if (fullAuto) {
      const id = newExchangeId();
      faAttacks.forEach(a => {
        const n = Math.max(0, dice - a.dicePenalty);
        const r = rollPool(n, adv, { disLvl: a.disLvl });
        const extra = [a.dicePenalty ? `-${a.dicePenalty} dice` : '', a.disLvl ? `${a.disLvl} disadvantage` : ''].filter(Boolean).join(', ');
        link.attack({ ...make(a.target === 2 && picked[1] ? picked[1] : target, `${chosen.name} (full-auto, attack ${a.attack} of ${faAttacks.length}${a.target === 2 ? ', 2nd target -1 die' : ''}, ${a.bullets} bullet${a.bullets === 1 ? '' : 's'}${extra ? `, ${extra}` : ''})`, n, r), burst: { id, bullet: a.attack, of: faAttacks.length } });
      });
      return;
    }
    if (volley) {
      if (staminaCost > 0) setCharacter(p => ({ ...p, stamina: { ...p.stamina, current: Math.max(0, p.stamina.current - staminaCost) } }));
      const id = newExchangeId();
      let left = gun ? getRoundsLeft(gun) : Infinity;
      picked.forEach((t, i) => {
        const n = volleyDice(i);
        const pen = dice - n;
        const count = pullsFor(t.token.id);
        let k = 0;
        for (let pull = 1; pull <= count; pull++) {
          const tag = `${count > 1 ? ` ${pull} of ${count}` : ''}${picked.length > 1 ? `, target ${i + 1}${pen ? ` -${pen} dice` : ''}` : ''}`;
          if (burst) {
            const nb = burstBullets(left);
            left -= nb;
            const r = rollBurst(n, nb, adv);
            r.bullets.forEach(b => {
              const name = `${chosen.name} (burst${tag}, bullet ${b.bullet} of ${nb}${b.disLvl ? `, ${b.disLvl === 1 ? 'disadvantage' : 'double disadvantage'}, -${b.lost} dice` : ''})`;
              link.attack({ ...make(t, name, n, { dice: r.dice, successes: b.successes, threshold: b.threshold }), burst: { id, bullet: ++k, of: count * nb } });
            });
          } else {
            left -= 1;
            const dis = volleyPen(i).disLvl;
            const r = rollPool(n, adv, { disLvl: dis });
            link.attack({ ...make(t, `${chosen.name} (${volley.label.toLowerCase()}${tag ? `, shot${tag}` : ''}${dis ? `, ${dis} disadvantage` : ''})`, n, r), burst: { id, bullet: ++k, of: count } });
          }
        }
      });
      return;
    }
    // single-shot ranged: each target gets its own roll (one shot each)
    if (singleShot) {
      picked.forEach((t, i) => {
        const s = shots[i];
        const r = rollPool(s.dice, adv, { disLvl: s.disLvl });
        const p = singleShotPenalty(i, chosen.freeTargets ?? 0, noPenalty);
        const name = picked.length > 1 ? `${chosen.name} (shot ${i + 1} of ${picked.length}${p.disLvl ? `, -${p.dice} dice, ${p.disLvl} disadvantage` : ''})` : chosen.name;
        link.attack(make(t, name, s.dice, r));
      });
      return;
    }
    // one roll against every target; each target defends against it on its own
    const r = rollPool(dice, adv, { disLvl: hilt.disLvl });
    const tags = [picked.length > 1 ? `${picked.length} targets${penalty ? `, -${penalty}` : ''}` : '', hilt.note].filter(Boolean).join('; ');
    const name = tags ? `${chosen.name} (${tags})` : chosen.name;
    for (const t of picked) link.attack(make(t, name, dice, r));
  };

  return { c, myId, battle, onMap, options, chosen, typed, attackers, singleShot, burst, volley, perTarget, fullAuto, engaged, targets, fought, picked, target, outOfReach, pick,
    engagedNow, shots, penalty, dice, hilt, gun, bullets, pullsFor, totalPulls, timeUsed, staminaCost, volleyPen, volleyDice,
    faBullets, faTwo, faAttacks, why, difficulty, roll };
}
