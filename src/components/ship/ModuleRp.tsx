import { useShip } from '../../context/ShipContext';
import { RP_SYSTEM } from '../../types/ship';
import type { ShipModule } from '../../types/ship';
import {
  getPowerCaps, getSystemAssigned, setModuleRp, getModuleMaxPoints, getOverdrivePoints, getEffectivePoints, getOverloadChance,
} from '../../utils/shipData';
import { Button } from '@/components/ui/button';
import { Minus, Plus, Flame } from 'lucide-react';

const SYSTEM_TEXT = { weapons: 'Weapons Systems', shields: 'Shield Systems', propulsion: 'Propulsion', sensors: 'Sensors', comms: 'Comms', copilot: 'Copilot' } as const;

/** Reactor points for one module. A system's limit (from its attribute and skill) is the total for ALL its modules together, overdrive
 * points included. Points past a module's max are overdrive: each gives half the one before, and the chance of an overload rises. */
export default function ModuleRp({ module: m, showName }: { module: ShipModule; showName?: boolean }) {
  const { ship, setShip } = useShip();
  const sys = RP_SYSTEM[m.category];
  if (!sys) return null;
  const cap = getPowerCaps(ship)[sys];
  const systemUsed = getSystemAssigned(ship, sys);
  const rp = m.rp ?? 0;
  const max = getModuleMaxPoints(m);
  const over = getOverdrivePoints(m);
  const set = (v: number) => setShip(p => setModuleRp(p, m.id, v));
  const canAdd = (setModuleRp(ship, m.id, rp + 1).modules.find(x => x.id === m.id)?.rp ?? 0) > rp;
  return (
    <div className="space-y-0.5">
      <div className="flex items-center gap-2 flex-wrap">
        {showName && <span className="text-sm w-36 truncate" title={m.name}>{m.name}</span>}
        {!showName && <span className="text-xs font-medium text-foreground w-28 shrink-0">Reactor points</span>}
        <Button size="icon" variant="outline" className="h-7 w-7" onClick={() => set(rp - 1)} disabled={rp <= 0} aria-label={`Fewer reactor points to ${m.name}`}><Minus className="h-3 w-3" /></Button>
        <span className={`w-8 text-center text-lg font-bold ${over > 0 ? 'text-orange-500' : ''}`} aria-label={`${m.name} reactor points`}>{rp}</span>
        <Button size="icon" variant="outline" className="h-7 w-7" onClick={() => set(rp + 1)} disabled={!canAdd} aria-label={`More reactor points to ${m.name}`}><Plus className="h-3 w-3" /></Button>
        <span className="text-[11px] text-muted-foreground">max {max} here · {systemUsed} of {cap} used by all {SYSTEM_TEXT[sys]} modules together</span>
      </div>
      {over > 0 && (
        <p className="text-[11px] text-orange-500 flex items-center gap-1 pl-1" aria-label={`${m.name} overdrive`}>
          <Flame className="h-3 w-3 shrink-0" />Overdrive +{over}: {Math.round((getEffectivePoints(m) / max) * 100)}% of full output, overload chance {Math.round(getOverloadChance(m) * 100)}%
        </p>
      )}
    </div>
  );
}
