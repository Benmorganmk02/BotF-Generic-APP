import { useEffect, useRef, useState } from 'react';
import { useShip } from '../../context/ShipContext';
import { usePersistedState } from '../../utils/usePersistedState';
import { useDiceRoll } from '../../context/DiceRollContext';
import {
  shipSkillDice, shipSkillDisadv, getManeuverDivisor, getEnginePower, getOperatorBonus, getStationCharacter, computeAttack,
  getShieldsNow, getShieldMax, getHullNow, getHullIntegrityMax, getStructureNow, getStructuralIntegrityMax, describeShipHit,
  attackArc, shipDistance, directionTo, angleOff, ARC_LABELS, TURN_PER_SUCCESS, isShipDestroyed, getShipPhase, shipsStillMoving, getWeaponGroups, WEAPON_LINKS,
  HIT_MULT_BASE, HIT_MULT_PER_SUCCESS_ABOVE, HIT_MULT_PER_SUCCESS_BELOW,
} from '../../utils/shipData';
import SpaceMap from '../campaign/SpaceMap';
import RollButton from '../dice/RollButton';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Crosshair, Flame, Loader2 } from 'lucide-react';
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
  const [oursTyped, setOursTyped] = useState(0);
  const [theirsTyped, setTheirsTyped] = useState(0);
  const [aimed, setAimed] = useState(0);
  // the weapons NOT taking part in the attack (new weapons start out attacking); kept on this device
  // which attack (a linked group of weapons, or one weapon on its own) fires next; kept on this device
  const [groupPick, setGroupPick] = usePersistedState<string>(`botv_attack_group:${ship.id}`, '', 365 * 24 * 60 * 60 * 1000);

  // In a campaign: another ship in the campaign is the target, and its side rolls its own maneuvering
  const campaign = useShipCampaign();
  const targets = campaign ? campaign.api.ships.filter(s => s.id !== campaign.selfId) : [];
  const [targetId, setTargetId] = usePersistedState<string>(`botv_ship_target:${campaign?.selfId ?? ship.id}`, '', 365 * 24 * 60 * 60 * 1000);
  // a destroyed ship can't be targeted (it stays in the list, greyed out)
  const target = targets.find(t => t.id === targetId && !isShipDestroyed(t.ship)) ?? null;
  const selfDestroyed = isShipDestroyed(ship);
  const [firing, setFiring] = useState(false);
  useEffect(() => { onTargetChange?.(target?.id ?? null); }, [target?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // In a campaign, maneuvering is an opposed roll made once a round by each side and saved on its ship (its space map spot), so the
  // attack reads both rolls straight from the saved ships: nothing is lost by switching tabs, reloading or a dropped connection.
  const selfRow = campaign?.api.ships.find(s => s.id === campaign.selfId);
  const myPos = selfRow?.ship.map, theirPos = target?.ship.map;
  const linked = !!campaign; // both rolls come from the saved ships
  const ours = linked ? (myPos?.rolled ? myPos.maneuver ?? 0 : 0) : oursTyped;
  const theirs = linked ? (theirPos?.rolled ? theirPos.maneuver ?? 0 : 0) : theirsTyped;
  const oursRolled = !linked || !!myPos?.rolled;
  const theirsRolled = !linked || !!theirPos?.rolled;
  const isGM = !!campaign?.api.isGM;
  // players roll once a round; the GM can still change a roll
  const canRollOurs = !linked || (!!myPos && (!oursRolled || isGM) && !selfDestroyed);
  const setOurs = (n: number) => {
    if (!linked) { setOursTyped(n); return; }
    if (!campaign || !myPos) return;
    void campaign.api.moveShip(campaign.selfId, { maneuver: Math.max(0, n), rolled: true });
  };
  // picking a target attacks it this round: its side is asked to roll its maneuvering (until it has), on every screen that runs it
  const requestDefense = campaign?.api.requestDefense;
  useEffect(() => {
    if (!campaign || !target || !myPos || !theirPos || selfDestroyed) return;
    if (myPos.target === target.id && (theirPos.rolled || !requestDefense)) return;
    const t = window.setTimeout(() => { requestDefense?.({ id: campaign.selfId, name: ship.name || 'A ship' }, { id: target.id, name: target.name }); }, 300);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target?.id, !!myPos, !!theirPos, myPos?.target, selfDestroyed]);

  // the last roll made here fills in the numbers
  const seen = useRef(currentRoll?.id);
  useEffect(() => {
    if (!currentRoll || currentRoll.id === seen.current) return;
    seen.current = currentRoll.id;
    if (currentRoll.label === MANEUVER_LABEL) setOurs(currentRoll.successes);
    else if (currentRoll.label === TARGETING_LABEL) setAimed(currentRoll.successes);
    else if (currentRoll.label.startsWith(THEIR_LABEL_PREFIX)) {
      if (!linked) setTheirsTyped(currentRoll.successes);
      else if (campaign && target) campaign.api.answerDefense(
        { attackId: `${campaign.selfId}>${target.id}:${target.ship.roundId ?? '0'}`, attackerShipId: campaign.selfId, attackerName: ship.name || 'A ship', targetShipId: target.id, targetName: target.name, senderId: campaign.api.userId },
        currentRoll.successes, isGM && !target.isMine ? 'The GM' : target.name);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
  const fromMap = !!(myPos && theirPos);
  const bearing = fromMap ? Math.round(angleOff(myPos!.facing, directionTo(myPos!, theirPos!))) : Number(pickBearing);
  const distance = fromMap ? shipDistance(myPos!, theirPos!) : pickDist === '' ? undefined : Math.max(0, Number(pickDist) || 0);
  const groups = getWeaponGroups(ship);
  const fired = (linked ? selfRow?.ship.map?.fired : undefined) ?? [];
  const group = groups.find(g => g.key === groupPick) ?? groups.find(g => !fired.includes(g.key)) ?? groups[0];
  const off = (ship.modules ?? []).filter(m => m.category === 'weapon' && !group?.weaponIds.includes(m.id)).map(m => m.id);
  const groupFired = !!group && fired.includes(group.key);
  const setLink = (id: string, link: string) => setShip(p => ({ ...p, modules: p.modules.map(m => (m.id === id ? { ...m, link: link === '__none__' ? undefined : link } : m)) }));
  const r = computeAttack(ship, { ourManeuvering: ours, targetManeuvering: theirs, targetingRoll: aimed, excluded: off, distance, bearing });
  const totalDamage = r.weapons.reduce((t, w) => t + w.damage, 0);
  // round phases: attacks wait until every ship on the space map has made its first move
  const stillMoving = campaign ? shipsStillMoving(campaign.api.ships) : [];
  // In a campaign an attack needs both ships on the space map (for range and arc) and both maneuvering rolls made
  const blocker = !campaign ? null
    : selfDestroyed ? `${ship.name || 'This ship'} is destroyed`
    : !target ? 'Pick a target to fire'
    : !myPos ? `Place ${ship.name || 'this ship'} on the space map to fire`
    : !theirPos ? `${target.name} is not on the space map`
    : getShipPhase(selfRow!.ship) === 'move' ? 'Make our first move first (space map)'
    : getShipPhase(selfRow!.ship) === 'finish' ? 'Done attacking this round'
    : !group ? 'No weapons'
    : groupFired ? `${group.label} has fired this round`
    : stillMoving.length ? `Waiting for first moves: ${stillMoving.map(x => x.name).join(', ')}`
    : !oursRolled ? 'Roll our maneuvering first'
    : !theirsRolled ? `Waiting for ${target.name}'s maneuvering roll`
    : totalDamage <= 0 ? (r.weapons.some(w => w.included) && r.weapons.filter(w => w.included).every(w => !w.inRange || !w.inArc) ? 'Out of range or arc' : 'No hits')
    : null;

  const fire = async () => {
    if (!campaign || !target || blocker) return;
    setFiring(true);
    try {
      // worked out again from the newest positions and rolls: a ship may have flown out of range or arc meanwhile
      const check = (list: { id: string; name: string; ship: typeof ship }[]) => {
        const me = list.find(s => s.id === campaign.selfId)?.ship.map, them = list.find(s => s.id === target.id)?.ship.map;
        if (!me || !them) return 'Both ships must be on the space map.';
        const meRow = list.find(s => s.id === campaign.selfId)!;
        if (getShipPhase(meRow.ship) === 'finish') return 'This ship is done attacking this round.';
        if (group && (me.fired ?? []).includes(group.key)) return `${group.label} has already fired this round.`;
        const moving = shipsStillMoving(list);
        if (moving.length) return `Attacks wait until every ship has made its first move: ${moving.map(x => x.name).join(', ')}.`;
        if (!me.rolled) return 'Roll our maneuvering first.';
        if (!them.rolled) return `${target.name} has not rolled its maneuvering yet.`;
        const fresh = computeAttack(ship, { ourManeuvering: me.maneuver ?? 0, targetManeuvering: them.maneuver ?? 0, targetingRoll: aimed, excluded: off, distance: shipDistance(me, them), bearing: Math.round(angleOff(me.facing, directionTo(me, them))) });
        const dmg = fresh.weapons.reduce((t, w) => t + w.damage, 0);
        return dmg > 0 ? dmg : `${target.name} is out of range or arc of every weapon that is attacking (it is ${shipDistance(me, them)} units away).`;
      };
      const hit = await campaign.api.fire(ship.name || 'A ship', target.id, totalDamage, { attackId: `${campaign.selfId}>${target.id}:${target.ship.roundId ?? '0'}`, attackerShipId: campaign.selfId, check });
      toast.success(`${target.name} took ${describeShipHit(hit)}`, { description: [hit.shieldsDown ? 'Its shields are down.' : '', hit.hullGone ? 'Its hull is gone.' : '', hit.structureGone ? 'Its structure is gone.' : '', hit.hullGone || hit.structureGone ? 'It is destroyed.' : ''].filter(Boolean).join(' ') || undefined, duration: 8000 });
      setAimed(0);
      // each attack (weapon group) once a round; when all have fired the ship goes on to finish its move
      if (group) {
        const nowFired = [...new Set([...fired, group.key])];
        const all = groups.every(g => nowFired.includes(g.key));
        void campaign.api.moveShip(campaign.selfId, { fired: nowFired, ...(all ? { attacked: true } : {}) });
        const nextGroup = groups.find(g => !nowFired.includes(g.key));
        if (nextGroup) setGroupPick(nextGroup.key);
      }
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
              <Input type="number" min={0} value={linked && !oursRolled ? '' : ours} placeholder="—" onChange={e => setOurs(num(e.target.value))} disabled={!canRollOurs} className="h-8 w-20" aria-label="Our maneuvering successes" />
              <span className="text-[11px] text-muted-foreground">successes</span>
              {canRollOurs && manDisadv !== 'auto-fail' && <>
                <span className="text-[11px] font-medium text-primary">Roll</span>
                <RollButton label={MANEUVER_LABEL} diceCount={manDice} size="sm" inherentDisadvLvl={manDisadv as number} extras={{ inherentDisadvLvl: manDisadv as number, ...(divisor > 1 ? { successDivisor: divisor } : {}) }} />
              </>}
            </div>
            <p className="text-[10px] text-muted-foreground">
              {manDice}d6 (Sublight Maneuvering){getEnginePower(ship) > 0 && divisor > 1 ? `, divided by ${divisor} for the engines` : ''}.
              {linked && (!myPos ? ' Place the ship on the space map first.' : oursRolled ? ` Rolled ${ours} this round: it counts for turning, attacking and defending until New round.${isGM ? ' (GM: you can still change it.)' : ''}` : ' Once a round: it also sets how far the ship may turn, and defends it.')}
            </p>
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
              <Input type="number" min={0} value={linked && !theirsRolled ? '' : theirs} placeholder="—" onChange={e => setTheirsTyped(num(e.target.value))} disabled={linked} className="h-8 w-20" aria-label="Target maneuvering successes" />
              <span className="text-[11px] text-muted-foreground">successes</span>
              {target && theirPos && target.canEdit && (!theirsRolled || isGM) && tDisadv !== 'auto-fail' && (
                <>
                  <span className="text-[11px] font-medium text-primary">Roll</span>
                  <RollButton label={`${THEIR_LABEL_PREFIX}${target.name}`} diceCount={tDice} size="sm" inherentDisadvLvl={tDisadv as number} extras={{ inherentDisadvLvl: tDisadv as number, ...(tDivisor > 1 ? { successDivisor: tDivisor } : {}) }} />
                </>
              )}
            </div>
            {target && tShip ? (
              <>
                <p className={`text-[10px] ${linked && theirPos && !theirsRolled ? 'text-amber-500' : 'text-muted-foreground'}`} data-target-roll={!linked ? 'typed' : !theirPos ? 'off-map' : theirsRolled ? 'rolled' : 'waiting'}>
                  {!theirPos ? `${target.name} is not on the space map: it has to be placed there to be attacked. ` : theirsRolled ? `${target.name} rolled ${theirs} this round. ` : `Waiting for ${target.name}'s maneuvering roll: ${target.canEdit ? 'you run it too, so roll for it here' : `${target.ownerEmail || 'its owner'} (or the GM) has been asked`}. `}
                  {target.name}: {tDice}d6 Sublight Maneuvering{tDivisor > 1 ? `, divided by ${tDivisor} for its engines` : ''}.
                </p>
                <p className="text-[10px] text-muted-foreground">
                  Shields {Math.round(getShieldsNow(tShip)).toLocaleString()}/{getShieldMax(tShip).toLocaleString()} · Hull {Math.round(getHullNow(tShip)).toLocaleString()}/{getHullIntegrityMax(tShip).toLocaleString()} · Structure {Math.round(getStructureNow(tShip)).toLocaleString()}/{getStructuralIntegrityMax(tShip).toLocaleString()}
                </p>
              </>
            ) : (
              <p className="text-[10px] text-muted-foreground">{campaign ? 'Pick a ship: its side is asked to roll its maneuvering, and the roll fills in here by itself.' : 'Their Sublight Maneuvering roll (type it in). Add the ship to a campaign to fight other ships there.'}</p>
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
              <span className="font-semibold text-foreground">4. Attack with</span>
              <Select value={group?.key ?? ''} onValueChange={setGroupPick}>
                <SelectTrigger className="h-7 w-56 max-sm:w-44 text-xs" aria-label="Attack with"><SelectValue /></SelectTrigger>
                <SelectContent>{groups.map(g => <SelectItem key={g.key} value={g.key}>{g.label}{fired.includes(g.key) ? ' (fired)' : ''}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <p className="px-3 pt-1.5 text-[10px] text-muted-foreground">Linked weapons (the same letter) fire together as one attack; a weapon that is not linked is an attack of its own. Each attack fires once a round{linked ? `: ${groups.length - fired.filter(k => groups.some(g => g.key === k)).length} of ${groups.length} left` : ''}.</p>
            {r.weapons.map(w => (
              <div key={w.id} className={`flex items-center gap-x-4 gap-y-1 flex-wrap px-3 py-1.5 border-t border-border/50 first:border-t-0 text-xs ${w.included ? '' : 'opacity-50'}`}>
                <span className="flex items-center gap-2 min-w-[8rem] flex-1">
                  <Select value={ship.modules.find(m => m.id === w.id)?.link ?? '__none__'} onValueChange={v => setLink(w.id, v)}>
                    <SelectTrigger className="h-6 w-20 text-[11px] px-2" aria-label={`${w.name} link`}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">No link</SelectItem>
                      {WEAPON_LINKS.map(l => <SelectItem key={l} value={l}>Link {l}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <span className="font-semibold text-foreground truncate">{w.name}</span>
                </span>
                {!w.inRange && <span className="text-destructive">out of range ({w.range})</span>}
                {w.range === null && <span className="text-amber-500" title="Set its Range on the Modules tab">no range set: reaches anywhere</span>}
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
          {!linked && <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => { setOursTyped(0); setTheirsTyped(0); setAimed(0); }}>Clear</Button>}
          {campaign && selfRow?.ship.map && !selfDestroyed && getShipPhase(selfRow.ship) === 'attack' && (
            <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => void campaign.api.moveShip(campaign.selfId, { attacked: true })} title="No more attacks this round: go on to finish the move">{fired.length ? 'Done attacking' : 'Pass on the attack'}</Button>
          )}
          {campaign && (
            <Button size="sm" className="h-8 text-xs" disabled={!!blocker || firing} onClick={() => void fire()} data-fire-blocker={blocker ?? ''}>
              {firing ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <Flame className="h-3.5 w-3.5 mr-1" />}
              {blocker ?? `Fire at ${target!.name}: ${f(totalDamage)} damage`}
            </Button>
          )}
        </div>
        {campaign && <p className="text-[10px] text-muted-foreground text-right">Shields take the damage first; whatever gets through comes off both Hull and Structural Integrity.</p>}
      </div>
    </div>
  );
}
