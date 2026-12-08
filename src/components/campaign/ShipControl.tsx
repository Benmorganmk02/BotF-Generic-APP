import { useState } from 'react';
import type { LoadedCampaignShip, CampaignShipsApi } from '../../hooks/useCampaignShips';
import { useShipEditor } from '../../hooks/useShipEditor';
import { useCampaignShipCopy } from '../../hooks/useCampaignShipCopy';
import { ShipProvider } from '../../context/ShipContext';
import { ShipCampaignContext } from '../../context/ShipCampaignContext';
import { DiceRollProvider } from '../../context/DiceRollContext';
import { usePersistedState } from '../../utils/usePersistedState';
import { getShipSize } from '../../types/ship';
import {
  getShieldsNow, getShieldMax, getShieldsMissing, getHullNow, getHullIntegrityMax, getStructureNow, getStructuralIntegrityMax,
  getReactorPerTurn, getTotalAssigned, endTurn, describeShipHit,
} from '../../utils/shipData';
import { ShipCombatTab } from '../ship/ShipCombatTab';
import { ShipSkillsTab, ShipStatusTab } from '../ship/ShipTabs';
import ShipDefensePrompts from './ShipDefensePrompts';
import DiceResultModal from '../dice/DiceResultModal';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { ChevronDown, ChevronRight, ExternalLink, RotateCcw, Zap } from 'lucide-react';
import { toast } from 'sonner';

const fmt = (n: number) => Math.round(n).toLocaleString();

function Bar({ label, now, max, barClass, none }: { label: string; now: number; max: number; barClass: string; none?: string }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (now / max) * 100)) : 0;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-foreground">{label}</span>
        <span className="text-muted-foreground">{none ?? <><span className="font-semibold text-foreground">{fmt(now)}</span> / {fmt(max)}</>}</span>
      </div>
      <div className="h-1.5 rounded bg-muted overflow-hidden"><div className={`h-full ${barClass} transition-all`} style={{ width: `${none ? 0 : pct}%` }} /></div>
    </div>
  );
}

/** A campaign ship run from the campaign page, in the same style as the character controls: its shields, hull and
 * structure, the reactor and New turn, and tabs to attack (rolls included), roll its subsystems and move reactor points.
 * Changes save by themselves to the campaign copy (and the owner's own ship). Mount it with `key` = the ship's id. */
export default function ShipControl({ api, row, campaignId, hitKey, onOpenSheet, onTargetChange, collapsed = false, onToggleCollapsed }: {
  api: CampaignShipsApi; row: LoadedCampaignShip; campaignId: string; hitKey: number;
  onOpenSheet: () => void; onTargetChange?: (id: string | null) => void;
  collapsed?: boolean; onToggleCollapsed?: () => void;
}) {
  const [initial] = useState(row.ship);
  const copy = useCampaignShipCopy(api, row.id, hitKey);
  const { ship, setShip, status } = useShipEditor(initial, copy.save, { campaignMode: true, externalPatch: copy.externalPatch });
  const [tab, setTab] = usePersistedState(`botv_ship_tab:${row.id}`, 'attack', 365 * 24 * 60 * 60 * 1000);
  const generated = getReactorPerTurn(ship), used = getTotalAssigned(ship);
  const noShields = getShieldsMissing(ship).length > 0;
  const statusLabel = status === 'saving' ? 'Saving...' : status === 'dirty' ? 'Unsaved' : status === 'error' ? 'Save failed, retrying' : 'Saved';
  const newTurn = () => { const r = endTurn(ship); setShip(r.ship); toast(r.note ?? 'New turn: 1 reactor point in each module.'); };

  return (
    <ShipCampaignContext.Provider value={{ api, selfId: row.id, campaignId }}>
    <ShipProvider ship={ship} setShip={setShip}>
    <DiceRollProvider>
      <div className="rounded-xl border border-sky-500/40 bg-card p-3 space-y-3" data-ship-control={row.id}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 min-w-0">
            <button onClick={onToggleCollapsed} aria-expanded={!collapsed} aria-label={collapsed ? `Expand ${ship.name}` : `Collapse ${ship.name}`}
              title={collapsed ? 'Expand' : 'Collapse to just the name'} className="text-muted-foreground hover:text-foreground shrink-0">
              {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
            <div className="min-w-0 cursor-pointer" onClick={onToggleCollapsed}>
              <h3 className="font-bold text-foreground truncate">{ship.name || 'Unnamed ship'}</h3>
              {!collapsed && <p className="text-xs text-muted-foreground">{[getShipSize(ship.size).label, ship.shipClass].filter(Boolean).join(' ')} · {ship.length} m · Level {ship.level}</p>}
            </div>
          </div>
          {!collapsed && <div className="flex items-center gap-2 flex-wrap">
            <span className={`text-[11px] ${status === 'error' ? 'text-destructive' : 'text-muted-foreground'}`} aria-live="polite">{statusLabel}</span>
            <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={onOpenSheet}><ExternalLink className="h-3 w-3" />Full sheet</Button>
          </div>}
        </div>

        {!collapsed && <>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <Bar label="Shields" now={getShieldsNow(ship)} max={getShieldMax(ship)} barClass="bg-sky-500" none={noShields ? 'none' : undefined} />
          <Bar label="Hull" now={getHullNow(ship)} max={getHullIntegrityMax(ship)} barClass="bg-red-500" />
          <Bar label="Structure" now={getStructureNow(ship)} max={getStructuralIntegrityMax(ship)} barClass="bg-amber-500" />
        </div>
        {ship.lastHit && <p className="text-[11px] text-muted-foreground">Last hit: {describeShipHit(ship.lastHit)}</p>}

        {/* the reactor this turn, and New turn (shields recharge, 1 point back in each module) */}
        <div className="rounded-md border border-border bg-muted/20 px-3 py-1.5 flex items-center gap-x-3 gap-y-1 flex-wrap text-xs">
          <Zap className="h-3.5 w-3.5 text-amber-400 shrink-0" />
          <span className={used > generated ? 'text-destructive font-semibold' : 'text-foreground'}>{used} of {generated} reactor points assigned</span>
          <span className="text-muted-foreground max-sm:hidden">Move them on the Reactor tab</span>
          <Button size="sm" variant="outline" className="h-6 text-[11px] px-2 gap-1 ml-auto" onClick={newTurn} title="Shields recharge from the shield generator's points; each module starts the turn with 1 point">
            <RotateCcw className="h-3 w-3" />New turn
          </Button>
        </div>

        {/* "X is attacking this ship": its maneuvering roll is in the Ship combat history */}
        <ShipDefensePrompts api={api} onlyShipId={row.id} note />

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="h-8 w-full">
            <TabsTrigger value="attack" className="flex-1 text-xs py-1 px-1">Attack</TabsTrigger>
            <TabsTrigger value="subsystems" className="flex-1 text-xs py-1 px-1">Subsystems</TabsTrigger>
            <TabsTrigger value="reactor" className="flex-1 text-xs py-1 px-1">Hull &amp; Reactor</TabsTrigger>
          </TabsList>
          <TabsContent value="attack" className="mt-2"><ShipCombatTab embedded onTargetChange={onTargetChange} /></TabsContent>
          <TabsContent value="subsystems" className="mt-2 [&>div]:p-0"><ShipSkillsTab /></TabsContent>
          <TabsContent value="reactor" className="mt-2 [&>div]:p-0"><ShipStatusTab /></TabsContent>
        </Tabs>
        </>}
        <DiceResultModal />
      </div>
    </DiceRollProvider>
    </ShipProvider>
    </ShipCampaignContext.Provider>
  );
}
