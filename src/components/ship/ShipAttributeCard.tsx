import { useShip } from '../../context/ShipContext';
import { ShipAttrKey, SHIP_ATTRIBUTE_INFO } from '../../types/ship';
import {
  MAX_SHIP_ATTR, MIN_SHIP_ATTR, effShipAttr, getShipAvailAttrPts, shipStatChangeCost, shipCostToLevel,
  getHullIntegrityMax, getStructuralIntegrityMax, getReactorPerTurn, getPowerCaps, moduleBonus,
} from '../../utils/shipData';
import StatModifier from '../sheet/StatModifier';
import { Button } from '@/components/ui/button';
import { ChevronUp, ChevronDown } from 'lucide-react';

/** What this attribute means for the ship right now (hull points, reactor points, ratings). */
function useEffectLine(attr: ShipAttrKey): string {
  const { ship } = useShip();
  const eff = effShipAttr(ship, attr);
  if (attr === 'hul') return `Hull Integrity ${getHullIntegrityMax(ship).toLocaleString()}`;
  if (attr === 'strc') return `Structural Integrity ${getStructuralIntegrityMax(ship).toLocaleString()}`;
  if (attr === 'rctr') return `Reactor makes ${getReactorPerTurn(ship)} reactor points per turn`;
  if (attr === 'prop') return `Up to ${getPowerCaps(ship).propulsion} RP to propulsion per turn`;
  return `Rating ${3 + eff}`;
}

export default function ShipAttributeCard({ attrKey }: { attrKey: ShipAttrKey }) {
  const { ship, setShip } = useShip();
  const { abbr, full, summary } = SHIP_ATTRIBUTE_INFO[attrKey];
  const base = ship.attributes[attrKey];
  const mod = ship.modifiers.attributes[attrKey];
  const eff = effShipAttr(ship, attrKey);
  const avail = getShipAvailAttrPts(ship);
  const incCost = shipStatChangeCost(base, 1);
  const canInc = base < MAX_SHIP_ATTR && (ship.freeBuild || avail >= incCost);
  const canDec = base > MIN_SHIP_ATTR;
  const effect = useEffectLine(attrKey);

  const update = (v: number) => setShip(p => ({ ...p, attributes: { ...p.attributes, [attrKey]: v } }));
  const setMod = (v: number) => setShip(p => ({ ...p, modifiers: { ...p.modifiers, attributes: { ...p.modifiers.attributes, [attrKey]: v } } }));
  const totalSpent = shipCostToLevel(Math.abs(base));

  return (
    <div className="rounded-xl border border-border bg-card overflow-hidden shadow-sm">
      <div className="px-3 py-2 bg-primary/15 border-b border-border flex justify-between items-center">
        <span className="font-bold text-primary">{abbr}</span>
        <span className="text-xs text-muted-foreground">{full}</span>
      </div>
      <div className="p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-center min-w-[3rem]">
            <div className="text-3xl font-bold text-foreground">{base >= 0 ? `+${base}` : base}</div>
            {mod !== 0 && <div className="text-xs text-teal-400">Mod {mod >= 0 ? '+' : ''}{mod}</div>}
          </div>
          <div className="flex flex-col gap-1">
            <Button size="icon" variant="outline" className="h-7 w-7" onClick={() => update(base + 1)} disabled={!canInc} aria-label={`Raise ${full}`}><ChevronUp className="h-3 w-3" /></Button>
            <Button size="icon" variant="outline" className="h-7 w-7" onClick={() => update(base - 1)} disabled={!canDec} aria-label={`Lower ${full}`}><ChevronDown className="h-3 w-3" /></Button>
          </div>
          <div className="text-right text-sm space-y-0.5">
            <div className="text-base font-semibold text-foreground">{eff >= 0 ? `+${eff}` : eff}</div>
            <div className="text-xs text-muted-foreground">effective</div>
            {!ship.freeBuild && <>
              <div className="text-xs text-muted-foreground">{base < 0 ? `Refund: ${totalSpent}` : `Cost: ${totalSpent}`}</div>
              <div className="text-xs text-muted-foreground">Next: {base < MAX_SHIP_ATTR ? incCost : '—'}</div>
            </>}
          </div>
        </div>
        <p className="text-xs font-medium text-foreground">{effect}</p>
        {moduleBonus(ship, attrKey) !== 0 && <p className="text-[11px] text-teal-400">Modules {moduleBonus(ship, attrKey) >= 0 ? '+' : ''}{moduleBonus(ship, attrKey)}</p>}
        <p className="text-[11px] text-muted-foreground leading-snug">{summary}</p>
        <StatModifier value={mod} onChange={setMod} label="Modifier (upgrades)" />
      </div>
    </div>
  );
}
