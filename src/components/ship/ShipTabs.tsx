import { useShip } from '../../context/ShipContext';
import { SHIP_ATTR_KEYS, SHIP_ATTRIBUTE_INFO, SHIP_SIZES, SHIP_LEVELS, getShipSize } from '../../types/ship';
import type { ShipSizeKey } from '../../types/ship';
import {
  getReactorPerTurn, getPowerGenerated, getPowerCaps, getSystemAssigned, getTotalAssigned, getShieldPoints, getShieldRecharge, getShieldAmount, SHIELD_RECHARGE, SHIELD_JUMP_START_POINTS, shipSkillDice, shipSkillDisadv,
  getHullIntegrityMax, getStructuralIntegrityMax, getShieldMax, getShieldsMissing, getHullNow, getStructureNow, getShieldsNow, describeIntegrityFormulas,
} from '../../utils/shipData';
import ShipAttributeCard from './ShipAttributeCard';
import ShipSkillCard from './ShipSkillCard';
import CrewPicker from './CrewPicker';
import RollButton from '../dice/RollButton';
import ModuleRp from './ModuleRp';
import NewRoundButton from './NewRoundButton';
import { useShipCampaign } from '../../context/ShipCampaignContext';
import { RP_SYSTEM } from '../../types/ship';
import type { PowerSystem } from '../../types/ship';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { toast } from 'sonner';
import { Textarea } from '@/components/ui/textarea';
import { Minus, Plus, Wrench, Zap, Shield, ShieldHalf, Hammer, Crosshair, Rocket, Radar, Radio, Bot } from 'lucide-react';

const fmt = (n: number) => n.toLocaleString();

// ── Systems (the ship's attributes) ──
export function ShipAttributesTab() {
  return (
    <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
      {SHIP_ATTR_KEYS.map(k => <ShipAttributeCard key={k} attrKey={k} />)}
    </div>
  );
}

// ── Subsystems (the ship's skills): each system's subsystems together ──
export function ShipSkillsTab() {
  return (
    <div className="p-4 space-y-6">
      {SHIP_ATTR_KEYS.map(k => {
        const { abbr, full, skills } = SHIP_ATTRIBUTE_INFO[k];
        return (
          <div key={k}>
            <div className="flex items-center gap-2 mb-2">
              <h3 className="text-sm font-bold text-primary">{abbr}</h3>
              <span className="text-xs text-muted-foreground">{full}</span>
              <div className="flex-1 h-px bg-border" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {skills.map(sk => <ShipSkillCard key={sk} skillKey={sk} />)}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── Info ──
export function ShipInfoTab() {
  const { ship, setShip } = useShip();
  const set = <K extends 'name' | 'shipClass' | 'model' | 'owner' | 'captain' | 'crew' | 'notes'>(k: K, v: string) => setShip(p => ({ ...p, [k]: v }));
  const field = (label: string, k: 'name' | 'shipClass' | 'model' | 'owner' | 'captain' | 'crew', placeholder = '') => (
    <div className="space-y-1">
      <Label>{label}</Label>
      <Input value={ship[k]} onChange={e => set(k, e.target.value)} placeholder={placeholder} />
    </div>
  );
  const size = getShipSize(ship.size);
  return (
    <div className="p-4 space-y-4 max-w-3xl">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {field('Ship name', 'name', "The ship's name")}
        {field('Class', 'shipClass', 'Corvette, light freighter, starfighter...')}
        <div className="space-y-1">
          <Label>Size</Label>
          <Select value={ship.size} onValueChange={v => setShip(p => ({ ...p, size: v as ShipSizeKey }))}>
            <SelectTrigger aria-label="Ship size"><SelectValue /></SelectTrigger>
            <SelectContent>
              {SHIP_SIZES.map(s => <SelectItem key={s.key} value={s.key}>{s.label} (×{s.multiplier})</SelectItem>)}
            </SelectContent>
          </Select>
          <p className="text-[11px] text-muted-foreground">Hull size multiplier ×{size.multiplier}. Size and class will also decide the available Modules.</p>
        </div>
        <div className="space-y-1">
          <Label>Length (meters)</Label>
          <Input type="number" min={1} value={ship.length} aria-label="Ship length in meters"
            onChange={e => setShip(p => ({ ...p, length: Math.max(1, Number(e.target.value) || 1) }))} />
          <p className="text-[11px] text-muted-foreground">Chosen by hand. Hull and Structural Integrity are built on it.</p>
        </div>
        {field('Make and model', 'model', 'Skylark Mk II')}
        {field('Owner', 'owner')}
        <div className="space-y-1">
          <Label>Captain</Label>
          <CrewPicker value={ship.stations.captain} onChange={c => setShip(p => ({ ...p, stations: { ...p.stations, captain: c } }))} label="Captain" noneLabel="No captain connected" />
          <p className="text-[11px] text-muted-foreground">Connect one of your characters. Their skills and vocations can add to the ship's rolls (set on each subsystem). Unless a separate pilot is set, the captain is the pilot too and rolls everything (a fighter has one person).</p>
        </div>
        <div className="space-y-1">
          <Label>Pilot</Label>
          <CrewPicker value={ship.stations.pilot} onChange={c => setShip(p => ({ ...p, stations: { ...p.stations, pilot: c } }))} label="Pilot" noneLabel="Same as the captain" />
          <p className="text-[11px] text-muted-foreground">Only needed when someone other than the captain flies: adds to Sublight Maneuvering and Hyperdrive NavComp.</p>
        </div>
        {field('Crew', 'crew', 'Crew and passengers')}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
        <div className="space-y-1">
          <Label>Ship level</Label>
          <Select value={String(ship.level)} onValueChange={v => setShip(p => ({ ...p, level: Number(v) }))}>
            <SelectTrigger aria-label="Ship level"><SelectValue /></SelectTrigger>
            <SelectContent>
              {SHIP_LEVELS.map(l => <SelectItem key={l.value} value={String(l.value)}>{l.label}</SelectItem>)}
            </SelectContent>
          </Select>
          <p className="text-[11px] text-muted-foreground">Picked from a list, like size. With size it decides how many modules the ship carries and how big they are. It is also in the integrity formulas and gives no points.</p>
        </div>
        <label className="flex items-center gap-2 cursor-pointer">
          <Switch checked={ship.freeBuild} onCheckedChange={v => setShip(p => ({ ...p, freeBuild: v }))} aria-label="Free build" />
          <span className="text-sm">Free build <span className="text-xs text-muted-foreground">(no point limits: how ships are built for now)</span></span>
        </label>
      </div>
      {!ship.freeBuild && (
        <div className="grid grid-cols-2 gap-3 max-w-sm">
          <div className="space-y-1">
            <Label>Bonus system points</Label>
            <Input type="number" value={ship.bonusPoints.attribute} onChange={e => setShip(p => ({ ...p, bonusPoints: { ...p.bonusPoints, attribute: Number(e.target.value) || 0 } }))} />
          </div>
          <div className="space-y-1">
            <Label>Bonus subsystem points</Label>
            <Input type="number" value={ship.bonusPoints.skill} onChange={e => setShip(p => ({ ...p, bonusPoints: { ...p.bonusPoints, skill: Number(e.target.value) || 0 } }))} />
          </div>
        </div>
      )}
      <div className="space-y-1">
        <Label>Notes</Label>
        <Textarea value={ship.notes} onChange={e => set('notes', e.target.value)} rows={6} placeholder="Weapons, systems, cargo, history, upgrades..." />
      </div>
    </div>
  );
}

// ── Status: hull, structure, shields and the reactor ──
type Pool = 'hull' | 'structure' | 'shields';

function IntegrityTracker({ pool, title, icon: Icon, now, max, formula }: {
  pool: Pool; title: string; icon: typeof Shield; now: number; max: number; formula: string;
}) {
  const { setShip } = useShip();
  const pct = max > 0 ? Math.round((now / max) * 100) : 0;
  // current is stored as a number once changed; missing means full
  const set = (v: number) => setShip(p => ({ ...p, [pool]: { current: Math.max(0, Math.min(max, Math.round(v))) } }));
  // step sizes grow with the pool so a huge ship is not stuck clicking one point at a time
  const big = Math.max(10, Math.pow(10, Math.max(1, Math.floor(Math.log10(Math.max(1, max))) - 1)));
  return (
    <div className="rounded-xl border border-border bg-card p-4 space-y-2.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h3 className="font-bold text-foreground flex items-center gap-2"><Icon className="h-4 w-4 text-primary" />{title}</h3>
        <span className="text-xs text-muted-foreground">max {fmt(max)}</span>
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        <Button size="sm" variant="outline" className="h-8" onClick={() => set(now - big)} aria-label={`${title} minus ${big}`}>−{fmt(big)}</Button>
        <Button size="sm" variant="outline" className="h-8" onClick={() => set(now - 1)} aria-label={`${title} minus 1`}>−1</Button>
        <Input type="number" value={now} aria-label={`${title} now`} className="h-9 w-32 text-xl font-bold text-center" onChange={e => set(Number(e.target.value) || 0)} />
        <span className="text-sm text-muted-foreground">/ {fmt(max)}</span>
        <Button size="sm" variant="outline" className="h-8" onClick={() => set(now + 1)} aria-label={`${title} plus 1`}>+1</Button>
        <Button size="sm" variant="outline" className="h-8" onClick={() => set(now + big)} aria-label={`${title} plus ${big}`}>+{fmt(big)}</Button>
        <Button size="sm" variant="ghost" className="h-8 ml-auto text-xs" onClick={() => setShip(p => ({ ...p, [pool]: {} }))}>Restore full</Button>
      </div>
      <div className="h-2 rounded bg-muted overflow-hidden"><div className={`h-full transition-all ${pct <= 25 ? 'bg-red-500' : pct <= 60 ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${pct}%` }} /></div>
      <p className="text-[11px] text-muted-foreground font-mono leading-snug break-words">{formula}</p>
    </div>
  );
}

const SYSTEMS: { key: PowerSystem; label: string; icon: typeof Zap }[] = [
  { key: 'weapons', label: 'Weapons', icon: Crosshair },
  { key: 'shields', label: 'Shields', icon: ShieldHalf },
  { key: 'propulsion', label: 'Propulsion', icon: Rocket },
  { key: 'sensors', label: 'Sensors', icon: Radar },
  { key: 'comms', label: 'Comms', icon: Radio },
  { key: 'copilot', label: 'Copilot', icon: Bot },
];

export function ShipStatusTab() {
  const { ship, setShip } = useShip();
  const campaign = useShipCampaign();
  const f = describeIntegrityFormulas(ship);
  const shieldsMissing = getShieldsMissing(ship);
  const generated = getReactorPerTurn(ship);
  const powerMade = getPowerGenerated(ship);
  const hasReactor = ship.modules.some(m => m.category === 'reactor');
  const caps = getPowerCaps(ship);
  const used = getTotalAssigned(ship);
  const left = generated - used;
  const repairDice = shipSkillDice(ship, 'hullRepair');
  const repairDisadv = shipSkillDisadv(ship, 'hullRepair');

  return (
    <div className="p-4 space-y-4 max-w-3xl">
      <IntegrityTracker pool="hull" title="Hull Integrity" icon={Shield} now={getHullNow(ship)} max={getHullIntegrityMax(ship)} formula={f.hull} />
      <IntegrityTracker pool="structure" title="Structural Integrity" icon={Hammer} now={getStructureNow(ship)} max={getStructuralIntegrityMax(ship)} formula={f.structure} />
      {shieldsMissing.length === 0
        ? (
          <>
            <IntegrityTracker pool="shields" title="Shields" icon={ShieldHalf} now={getShieldsNow(ship)} max={getShieldMax(ship)} formula={f.shields} />
            <div className="rounded-lg border border-border bg-muted/20 px-3 py-2 text-xs text-muted-foreground space-y-0.5">
              <p>
                <span className="font-medium text-foreground">Shield generator:</span> {getShieldPoints(ship)} reactor point{getShieldPoints(ship) === 1 ? '' : 's'} in this turn, recharging{' '}
                <span className="font-medium text-foreground">{Math.round(getShieldRecharge(ship)).toLocaleString()}</span> at New round.
              </p>
              <p>Each reactor point recharges {Math.round(SHIELD_RECHARGE * 100)}% of the generator's amount ({getShieldAmount(ship).toLocaleString()} gives {(getShieldAmount(ship) * SHIELD_RECHARGE).toLocaleString(undefined, { maximumFractionDigits: 1 })} a point). At least 1 point each turn keeps the shields up.</p>
              {getShieldsNow(ship) <= 0
                ? <p className="text-amber-500">Shields are down: put in {SHIELD_JUMP_START_POINTS} reactor points in one turn (enough to recharge the generator's {getShieldAmount(ship).toLocaleString()}) to jump start them.</p>
                : getShieldPoints(ship) < 1 && <p className="text-amber-500">No reactor point in the shield generator yet: the shields will go down at New round.</p>}
            </div>
          </>
        )
        : (
          <div className="rounded-xl border border-dashed border-border bg-card p-4 space-y-1">
            <h3 className="font-bold text-foreground flex items-center gap-2"><ShieldHalf className="h-4 w-4 text-muted-foreground" />Shields <span className="text-xs font-normal text-muted-foreground">none</span></h3>
            <p className="text-xs text-muted-foreground">This ship has no shields. It needs {shieldsMissing.join(' and ')}.</p>
          </div>
        )}
      <div className="flex items-center gap-2 text-xs text-muted-foreground justify-end">
        <Wrench className="h-3 w-3" />Hull Repair {repairDisadv === 'auto-fail' ? 'auto-fail' : `${repairDice}d6`}
        {repairDisadv !== 'auto-fail' && <RollButton label={`Hull Repair (${ship.name || 'Ship'})`} diceCount={repairDice} size="sm" inherentDisadvLvl={repairDisadv as number} extras={{ inherentDisadvLvl: repairDisadv as number }} />}
      </div>

      {/* Reactor */}
      <div className="rounded-xl border border-border bg-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className="font-bold text-foreground flex items-center gap-2"><Zap className="h-4 w-4 text-amber-400" />Reactor</h3>
          <div className="text-sm">
            <span className="text-muted-foreground">The reactor makes </span><span className="font-bold text-foreground">{generated}</span><span className="text-muted-foreground"> reactor points per turn</span>
          </div>
        </div>
        {!hasReactor && <p className="text-xs text-muted-foreground">This ship has no reactor, so no power. Add a Reactor module (with a power output) on the Modules tab.</p>}
        <div className="space-y-3">
          {SYSTEMS.map(({ key, label, icon: Icon }) => {
            const mods = ship.modules.filter(m => RP_SYSTEM[m.category] === key);
            return (
              <div key={key} className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <Icon className="h-4 w-4 text-muted-foreground shrink-0" />
                  <span className="text-sm font-medium">{label}</span>
                  <span className="text-xs text-muted-foreground">{getSystemAssigned(ship, key)} of {caps[key]} (the total for all of them, not each)</span>
                </div>
                {mods.length === 0
                  ? <p className="text-[11px] text-muted-foreground pl-6">No {label.toLowerCase()} modules yet.</p>
                  : <div className="pl-6 space-y-1">{mods.map(m => <ModuleRp key={m.id} module={m} showName />)}</div>}
              </div>
            );
          })}
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-border pt-2 flex-wrap">
          <span className={`text-sm font-medium ${left < 0 ? 'text-destructive' : 'text-foreground'}`}>
            {left >= 0 ? `${left} reactor point${left === 1 ? '' : 's'} unassigned` : `Over by ${-left}`} <span className="text-muted-foreground font-normal">({used} of {generated} assigned)</span>
          </span>
          <NewRoundButton api={campaign?.api} selfId={campaign?.selfId} ship={ship} setShip={setShip} className="h-8" />
        </div>
        <p className="text-[11px] text-muted-foreground">Each system can take at most its own rating each turn, shared by all of its modules: Weapons and Shield Systems (3 + Reactor + skill), and Propulsion, Sensors and Comms (3 + their attribute), and 1 for each copilot seat. Put the points into the modules themselves. Points past a module's own max are overdrive: they do not count against the limit, but each gives half the one before and raises the overload chance. The points stay as you set them from round to round: pick next round's power before you end your turn. New round recharges the shields from the shield generators' points. Engines and the hyperdrive count as Propulsion. A first reading of the rules, to tune.</p>
      </div>
    </div>
  );
}
