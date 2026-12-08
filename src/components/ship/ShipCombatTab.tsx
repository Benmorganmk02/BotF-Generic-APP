import { useEffect, useRef, useState } from 'react';
import { useShip } from '../../context/ShipContext';
import { usePersistedState } from '../../utils/usePersistedState';
import { useDiceRoll } from '../../context/DiceRollContext';
import {
  shipSkillDice, shipSkillDisadv, getManeuverDivisor, getEnginePower, getOperatorBonus, getStationCharacter, computeAttack,
  getShieldsNow, getShieldMax, getHullNow, getHullIntegrityMax, getStructureNow, getStructuralIntegrityMax, describeShipHit,
  attackArc, shipDistance, directionTo, angleOff, ARC_LABELS, TURN_PER_SUCCESS, isShipDestroyed,
  HIT_MULT_BASE, HIT_MULT_PER_SUCCESS_ABOVE, HIT_MULT_PER_SUCCESS_BELOW,
} from '../../utils/shipData';
import SpaceMap from '../campaign/SpaceMap';
import RollButton from '../dice/RollButton';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Crosshair, Send, Flame, Loader2 } from 'lucide-react';
import { useShipCampaign } from '../../context/ShipCampaignContext';
import { toast } from 'sonner';

const MANEUVER_LABEL = 'Attack: our maneuvering';
const TARGETING_LABEL = 'Attack: our targeting';
const THEIR_LABEL_PREFIX = 'Target maneuvering: ';
const num = (v: string) => Math.max(0, parseInt(v) || 0);
const f = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 1 });

/** A ship attack as in the user's example: (targeting + the maneuvering difference) x (0.5 + 0.1 per success above the target's, or - 0.1 per
 * success of theirs above ours) = a number, and moving its decimal over one place gives the share of attacks that hit (1.8 is 18%). Targeting is a targeting computer's static value or our own roll, whichever is higher. */
export function ShipCombatTab({ embedded = false, onTargetChange }: {
  /** On the campaign page's ship controls: no formula note, vocation picker or space map (the page shows the map). */
  embedded?: boolean;
  /** Tells the page which ship is the target (shown on its space map). */
  onTargetChange?: (campaignShipId: string | null) => void;
} = {}) {
  const { ship, setShip } = useShip();
  const { currentRoll } = useDiceRoll();
  const [ours, setOurs] = useState(0);
  const [theirs, setTheirs] = useState(0);
  const [aimed, setAimed] = useState(0);
  // the weapons NOT taking part in the attack (new weapons start out attacking); kept on this device
  const [off, setOff] = usePersistedState<string[]>(`botv_attack_off:${ship.id}`, [], 365 * 24 * 60 * 60 * 1000);

  // In a campaign: another ship in the campaign is the target, and its side rolls its own maneuvering
  const campaign = useShipCampaign();
  const targets = campaign ? campaign.api.ships.filter(s => s.id !== campaign.selfId) : [];
  const [targetId, setTargetId] = usePersistedState<string>(`botv_ship_target:${campaign?.selfId ?? ship.id}`, '', 365 * 24 * 60 * 60 * 1000);
  // a destroyed ship can't be targeted (it stays in the list, greyed out)
  const target = targets.find(t => t.id === targetId && !isShipDestroyed(t.ship)) ?? null;
  const selfDestroyed = isShipDestroyed(ship);
  const [asked, setAsked] = useState<string | null>(null);
  const [firing, setFiring] = useState(false);
  const answer = asked && campaign ? campaign.api.answers[asked] : undefined;
  useEffect(() => { if (answer) setTheirs(answer.successes); }, [answer]);
  useEffect(() => { setAsked(null); }, [targetId]);
  useEffect(() => { onTargetChange?.(target?.id ?? null); }, [target?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // the last roll made here fills in the numbers
  const seen = useRef(currentRoll?.id);
  useEffect(() => {
    if (!currentRoll || currentRoll.id === seen.current) return;
    seen.current = currentRoll.id;
    if (currentRoll.label === MANEUVER_LABEL) setOurs(currentRoll.successes);
    else if (currentRoll.label === TARGETING_LABEL) setAimed(currentRoll.successes);
    else if (currentRoll.label.startsWith(THEIR_LABEL_PREFIX)) { setTheirs(currentRoll.successes); setAsked(null); }
  }, [currentRoll]);

  const manDice = shipSkillDice(ship, 'sublightManeuvering');
  const manDisadv = shipSkillDisadv(ship, 'sublightManeuvering');
  const tgtDice = shipSkillDice(ship, 'targetingComputers');
  const tgtDisadv = shipSkillDisadv(ship, 'targetingComputers');
  const divisor = getManeuverDivisor(ship);
  // the pilot's vocations (any, including ones you built yourself) can be added to the maneuvering roll
  const { character: pilotChar } = getStationCharacter(ship, 'pilot');
  const vocations = (pilotChar?.proficiencies ?? []).filter(p => p.profType === 'vocation');
  const setup = ship.operatorBonus?.sublightManeuvering;
  const vocValue = setup?.kind === 'vocation' ? setup.key : setup ? '__other__' : '__none__';
  const op = getOperatorBonus(ship, 'sublightManeuvering');
  // Position: read from the space map when both ships are on it, otherwise picked by hand
  const [pickBearing, setPickBearing] = useState('0');
  const [pickDist, setPickDist] = useState('');
  const selfRow = campaign?.api.ships.find(s => s.id === campaign.selfId);
  const myPos = selfRow?.ship.map, theirPos = target?.ship.map;
  const fromMap = !!(myPos && theirPos);
  const bearing = fromMap ? Math.round(angleOff(myPos!.facing, directionTo(myPos!, theirPos!))) : Number(pickBearing);
  const distance = fromMap ? shipDistance(myPos!, theirPos!) : pickDist === '' ? undefined : Math.max(0, Number(pickDist) || 0);
  // our maneuvering successes this round also set how far we may turn on the space map
  const moveShip = campaign?.api.moveShip;
  useEffect(() => {
    if (!campaign || !myPos || (myPos.maneuver ?? 0) === ours) return;
    const t = window.setTimeout(() => { void moveShip?.(campaign.selfId, { maneuver: ours }); }, 800);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ours, myPos?.maneuver, !!myPos]);
  const r = computeAttack(ship, { ourManeuvering: ours, targetManeuvering: theirs, targetingRoll: aimed, excluded: off, distance, bearing });
  const totalDamage = r.weapons.reduce((t, w) => t + w.damage, 0);
  const toggleWeapon = (id: string, on: boolean) => setOff(prev => (on ? prev.filter(x => x !== id) : prev.includes(id) ? prev : [...prev, id]));

  const askTarget = () => {
    if (!campaign || !target) return;
    setAsked(campaign.api.requestDefense({ id: campaign.selfId, name: ship.name || 'A ship' }, { id: target.id, name: target.name }));
    toast.info(`Asked ${target.isMine ? 'you' : target.ownerEmail || 'its owner'} to roll ${target.name}'s Sublight Maneuvering.`, { description: 'It shows on their campaign page or ship sheet. The GM can answer too.' });
  };
  const fire = async () => {
    if (!campaign || !target || totalDamage <= 0 || selfDestroyed) return;
    setFiring(true);
    try {
      const hit = await campaign.api.fire(ship.name || 'A ship', target.id, totalDamage, { attackId: asked ?? undefined, attackerShipId: campaign.selfId });
      toast.success(`${target.name} took ${describeShipHit(hit)}`, { description: [hit.shieldsDown ? 'Its shields are down.' : '', hit.hullGone ? 'Its hull is gone.' : '', hit.structureGone ? 'Its structure is gone.' : '', hit.hullGone || hit.structureGone ? 'It is destroyed.' : ''].filter(Boolean).join(' ') || undefined, duration: 8000 });
      setOurs(0); setTheirs(0); setAimed(0); setAsked(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not land the hit.');
    } finally { setFiring(false); }
  };
  const tShip = target?.ship;
  const tDice = tShip ? shipSkillDice(tShip, 'sublightManeuvering') : 0;
  const tDisadv = tShip ? shipSkillDisadv(tShip, 'sublightManeuvering') : 0;
  const tDivisor = tShip ? getManeuverDivisor(tShip) : 1;

  const chooseVocation = (v: string) => setShip(p => {
    const next = { ...p.operatorBonus };
    if (v === '__none__') delete next.sublightManeuvering;
    else if (v !== '__other__') next.sublightManeuvering = { kind: 'vocation', key: v };
    return { ...p, operatorBonus: next };
  });

  return (
    <div className={embedded ? 'space-y-3' : 'p-4 space-y-4 max-w-3xl'}>
      {!embedded && <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-xs text-muted-foreground">
        <span className="font-semibold text-foreground">Test version of your formula.</span> (Targeting ± the maneuvering difference) × (0.5 + 0.1 per success above theirs, or − 0.1 per success of theirs above ours) = a number, and moving its decimal over one place gives the share of attacks that hit (1.8 is 18%).
      </div>}

      {/* Which vocation of the pilot's adds to the maneuvering roll */}
      {!embedded && <div className="rounded-xl border border-border bg-card p-4 space-y-2">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="min-w-0 flex-1">
            <h3 className="font-bold text-foreground text-sm">Vocation added to maneuvering</h3>
            <p className="text-[11px] text-muted-foreground">
              Pick one of the pilot's vocations (a Piloting vocation you built yourself works) to add to the Sublight Maneuvering roll. It is the same choice as under Subsystems, Sublight Maneuvering.{' '}
              {!pilotChar ? 'Connect a pilot (or captain) on the Info tab first.' : op ? `Right now it adds +${op.bonus} dice from ${op.who} (${op.from}).` : vocations.length === 0 ? `${pilotChar.name} has no vocations yet.` : ''}
            </p>
          </div>
          <Select value={vocValue} onValueChange={chooseVocation} disabled={!pilotChar}>
            <SelectTrigger className="h-8 w-52 text-xs" aria-label="Vocation added to maneuvering"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">Adds nothing</SelectItem>
              {setup && setup.kind === 'skill' && <SelectItem value="__other__">A skill (set under Subsystems)</SelectItem>}
              {setup && setup.kind === 'vocation' && !vocations.some(v => v.name === setup.key) && <SelectItem value={setup.key}>{setup.key} (not on this character)</SelectItem>}
              {vocations.map(v => <SelectItem key={v.id} value={v.name}>{v.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>}

      {campaign && !embedded && (
        <div className="rounded-xl border border-border bg-card p-4 space-y-2">
          <h3 className="font-bold text-foreground text-sm">Space map</h3>
          <SpaceMap api={campaign.api} focusId={campaign.selfId} targetId={target?.id} />
        </div>
      )}

      <div className={embedded ? 'space-y-3' : 'rounded-xl border border-border bg-card p-4 space-y-3'}>
        {!embedded && <h3 className="font-bold text-foreground text-sm flex items-center gap-2"><Crosshair className="h-4 w-4 text-primary" />Attack</h3>}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1">
            <div className="text-xs font-medium text-foreground">1. Roll our maneuvering</div>
            <div className="flex items-center gap-2">
              <Input type="number" min={0} value={ours} onChange={e => setOurs(num(e.target.value))} className="h-8 w-20" aria-label="Our maneuvering successes" />
              <span className="text-[11px] text-muted-foreground">successes</span>
              <span className="text-[11px] font-medium text-primary">Roll</span>
              {manDisadv !== 'auto-fail' && <RollButton label={MANEUVER_LABEL} diceCount={manDice} size="sm" inherentDisadvLvl={manDisadv as number} extras={{ inherentDisadvLvl: manDisadv as number, ...(divisor > 1 ? { successDivisor: divisor } : {}) }} />}
            </div>
            <p className="text-[10px] text-muted-foreground">{manDice}d6 (Sublight Maneuvering){getEnginePower(ship) > 0 && divisor > 1 ? `, divided by ${divisor} for the engines` : ''}</p>
          </div>
          <div className="space-y-1">
            <div className="text-xs font-medium text-foreground">2. Target's maneuvering</div>
            {campaign && (
              <Select value={target ? target.id : ''} onValueChange={setTargetId}>
                <SelectTrigger className="h-8 text-xs" aria-label="Target ship"><SelectValue placeholder={targets.length ? 'Pick the target ship' : 'No other ships in the campaign'} /></SelectTrigger>
                <SelectContent>{targets.map(t => { const dead = isShipDestroyed(t.ship); return <SelectItem key={t.id} value={t.id} disabled={dead}>{t.name}{dead ? ' (destroyed)' : t.isMine ? ' (yours)' : t.ownerEmail ? ` (${t.ownerEmail})` : ''}</SelectItem>; })}</SelectContent>
              </Select>
            )}
            <div className="flex items-center gap-2 flex-wrap">
              <Input type="number" min={0} value={theirs} onChange={e => { setTheirs(num(e.target.value)); setAsked(null); }} className="h-8 w-20" aria-label="Target maneuvering successes" />
              <span className="text-[11px] text-muted-foreground">successes</span>
              {target && target.canEdit && tDisadv !== 'auto-fail' && (
                <>
                  <span className="text-[11px] font-medium text-primary">Roll</span>
                  <RollButton label={`${THEIR_LABEL_PREFIX}${target.name}`} diceCount={tDice} size="sm" inherentDisadvLvl={tDisadv as number} extras={{ inherentDisadvLvl: tDisadv as number, ...(tDivisor > 1 ? { successDivisor: tDivisor } : {}) }} />
                </>
              )}
              {target && <Button size="sm" variant="outline" className="h-7 px-2 text-[11px]" onClick={askTarget}><Send className="h-3 w-3 mr-1" />Ask them to roll</Button>}
            </div>
            {target && tShip ? (
              <>
                <p className="text-[10px] text-muted-foreground">
                  {asked && !answer ? 'Waiting for their roll… ' : answer ? `${answer.by || 'They'} rolled ${answer.successes}. ` : ''}
                  {target.name}: {tDice}d6 Sublight Maneuvering{tDivisor > 1 ? `, divided by ${tDivisor} for its engines` : ''}.{target.canEdit ? ' You run this ship too, so you can roll for it.' : ''}
                </p>
                <p className="text-[10px] text-muted-foreground">
                  Shields {Math.round(getShieldsNow(tShip)).toLocaleString()}/{getShieldMax(tShip).toLocaleString()} · Hull {Math.round(getHullNow(tShip)).toLocaleString()}/{getHullIntegrityMax(tShip).toLocaleString()} · Structure {Math.round(getStructureNow(tShip)).toLocaleString()}/{getStructuralIntegrityMax(tShip).toLocaleString()}
                </p>
              </>
            ) : (
              <p className="text-[10px] text-muted-foreground">{campaign ? 'Pick a ship, then roll for it or ask its side to roll (or type it in).' : 'Their Sublight Maneuvering roll (type it in). Add the ship to a campaign to fight other ships there.'}</p>
            )}
          </div>
          <div className="space-y-1">
            <div className="text-xs font-medium text-foreground">3. Roll our targeting</div>
            <div className="flex items-center gap-2">
              <Input type="number" min={0} value={aimed} onChange={e => setAimed(num(e.target.value))} className="h-8 w-20" aria-label="Our targeting successes" />
              <span className="text-[11px] text-muted-foreground">successes</span>
              <span className="text-[11px] font-medium text-primary">Roll</span>
              {tgtDisadv !== 'auto-fail' && <RollButton label={TARGETING_LABEL} diceCount={tgtDice} size="sm" inherentDisadvLvl={tgtDisadv as number} extras={{ inherentDisadvLvl: tgtDisadv as number }} />}
            </div>
            <p className="text-[10px] text-muted-foreground">{tgtDice}d6 (Targeting Computers). A targeting computer module's static value is used if it is higher.</p>
          </div>
        </div>

        <div className="flex items-end gap-3 flex-wrap">
          <div className="space-y-1">
            <div className="text-xs font-medium text-foreground">Target off our nose</div>
            {fromMap ? (
              <Input value={`${bearing}°`} disabled className="h-8 w-44 text-xs" aria-label="How far the target is off our nose" />
            ) : (
              <Select value={pickBearing} onValueChange={setPickBearing}>
                <SelectTrigger className="h-8 w-44 text-xs" aria-label="How far the target is off our nose"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">Dead ahead (0°)</SelectItem>
                  <SelectItem value="45">Ahead, off to one side (45°)</SelectItem>
                  <SelectItem value="90">Beside us (90°)</SelectItem>
                  <SelectItem value="180">Behind us (180°)</SelectItem>
                </SelectContent>
              </Select>
            )}
          </div>
          <div className="space-y-1">
            <div className="text-xs font-medium text-foreground">Distance (map units)</div>
            <Input type="number" min={0} value={fromMap ? String(distance) : pickDist} onChange={e => setPickDist(e.target.value)} disabled={fromMap} placeholder="any" className="h-8 w-24" aria-label="Distance to the target in squares" />
          </div>
          <p className="text-[10px] text-muted-foreground flex-1 min-w-[10rem]">{fromMap ? `Read from the space map${theirPos && myPos ? `: we are ${ARC_LABELS[attackArc(myPos, theirPos)]}` : ''}.` : 'Pick by hand (both ships on the space map fills these in). Empty distance = every weapon is in range.'} A weapon only hits a target inside its firing arc and range. Our maneuvering successes also let us turn {TURN_PER_SUCCESS}° each on the map this round.</p>
        </div>

        <div className="rounded-md border border-border bg-muted/20 px-3 py-2 space-y-0.5 text-xs">
          <p><span className="text-muted-foreground">Targeting:</span> static <span className="font-semibold text-foreground">{f(r.staticTargeting)}</span>, roll <span className="font-semibold text-foreground">{f(r.rolledTargeting)}</span> → using <span className="font-bold text-foreground">{f(r.targeting)}</span></p>
          <p><span className="text-muted-foreground">Targeting ± maneuvering difference:</span> {f(r.targeting)} {r.diff >= 0 ? '+' : '−'} {Math.abs(r.diff)} = <span className="font-bold text-foreground">{f(r.sum)}</span></p>
          <p><span className="text-muted-foreground">Multiplier:</span> ours {ours} − theirs {theirs} = <span className="font-semibold text-foreground">{r.diff >= 0 ? '+' : ''}{r.diff}</span> → {HIT_MULT_BASE}{r.diff > 0 ? ` + ${HIT_MULT_PER_SUCCESS_ABOVE} × ${r.diff}` : r.diff < 0 ? ` − ${HIT_MULT_PER_SUCCESS_BELOW} × ${-r.diff}` : ''} = <span className="font-bold text-foreground">{Math.round(r.multiplier * 1000) / 1000}</span></p>
          <p><span className="text-muted-foreground">Share of attacks that hit:</span> {f(r.sum)} × {Math.round(r.multiplier * 1000) / 1000} = {Math.round(r.result * 1000) / 1000} → <span className="font-bold text-foreground">{Math.round(r.rawPercent * 10000) / 100}%</span>{r.rawPercent > 1 ? <span className="text-muted-foreground"> (over 100%, so all of them hit)</span> : null}</p>
        </div>

        {r.weapons.length === 0 ? (
          <p className="text-xs text-muted-foreground italic">No weapon modules yet. Add some on the Modules tab, with damage and attacks.</p>
        ) : (
          <div className="rounded-md border border-border">
            <div className="flex items-center justify-between px-3 py-1.5 border-b border-border/50 bg-muted/20 text-xs">
              <span className="font-semibold text-foreground">4. Weapons attacking</span>
              <span className="flex items-center gap-1">
                <Button size="sm" variant="ghost" className="h-6 px-2 text-[11px]" onClick={() => setOff([])}>All</Button>
                <Button size="sm" variant="ghost" className="h-6 px-2 text-[11px]" onClick={() => setOff(r.weapons.map(w => w.id))}>None</Button>
              </span>
            </div>
            {r.weapons.map(w => (
              <div key={w.id} className={`flex items-center gap-x-4 gap-y-1 flex-wrap px-3 py-1.5 border-t border-border/50 first:border-t-0 text-xs ${w.included ? '' : 'opacity-50'}`}>
                <label className="flex items-center gap-2 min-w-[8rem] flex-1 cursor-pointer">
                  <input type="checkbox" className="h-4 w-4 accent-primary" checked={w.included} onChange={e => toggleWeapon(w.id, e.target.checked)} aria-label={`${w.name} attacks`} />
                  <span className="font-semibold text-foreground truncate">{w.name}</span>
                </label>
                {!w.inRange && <span className="text-destructive">out of range ({w.range})</span>}
                {w.inRange && !w.inArc && <span className="text-destructive">not on target (arc {w.arcWidth}°)</span>}
                <span><span className="text-muted-foreground">hits </span><span className="font-bold text-foreground">{f(w.hits)}</span><span className="text-muted-foreground"> of {w.attacks}</span></span>
                <span><span className="text-muted-foreground">{f(w.damageEach)} each = </span><span className="font-bold text-foreground">{f(w.damage)}</span></span>
              </div>
            ))}
            <div className="flex items-center justify-between px-3 py-1.5 border-t border-border bg-muted/30 text-xs">
              <span className="font-semibold text-foreground">Total damage</span>
              <span className="font-bold text-foreground">{f(totalDamage)}</span>
            </div>
          </div>
        )}
        <div className="flex justify-end items-center gap-2 flex-wrap">
          <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => { setOurs(0); setTheirs(0); setAimed(0); setAsked(null); }}>Clear</Button>
          {campaign && (
            <Button size="sm" className="h-8 text-xs" disabled={!target || totalDamage <= 0 || firing || selfDestroyed} onClick={() => void fire()}>
              {firing ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <Flame className="h-3.5 w-3.5 mr-1" />}
              {selfDestroyed ? `${ship.name || 'This ship'} is destroyed` : target ? `Fire at ${target.name}: ${f(totalDamage)} damage` : 'Pick a target to fire'}
            </Button>
          )}
        </div>
        {campaign && <p className="text-[10px] text-muted-foreground text-right">Shields take the damage first; whatever gets through comes off both Hull and Structural Integrity.</p>}
      </div>
    </div>
  );
}
