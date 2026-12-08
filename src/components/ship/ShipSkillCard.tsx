import { useShip } from '../../context/ShipContext';
import { ShipSkillKey, SHIP_SKILLS, SHIP_ATTRIBUTE_INFO, SHIP_SKILL_STATION, SHIP_STATION_LABELS } from '../../types/ship';
import { SKILL_LABELS } from '../../types/character';
import type { SkillKey } from '../../types/character';
import {
  MAX_SHIP_SKILL, MIN_SHIP_SKILL, effShipAttr, effShipSkill, getShipAvailSkillPts, shipStatChangeCost, shipCostToLevel,
  shipSkillDice, shipSkillRating, shipSkillDisadv, getOperatorBonus, getNavcompBonus, getEnginePower, getManeuverDivisor, getStationCharacter, moduleBonus,
} from '../../utils/shipData';
import StatModifier from '../sheet/StatModifier';
import RollButton from '../dice/RollButton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ChevronUp, ChevronDown } from 'lucide-react';

const SKILL_KEYS = Object.keys(SKILL_LABELS) as SkillKey[];

/** The engines' power divides the Sublight Maneuvering roll: shown on that skill. */
function EngineDragRow() {
  const { ship } = useShip();
  const power = getEnginePower(ship);
  const d = getManeuverDivisor(ship);
  return (
    <div className="rounded border border-border/60 bg-muted/20 px-2 py-1.5 text-[11px] text-muted-foreground">
      Engines: {power} reactor point{power === 1 ? '' : 's'}, so the roll is divided by half of that
      {d > 1 ? <> = <span className="font-medium text-foreground">÷ {d}</span></> : ' (2 points or fewer: no division)'}.
    </div>
  );
}

/** The NavComp module's multiplier on its operator's vocation, shown on the Hyperdrive NavComp skill. */
function NavcompRow() {
  const { ship } = useShip();
  const nb = getNavcompBonus(ship);
  if (!nb) return null;
  return (
    <div className="rounded border border-border/60 bg-muted/20 px-2 py-1.5 text-[11px] text-muted-foreground">
      NavComp module: {nb.missing
        ? `${nb.who} (${nb.source}) has no vocation called "${nb.vocation}".`
        : `+${nb.bonus} dice from ${nb.who} (${nb.source}), ${nb.vocation} × ${nb.multiplier}`}
    </div>
  );
}

/** For an active roll: which station makes it, and what that station's character adds (one of their skills, or a vocation of theirs). */
function OperatorRow({ skillKey }: { skillKey: ShipSkillKey }) {
  const { ship, setShip } = useShip();
  const station = SHIP_SKILL_STATION[skillKey];
  const { ref, character } = getStationCharacter(ship, station);
  const setup = ship.operatorBonus[skillKey];
  const op = getOperatorBonus(ship, skillKey);
  const vocations = (character?.proficiencies ?? []).filter(p => p.profType === 'vocation');
  const value = setup ? `${setup.kind}:${setup.key}` : '__none__';
  const choose = (v: string) => setShip(p => {
    const next = { ...p.operatorBonus };
    if (v === '__none__') delete next[skillKey];
    else { const i = v.indexOf(':'); next[skillKey] = { kind: v.slice(0, i) as 'skill' | 'vocation', key: v.slice(i + 1) }; }
    return { ...p, operatorBonus: next };
  });
  return (
    <div className="rounded border border-border/60 bg-muted/20 px-2 py-1.5 space-y-1">
      <div className="flex items-center gap-1.5 text-[11px]">
        <span className="font-semibold text-foreground">{SHIP_STATION_LABELS[station]}{station === 'pilot' && ref && ship.stations.pilot === undefined ? ' (the captain)' : ''}:</span>
        <span className="text-muted-foreground truncate">{ref ? (character ? ref.name : `${ref.name} (not on this device)`) : (station === 'pilot' ? 'nobody connected (set the captain on the Info tab)' : 'nobody connected (set on the Info tab)')}</span>
      </div>
      <Select value={value} onValueChange={choose} disabled={!character}>
        <SelectTrigger className="h-7 text-xs" aria-label={`What the ${SHIP_STATION_LABELS[station].toLowerCase()} adds to ${SHIP_SKILLS[skillKey].label}`}><SelectValue placeholder="Adds nothing" /></SelectTrigger>
        <SelectContent>
          <SelectItem value="__none__">Adds nothing</SelectItem>
          {setup && !(setup.kind === 'vocation' ? vocations.some(v => v.name === setup.key) : true) && <SelectItem value={value}>{setup.key} (vocation not found)</SelectItem>}
          {vocations.map(v => <SelectItem key={v.id} value={`vocation:${v.name}`}>Vocation: {v.name}</SelectItem>)}
          {SKILL_KEYS.map(k => <SelectItem key={k} value={`skill:${k}`}>Skill: {SKILL_LABELS[k]}</SelectItem>)}
        </SelectContent>
      </Select>
      {op && <p className="text-[11px] text-primary">{op.bonus >= 0 ? '+' : ''}{op.bonus} dice from {op.who}'s {op.from}</p>}
    </div>
  );
}

/** One ship skill. A passive stat shows its rating; an active skill shows its dice and can be rolled (3 + attribute + skill d6). */
export default function ShipSkillCard({ skillKey }: { skillKey: ShipSkillKey }) {
  const { ship, setShip } = useShip();
  const def = SHIP_SKILLS[skillKey];
  const base = ship.skills[skillKey];
  const mod = ship.modifiers.skills[skillKey];
  const effA = effShipAttr(ship, def.attr);
  const effS = effShipSkill(ship, skillKey);
  const avail = getShipAvailSkillPts(ship);
  const incCost = shipStatChangeCost(base, 1);
  const canInc = base < MAX_SHIP_SKILL && (ship.freeBuild || avail >= incCost);
  const canDec = base > MIN_SHIP_SKILL;
  const dice = shipSkillDice(ship, skillKey);
  const op = getOperatorBonus(ship, skillKey);
  const fromModules = moduleBonus(ship, skillKey);
  const disadv = shipSkillDisadv(ship, skillKey);
  const sign = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

  const update = (v: number) => setShip(p => ({ ...p, skills: { ...p.skills, [skillKey]: v } }));
  const setMod = (v: number) => setShip(p => ({ ...p, modifiers: { ...p.modifiers, skills: { ...p.modifiers.skills, [skillKey]: v } } }));

  return (
    <div className="rounded-lg border border-border bg-card overflow-hidden">
      <div className="px-2.5 py-1.5 bg-muted/50 border-b border-border flex justify-between items-center gap-2">
        <span className="text-sm font-medium text-foreground">{def.label}</span>
        <div className="flex items-center gap-1.5 shrink-0">
          <Badge variant={def.kind === 'active' ? 'default' : 'outline'} className="text-[10px] px-1.5 py-0">{def.kind === 'active' ? 'Active roll' : 'Passive'}</Badge>
          <span className="text-xs text-muted-foreground">{SHIP_ATTRIBUTE_INFO[def.attr].abbr}</span>
        </div>
      </div>
      <div className="p-2.5 space-y-2">
        <div className="flex items-center gap-2">
          <div className="flex flex-col gap-0.5">
            <Button size="icon" variant="outline" className="h-6 w-6" onClick={() => update(base + 1)} disabled={!canInc} aria-label={`Raise ${def.label}`}><ChevronUp className="h-3 w-3" /></Button>
            <Button size="icon" variant="outline" className="h-6 w-6" onClick={() => update(base - 1)} disabled={!canDec} aria-label={`Lower ${def.label}`}><ChevronDown className="h-3 w-3" /></Button>
          </div>
          <div className="text-2xl font-bold text-foreground min-w-[2.5rem] text-center">{sign(base)}</div>
          <div className="ml-auto text-right">
            {def.kind === 'passive' ? (
              <>
                <div className="text-sm font-semibold text-foreground">Rating {shipSkillRating(ship, skillKey)}</div>
                <div className="text-xs text-muted-foreground">3 {sign(effA)} {sign(effS)}{op ? ` ${sign(op.bonus)} crew` : ''}</div>
              </>
            ) : disadv === 'auto-fail' ? (
              <>
                <div className="text-sm font-bold text-destructive">AUTO-FAIL</div>
                <div className="text-xs text-muted-foreground">3d6 · −5 or worse</div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-1 justify-end">
                  <span className="text-sm font-semibold text-foreground">{dice}d6</span>
                  {disadv > 0 && <span className="text-xs font-medium text-destructive">Dis{disadv}</span>}
                  <RollButton label={`${def.label} (${ship.name || 'Ship'})`} diceCount={dice} size="sm" inherentDisadvLvl={disadv as number} extras={{ inherentDisadvLvl: disadv as number, ...(skillKey === 'sublightManeuvering' ? { successDivisor: getManeuverDivisor(ship) } : {}) }} />
                </div>
                <div className="text-xs text-muted-foreground">3 {sign(effA)} {sign(effS)}{op ? ` ${sign(op.bonus)} crew` : ''}</div>
              </>
            )}
            {!ship.freeBuild && <div className="text-xs text-muted-foreground">Cost: {shipCostToLevel(Math.abs(base))}</div>}
          </div>
        </div>
        <p className="text-[11px] text-muted-foreground leading-snug">{def.summary}</p>
        {fromModules !== 0 && <p className="text-[11px] text-teal-400">Modules {sign(fromModules)}</p>}
        {def.kind === 'active' && <OperatorRow skillKey={skillKey} />}
        {skillKey === 'hyperdriveNavComp' && <NavcompRow />}
        {skillKey === 'sublightManeuvering' && <EngineDragRow />}
        <StatModifier value={mod} onChange={setMod} label="Mod" />
      </div>
    </div>
  );
}
