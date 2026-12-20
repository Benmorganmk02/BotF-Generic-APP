import { useEffect, useRef, useState } from 'react';
import { InjuryPenaltyNote } from '../sheet/InjuryPenalty';
import { useChar } from '../../context/CharacterContext';
import { useCombat } from '../../context/CombatContext';
import { useBattleCombat } from '../../context/BattleCombatContext';
import type { Advantage } from '../../context/DiceRollContext';
import { getRoundsLeft } from '../../utils/gunData';
import { attackOptions, targetsNote, fullAutoNote, fullAutoMaxTargets } from '../../utils/combat';
import { followersOf } from '../../utils/squads';
import FireModePicker from '../sheet/FireModePicker';
import { INJURY_LOCATIONS, INJURY_LOCATION_LABELS } from '../../types/character';
import type { InjuryLocation } from '../../types/character';
import { useAttackPlan } from './useAttackPlan';
import { Button } from '@/components/ui/button';
import { Crosshair, Dices, Sparkles, Users } from 'lucide-react';

const KIND_LABEL = { melee: 'Melee', ranged: 'Ranged', magic: 'Magic' } as const;
const ADV: { key: Advantage; label: string }[] = [
  { key: 'normal', label: 'Normal' }, { key: 'advantage', label: 'Advantage' }, { key: 'disadvantage', label: 'Disadvantage' },
];

/** The Attack tab on a character card: pick a weapon, pick a target within its reach (here or by tapping the map), and
 * roll. The target's screen is asked for a defense roll; the result and the damage roll show under the map. In a squad,
 * the other standing members then make the same attack with their own sheets. */
export default function NpcAttack({ onOpenMagic, locked }: {
  onOpenMagic?: () => void;
  /** Set when it is not this character's turn to act: everything can be set up and checked (weapon, targets, dice),
   * only the attack itself waits. The text says why. */
  locked?: string;
}) {
  const { character: c0 } = useChar();
  const { opponents, setOpponents, inCombat, noMultiPenalty: noPenalty, setNoMultiPenalty: setNoPenalty } = useCombat();
  const link = useBattleCombat();
  const myId0 = c0.cloudId ?? c0.id;
  const [key, setKey] = useState<string>(() => { const o = attackOptions(c0, opponents); return o.find(x => !x.blocked)?.key ?? o[0]?.key ?? ''; });
  const [adv, setAdv] = useState<Advantage>('normal');
  // A targeted attack aims at a chosen spot; any other attack lands on the torso
  const [targeted, setTargeted] = useState(false);
  const [loc, setLoc] = useState<InjuryLocation>('head');
  // A ranged attack's difficulty to hit: typed in by hand (empty: worked out from the range)
  const [typedDiff, setTypedDiff] = useState('');
  // how many shots (or bursts) go at each picked target (missing: 1)
  const [pulls, setPulls] = useState<Record<string, number>>({});
  // full-auto: how many bullets to fire (every 2 are an attack); with 2 targets, how many attacks go at the 2nd
  const [faWant, setFaWant] = useState(6);
  const [faSecond, setFaSecond] = useState(1);
  // in a squad: the other standing members make the same attack after this one (on by default)
  const [withSquad, setWithSquad] = useState(true);
  const targeting = link?.targeting?.attackerId === myId0 ? link.targeting : null;
  const targetIds = targeting?.targetIds ?? [];
  const plan = useAttackPlan({ key, adv, targeted, loc, typedDiff, targetIds, pulls, faWant, faSecond, noPenalty, opponents, locked });
  const { c, myId, battle, onMap, options, chosen, typed, attackers, singleShot, burst, volley, perTarget, fullAuto, engaged, targets, fought, picked, target, pick,
    engagedNow, shots, penalty, dice, hilt, gun, bullets, pullsFor, totalPulls, timeUsed, staminaCost, volleyPen, volleyDice,
    faBullets, faTwo, faAttacks, why, difficulty } = plan;
  void bullets;
  const squadMates = onMap ? followersOf(battle, myId) : [];
  const squadOn = withSquad && squadMates.length > 0 && !!link?.squadAttack;
  const roll = () => {
    if (why || !chosen) return;
    plan.roll();
    // the rest of the squad follows with the same attack, each with its own sheet
    if (squadOn) link!.squadAttack!({ leaderId: myId, members: squadMates.map(t => t.id), key: chosen.key, name: chosen.name, kind: chosen.kind, adv, targeted, loc, typedDiff, targetIds: picked.map(t => t.token.id), pulls, faWant, faSecond, noPenalty });
  };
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
    const o = decl.attack ? options.find(x => x.key === decl.attack) ?? options.find(x => x.name === decl.attackName && !x.blocked) : undefined;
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
          {hilt.note && <p className="text-[11px] text-amber-400">{hilt.note}</p>}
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
        {squadMates.length > 0 && link.squadAttack && (
          <label className="flex items-center gap-1.5 cursor-pointer text-xs text-foreground basis-full" title="Every other standing member of the squad makes the same attack with its own weapon, dice, ammo and action">
            <input type="checkbox" className="h-3.5 w-3.5 accent-amber-500" checked={withSquad} onChange={e => setWithSquad(e.target.checked)} />
            <Users className="h-3.5 w-3.5 text-amber-400" />Whole squad attacks: {squadMates.length} more follow with their own sheets
          </label>
        )}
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
