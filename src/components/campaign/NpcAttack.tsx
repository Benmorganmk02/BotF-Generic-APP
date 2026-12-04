import { useEffect, useRef, useState } from 'react';
import { InjuryPenaltyNote, useInjuryPenalty } from '../sheet/InjuryPenalty';
import { useChar } from '../../context/CharacterContext';
import { useCombat } from '../../context/CombatContext';
import { useBattleCombat } from '../../context/BattleCombatContext';
import type { Advantage } from '../../context/DiceRollContext';
import { getRoundsLeft } from '../../utils/gunData';
import { attackOptions, targetsInReach, rollPool, newExchangeId, rangeDifficulty, DEFAULT_LOCATION, multiTargetPenalty, targetsNote, isSingleShot, singleShotRolls, singleShotPenalty, burstBullets, rollBurst, targetPenalty, shotTimeUsed, shotStaminaCost, fullAutoAttacks, fullAutoNote, fullAutoMaxTargets } from '../../utils/combat';
import FireModePicker from '../sheet/FireModePicker';
import type { CombatExchange } from '../../utils/combat';
import { INJURY_LOCATIONS, INJURY_LOCATION_LABELS } from '../../types/character';
import type { InjuryLocation } from '../../types/character';
import { Button } from '@/components/ui/button';
import { Crosshair, Dices, Sparkles } from 'lucide-react';
import { toast } from 'sonner';

const KIND_LABEL = { melee: 'Melee', ranged: 'Ranged', magic: 'Magic' } as const;
const ADV: { key: Advantage; label: string }[] = [
  { key: 'normal', label: 'Normal' }, { key: 'advantage', label: 'Advantage' }, { key: 'disadvantage', label: 'Disadvantage' },
];

/** The Attack tab on a character card: pick a weapon, pick a target within its reach (here or by tapping the map), and
 * roll. The target's screen is asked for a defense roll; the result and the damage roll show under the map. */
export default function NpcAttack({ onOpenMagic, locked }: {
  onOpenMagic?: () => void;
  /** Set when it is not this character's turn to act: everything can be set up and checked (weapon, targets, dice),
   * only the attack itself waits. The text says why. */
  locked?: string;
}) {
  const { character: c, setCharacter } = useChar();
  const { opponents, setOpponents, inCombat, actionsLeft, spendAction, noMultiPenalty: noPenalty, setNoMultiPenalty: setNoPenalty } = useCombat();
  const link = useBattleCombat();
  const myId = c.cloudId ?? c.id;
  const battle = link?.battle ?? null;
  const onMap = !!battle?.active && battle.tokens.some(t => t.id === myId);
  const options = attackOptions(c, opponents);
  const [key, setKey] = useState<string>(() => options.find(o => !o.blocked)?.key ?? options[0]?.key ?? '');
  const [adv, setAdv] = useState<Advantage>('normal');
  // A targeted attack aims at a chosen spot; any other attack lands on the torso
  const [targeted, setTargeted] = useState(false);
  const [loc, setLoc] = useState<InjuryLocation>('head');
  // A ranged attack's difficulty to hit: typed in by hand (empty: worked out from the range)
  const [typedDiff, setTypedDiff] = useState('');
  const typed = typedDiff.trim() === '' || !Number.isFinite(Number(typedDiff)) ? null : Math.max(0, Math.round(Number(typedDiff)));
  const chosen = options.find(o => o.key === key) ?? null;
  const targeting = link?.targeting?.attackerId === myId ? link.targeting : null;
  const targetIds = targeting?.targetIds ?? [];
  // The multi-target rule: -2 attack dice for the first added target, -1 for each after (unless a weapon or ability says otherwise)
  // The opponent counter (a Greatsword's dice per extra opponent) follows the number of targets picked here
  // Melee attackers declared against this character count as its targets too (only the picked ones are hit)
  const attackers = (link?.meleeAttackers(myId) ?? []).filter(id => !targetIds.includes(id));
  // single-shot ranged weapons roll once per target: melee attackers are not shots, so they do not count there
  const singleShot = !!chosen && isSingleShot(chosen);
  // a burst: one roll, one attack per bullet, all at one target (one burst's bullets can't be split across targets)
  const burst = chosen?.kind === 'ranged' && !!chosen.burst;
  // semi-auto and burst: Familiarity sets the shots (or bursts) this round; each target added takes one shot's time
  const volley = chosen?.kind === 'ranged' ? chosen.volley ?? null : null;
  const perTarget = singleShot || burst || !!volley;
  // how many shots (or bursts) go at each picked target (missing: 1)
  const [pulls, setPulls] = useState<Record<string, number>>({});
  // full-auto: how many bullets to fire (every 2 are an attack)
  const fullAuto = chosen?.kind === 'ranged' ? chosen.fullAuto ?? null : null;
  const [faWant, setFaWant] = useState(6);
  // with 2 targets (Familiarity 2+): how many of the attacks (the last ones) go at the 2nd
  const [faSecond, setFaSecond] = useState(1);
  const engaged = perTarget ? targetIds.length : targetIds.length + attackers.length;
  useEffect(() => { if (targeting && engaged !== opponents) setOpponents(Math.max(1, engaged)); }, [engaged, !!targeting]); // eslint-disable-line react-hooks/exhaustive-deps

  // While an attack is chosen here, the map shows its reach around this character
  const range = chosen?.range;
  const label = chosen?.name;
  useEffect(() => {
    if (!link || !onMap || range === undefined) return;
    link.setTargeting({ attackerId: myId, range, label, targetIds: link.targeting?.attackerId === myId ? link.targeting.targetIds : [] });
  }, [range, label, onMap, myId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => link?.clearTargeting(myId), []); // eslint-disable-line react-hooks/exhaustive-deps

  // When this character's turn to act comes and it declared an attack, the declared weapon and targets are picked here
  const decl = link?.declared(myId);
  const usedDecl = useRef<number>(0);
  useEffect(() => {
    if (!link || !onMap || !decl || decl.kind !== 'attack' || usedDecl.current === decl.at || !link.actingNow(myId)) return;
    usedDecl.current = decl.at;
    const o = decl.attack ? options.find(x => x.key === decl.attack) : undefined;
    if (o) setKey(o.key);
    // anyone it already fought with its defense roll this round is done: its roll was its attack on them
    const fought = link.foughtThisRound(myId);
    const ids = decl.targets.filter(id => battle!.tokens.some(t => t.id === id) && !fought.includes(id));
    link.setTargeting({ attackerId: myId, range: (o ?? chosen)?.range ?? 0, label: (o ?? chosen)?.name, targetIds: ids });
  }); // eslint-disable-line react-hooks/exhaustive-deps

  if (!link) return null;
  if (!onMap) {
    return <p className="text-xs text-muted-foreground italic">Put {c.name} on the battle map to attack from here. (The GM adds characters from the Map panel.)</p>;
  }

  const targets = chosen ? targetsInReach(battle!, myId, chosen.range) : [];
  // one melee roll each: anyone it already fought with its defense roll this round can't be attacked again in melee
  const fought = chosen?.kind === 'melee' ? link.foughtThisRound(myId) : [];
  const picked = targetIds.filter(id => !fought.includes(id)).map(id => targets.find(t => t.token.id === id)).filter((t): t is NonNullable<typeof t> => !!t);
  const target = picked[0];
  const outOfReach = picked.find(t => !t.inRange);
  // a tap adds a target, or takes it off again: several targets are one attack roll against all of them
  const pick = (id: string) => link.setTargeting({ attackerId: myId, range: chosen?.range ?? 0, label: chosen?.name, targetIds: targetIds.includes(id) ? targetIds.filter(k => k !== id) : [...targetIds, id] });
  // everyone it counts as fighting: who it attacks now, plus everyone who declared a melee attack on it
  const engagedNow = perTarget ? picked.length : new Set([...picked.map(t => t.token.id), ...link.meleeAttackers(myId)]).size;
  // melee and automatic firearms: one roll against everyone, less the multi-target penalty. Single-shot ranged: one
  // roll per target, each later target at fewer dice and more disadvantage (the first is rolled as normal).
  const shots = chosen && singleShot && !volley ? singleShotRolls(chosen.dice, picked.length, chosen.freeTargets ?? 0, noPenalty) : [];
  const penalty = chosen && !perTarget ? multiTargetPenalty(engagedNow, chosen.freeTargets ?? 0, noPenalty) : 0;
  const dice = chosen ? Math.max(0, chosen.dice - penalty) : 0;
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
    : outOfReach ? `${link.nameOf(outOfReach.token.id)} is out of reach (${outOfReach.gap} m, reach ${chosen.range} m)` : noAction ? 'No action left this turn'
    : gun && getRoundsLeft(gun) < roundsNeeded ? `Only ${getRoundsLeft(gun)} round${getRoundsLeft(gun) === 1 ? '' : 's'} loaded for ${roundsNeeded} shots` : (locked ?? '');

  const difficulty = chosen?.kind === 'ranged' && target ? rangeDifficulty(target.gap, chosen.range) : null;

  const roll = () => {
    if (!chosen || !target || why) return;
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
    const r = rollPool(dice, adv);
    const name = picked.length > 1 ? `${chosen.name} (${picked.length} targets${penalty ? `, -${penalty}` : ''})` : chosen.name;
    for (const t of picked) link.attack(make(t, name, dice, r));
  };

  return (
    <div className="space-y-2">
      {options.length === 0 ? (
        <p className="text-xs text-muted-foreground italic">No weapons yet. Add them on the full sheet.</p>
      ) : (
        <div className="rounded-md border border-border bg-muted/20 divide-y divide-border/50" role="radiogroup" aria-label="Attack">
          {options.map(o => (
            <button key={o.key} role="radio" aria-checked={o.key === key} onClick={() => setKey(o.key)}
              className={`w-full flex items-center gap-x-3 gap-y-0.5 flex-wrap px-2.5 py-1.5 text-left text-xs ${o.key === key ? 'bg-primary/15' : 'hover:bg-muted/50'}`}>
              <span className={`h-3 w-3 rounded-full border shrink-0 ${o.key === key ? 'border-primary bg-primary' : 'border-muted-foreground'}`} />
              <span className="font-semibold text-foreground flex-1 min-w-[7rem] truncate">{o.name}</span>
              <span className="text-muted-foreground">{KIND_LABEL[o.kind]} · reach {o.range} m</span>
              <span><span className="text-muted-foreground">Atk </span><span className="font-bold text-foreground">{o.dice}d6</span> <InjuryPenaltyNote /></span>
              <span><span className="text-muted-foreground">Dmg </span><span className="font-bold text-foreground">{o.damage.label}</span></span>
              {o.blocked && <span className="w-full text-[11px] text-destructive">{o.blocked}</span>}
            </button>
          ))}
        </div>
      )}

      <button onClick={onOpenMagic} className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground">
        <Sparkles className="h-3 w-3" />Spells: aim and cast them from the Magic tab. A damaging spell lands on everyone it hits.
      </button>

      {chosen && (
        <div className="space-y-1">
          <p className="flex items-center gap-1 text-xs font-semibold text-muted-foreground"><Crosshair className="h-3.5 w-3.5" />Targets <span className="font-normal">(or tap tokens on the map; pick several to attack them all with one roll)</span></p>
          {targets.length === 0 ? <p className="text-xs text-muted-foreground italic">Nobody else is on the map.</p> : (
            <div className="flex flex-wrap gap-1.5">
              {targets.map(t => (
                <Button key={t.token.id} size="sm" variant={targetIds.includes(t.token.id) && !fought.includes(t.token.id) ? 'default' : 'outline'} disabled={fought.includes(t.token.id) || (!t.inRange && !targetIds.includes(t.token.id))} aria-pressed={targetIds.includes(t.token.id)}
                  className={`h-7 text-xs gap-1 ${t.enemy ? '' : 'border-dashed'}`} onClick={() => pick(t.token.id)}
                  title={t.inRange ? `${t.gap} m away` : `${t.gap} m away: out of reach`}>
                  {link.nameOf(t.token.id)}<span className={t.inRange ? 'opacity-70' : ''}>{t.gap} m</span>{!t.enemy && <span className="opacity-70">(ally)</span>}
                </Button>
              ))}
            </div>
          )}
          {chosen.kind === 'melee' && link.meleeRoll(myId) && (
            <p className="text-[11px] text-amber-400">Uses this round's melee roll: {link.meleeRoll(myId)!.successes} successes. One melee roll each: it is not rolled again.</p>
          )}
          {link.foughtThisRound(myId).length > 0 && (
            <p className="text-[11px] text-muted-foreground">Already fought {link.foughtThisRound(myId).map(id => link.nameOf(id)).join(', ')} this round: the defense roll was the attack (one melee roll each).</p>
          )}
          {attackers.length > 0 && (
            <p className="text-[11px] text-amber-400">Attacked in melee by {attackers.map(id => link.nameOf(id)).join(', ')}: they count as targets for the multi-target rule, but your attack only hits who you pick.</p>
          )}
          {engagedNow > 1 && (
            <div className="flex items-center gap-2 flex-wrap text-[11px]">
              <span className={penalty || burst || (singleShot && !noPenalty) ? 'text-amber-400 font-semibold' : 'text-muted-foreground'}>{targetsNote(chosen, engagedNow, noPenalty)}</span>
{(
              <label className="flex items-center gap-1 cursor-pointer text-muted-foreground" title="Tick this when a weapon or ability removes the multi-target penalty">
                <input type="checkbox" className="h-3 w-3 accent-primary" checked={noPenalty} onChange={e => setNoPenalty(e.target.checked)} />A weapon or ability removes the penalty
              </label>
              )}
            </div>
          )}
        </div>
      )}

      {gun && <FireModePicker gun={gun} />}
      {fullAuto && gun && (
        <div className="space-y-1 text-[11px]" data-full-auto>
          <div className="flex items-center gap-1 flex-wrap text-foreground">Bullets
            <Button size="sm" variant="outline" className="h-5 w-5 p-0 text-xs" aria-label="Fewer bullets" disabled={faBullets <= 1} onClick={() => setFaWant(faBullets - 1)}>-</Button>
            <span className="font-bold w-5 text-center">{faBullets}</span>
            <Button size="sm" variant="outline" className="h-5 w-5 p-0 text-xs" aria-label="More bullets" disabled={faBullets >= getRoundsLeft(gun)} onClick={() => setFaWant(faBullets + 1)}>+</Button>
          </div>
          {faTwo && faAttacks.length >= 2 && (
            <div className="flex items-center gap-1 flex-wrap text-foreground">Attacks at {link.nameOf(picked[1].token.id)}
              <Button size="sm" variant="outline" className="h-5 w-5 p-0 text-xs" aria-label="Fewer at the 2nd target" disabled={faSecond <= 1} onClick={() => setFaSecond(Math.min(faSecond, faAttacks.length - 1) - 1)}>-</Button>
              <span className="font-bold w-5 text-center">{Math.min(faSecond, faAttacks.length - 1)}</span>
              <Button size="sm" variant="outline" className="h-5 w-5 p-0 text-xs" aria-label="More at the 2nd target" disabled={faSecond >= faAttacks.length - 1} onClick={() => setFaSecond(faSecond + 1)}>+</Button>
              <span className="text-muted-foreground">(the last ones; each loses 1 more die)</span>
            </div>
          )}
          <p className="text-muted-foreground">{fullAutoNote(faBullets, fullAuto.familiarity, fullAuto.profLevel, faTwo ? faSecond : 0)}. {fullAutoMaxTargets(fullAuto.familiarity) >= 2 ? 'Up to 2 targets.' : 'One target (2 from Familiarity 2).'}</p>
        </div>
      )}
      {volley && picked.length > 0 && (
        <div className="space-y-1 text-[11px]" data-volley>
          <p className={timeUsed > volley.shots ? 'text-destructive font-semibold' : 'text-muted-foreground'}>
            {burst ? 'Bursts' : 'Shots'} this round: {timeUsed} of {volley.shots} used ({volley.label} Familiarity {volley.familiarity}; {volley.switchShots ? `turning to another target takes one ${burst ? 'burst' : 'shot'}'s time` : 'retargeting is free while rechambering'}){staminaCost > 0 ? `. Costs ${staminaCost} stamina.` : ''}
          </p>
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {picked.map((t, i) => (
              <span key={t.token.id} className="flex items-center gap-1 text-foreground">
                {link.nameOf(t.token.id)}
                <Button size="sm" variant="outline" className="h-5 w-5 p-0 text-xs" aria-label="Fewer" disabled={pullsFor(t.token.id) <= 1} onClick={() => setPulls(m => ({ ...m, [t.token.id]: pullsFor(t.token.id) - 1 }))}>-</Button>
                <span className="font-bold">{pullsFor(t.token.id)}</span>
                <Button size="sm" variant="outline" className="h-5 w-5 p-0 text-xs" aria-label="More" onClick={() => setPulls(m => ({ ...m, [t.token.id]: pullsFor(t.token.id) + 1 }))}>+</Button>
                <span className="text-muted-foreground">{burst ? 'burst' : 'shot'}{pullsFor(t.token.id) === 1 ? '' : 's'} at {volleyDice(i)}d6{volleyPen(i).disLvl ? `, dis ${volleyPen(i).disLvl}` : ''}</span>
              </span>
            ))}
          </div>
        </div>
      )}
      {chosen?.kind === 'ranged' && (
        <div className="flex items-center gap-2 flex-wrap text-xs">
          <label className="flex items-center gap-1.5 text-foreground">Difficulty to hit
            <input type="number" inputMode="numeric" min={0} value={typedDiff} onChange={e => setTypedDiff(e.target.value)} placeholder={difficulty !== null ? String(difficulty) : 'auto'}
              aria-label="Difficulty to hit" className="h-7 w-14 rounded-md border border-input bg-background px-1.5 text-xs text-center" />
          </label>
          {difficulty !== null && (
            <span className="text-muted-foreground">{typed !== null ? <>Set to <span className="font-bold text-foreground">{typed}</span>{picked.length > 1 ? ' for every target' : ''}.</> : <>Empty uses the range: <span className="font-bold text-foreground">{difficulty}</span>{picked.length > 1 ? ` for ${link.nameOf(target!.token.id)}` : ''} ({target!.gap} m of {chosen.range} m).</>} The target can raise it with Acrobatics or Intuition.</span>
          )}
        </div>
      )}

      <div className="flex items-center gap-2 flex-wrap text-xs">
        <label className="flex items-center gap-1.5 cursor-pointer text-foreground">
          <input type="checkbox" className="h-3.5 w-3.5 accent-primary" checked={targeted} onChange={e => setTargeted(e.target.checked)} />Targeted attack
        </label>
        {targeted ? (
          <select value={loc} onChange={e => setLoc(e.target.value as InjuryLocation)} className="h-7 rounded-md border border-input bg-background px-1.5 text-xs" aria-label="Aim at">
            {INJURY_LOCATIONS.map(l => <option key={l} value={l}>{INJURY_LOCATION_LABELS[l]}</option>)}
          </select>
        ) : <span className="text-muted-foreground">Lands on the torso</span>}
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <div className="inline-flex rounded-md border border-border overflow-hidden" role="radiogroup" aria-label="Advantage">
          {ADV.map(a => (
            <button key={a.key} role="radio" aria-checked={adv === a.key} onClick={() => setAdv(a.key)}
              className={`px-2 py-1 text-[11px] font-medium ${adv === a.key ? 'bg-primary text-primary-foreground' : 'bg-muted/40 text-muted-foreground hover:bg-muted'}`}>{a.label}</button>
          ))}
        </div>
        <Button size="sm" className="h-8 gap-1" disabled={!!why} onClick={roll}>
          <Dices className="h-4 w-4" />Attack{chosen && target ? ` ${picked.length > 1 ? `${picked.length} targets` : link.nameOf(target.token.id)}` : ''}{chosen ? ` (${fullAuto ? `${faBullets} bullets, ${faAttacks.map(a => `${Math.max(0, dice - a.dicePenalty)}d6`).join(' / ')}` : volley ? `${totalPulls} ${burst ? 'burst' : 'shot'}${totalPulls === 1 ? '' : 's'}${picked.length > 1 ? `, ${picked.map((_, i) => `${volleyDice(i)}d6`).join(' / ')}` : `, ${dice}d6`}` : singleShot && shots.length > 1 ? shots.map(x => `${x.dice}d6`).join(' / ') : `${dice}d6`})` : ''}
        </Button>
        {why && <span className="text-[11px] text-muted-foreground">{why}</span>}
      </div>
      <p className="text-[11px] text-muted-foreground">
        The target rolls back on their screen (melee against melee; Acrobatics or Intuition against a shot). The result and your damage roll show under the map.{inCombat ? ' An attack uses your action for the turn.' : ''}
      </p>
    </div>
  );
}
