import type { ReactNode } from 'react';
import { useShipEditor } from '../../hooks/useShipEditor';
import type { Ship } from '../../types/ship';
import { ShipProvider } from '../../context/ShipContext';
import { DiceRollProvider } from '../../context/DiceRollContext';
import { getShipAvailAttrPts, getShipAvailSkillPts, getHullIntegrityMax, getHullNow, isShipDestroyed } from '../../utils/shipData';
import { getShipSize } from '../../types/ship';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Home, Save, Loader2, Rocket } from 'lucide-react';
import { ShipInfoTab, ShipAttributesTab, ShipSkillsTab, ShipStatusTab } from './ShipTabs';
import { ShipModulesTab } from './ShipModulesTab';
import { ShipCombatTab } from './ShipCombatTab';
import DiceRollPanel from '../dice/DiceRollPanel';
import DiceResultModal from '../dice/DiceResultModal';

interface Props {
  initialShip: Ship;
  /** `patch`: changes that came back from the save (a hit that landed meanwhile) and are taken into the sheet. */
  onSave: (ship: Ship, opts?: { silent?: boolean }) => Promise<{ cloudId?: string; patch?: Partial<Ship> } | void>;
  onHome: () => void;
  /** A campaign copy: not kept on this device as your own ship, and saved by itself a moment after each change. */
  campaignMode?: boolean;
  /** Shown under the header (e.g. "your ship is being attacked"). */
  banner?: ReactNode;
  /** Changes from outside (a hit from another ship): applied once per key. */
  externalPatch?: { key: string; patch: Partial<Ship> } | null;
}

function CompactPool({ label, value, free }: { label: string; value: number; free: boolean }) {
  return (
    <div className="flex flex-col items-center min-w-[44px]">
      <span className={`text-sm font-bold leading-none ${!free && value < 0 ? 'text-destructive' : 'text-foreground'}`}>{free ? '∞' : value}</span>
      <span className="text-[10px] text-muted-foreground leading-tight mt-0.5">{label}</span>
    </div>
  );
}

/** A ship sheet: the same shape as a character sheet (Info, Attributes, Skills) plus a Status tab for the hull and reactor. */
export default function ShipSheet({ initialShip, onSave, onHome, campaignMode, banner, externalPatch }: Props) {
  const { ship, setShip, saving, save: handleSave } = useShipEditor(initialShip, onSave, { campaignMode, externalPatch });

  return (
    <ShipProvider ship={ship} setShip={setShip}>
      <DiceRollProvider>
        <div className="min-h-screen bg-background flex flex-col">
          <div className="sticky top-0 z-10 bg-background/95 backdrop-blur border-b border-border">
            <div className="px-4 py-2 flex items-center gap-3">
              <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={onHome} aria-label="Home"><Home className="h-4 w-4" /></Button>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <Rocket className="h-4 w-4 text-primary shrink-0" />
                  <h1 className="text-base font-bold text-foreground truncate">{ship.name || 'Unnamed Ship'}</h1>
                  <Badge variant="secondary" className="text-xs">Ship</Badge>
                  {campaignMode && <Badge className="text-xs bg-amber-500/20 text-amber-400 border border-amber-500/40">Campaign Copy</Badge>}
                  {isShipDestroyed(ship) && <Badge className="text-xs bg-red-500/20 text-red-400 border border-red-500/40">Destroyed</Badge>}
                  <span className="text-xs text-muted-foreground">{[getShipSize(ship.size).label, ship.shipClass].filter(Boolean).join(' ')}</span>
                  <span className="text-xs text-muted-foreground">{ship.length} m · Lvl {ship.level}</span>
                  <span className="text-xs text-muted-foreground hidden sm:inline">· Hull {getHullNow(ship).toLocaleString()}/{getHullIntegrityMax(ship).toLocaleString()}</span>
                </div>
              </div>
              <Button size="sm" onClick={handleSave} disabled={saving} className="shrink-0">
                {saving ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Save className="h-3.5 w-3.5 mr-1.5" />}
                Save
              </Button>
            </div>
            <div className="px-4 pb-2 flex items-center gap-4 border-t border-border/50 flex-wrap">
              <span className="text-[10px] text-muted-foreground uppercase tracking-wide shrink-0 pt-1.5">{ship.freeBuild ? 'Free build' : 'Points:'}</span>
              <div className="flex gap-4 pt-1.5">
                <CompactPool label="System" value={getShipAvailAttrPts(ship)} free={ship.freeBuild} />
                <CompactPool label="Subsystem" value={getShipAvailSkillPts(ship)} free={ship.freeBuild} />
              </div>
            </div>
          </div>

          {banner}
          <Tabs defaultValue={campaignMode ? 'combat' : 'info'} className="flex-1 flex flex-col">
            <div className="px-4 pt-3">
              <TabsList className="flex-wrap h-auto gap-1 w-full">
                <TabsTrigger value="info">Info</TabsTrigger>
                <TabsTrigger value="attributes">Systems</TabsTrigger>
                <TabsTrigger value="skills">Subsystems</TabsTrigger>
                <TabsTrigger value="modules">Modules</TabsTrigger>
                <TabsTrigger value="status">Hull &amp; Reactor</TabsTrigger>
                <TabsTrigger value="combat">Combat</TabsTrigger>
              </TabsList>
            </div>
            <div className="flex-1 overflow-y-auto pb-16">
              <TabsContent value="info"><ShipInfoTab /></TabsContent>
              <TabsContent value="attributes"><ShipAttributesTab /></TabsContent>
              <TabsContent value="skills"><ShipSkillsTab /></TabsContent>
              <TabsContent value="modules"><ShipModulesTab /></TabsContent>
              <TabsContent value="status"><ShipStatusTab /></TabsContent>
              <TabsContent value="combat"><ShipCombatTab /></TabsContent>
            </div>
          </Tabs>
        </div>

        <DiceRollPanel />
        <DiceResultModal />
      </DiceRollProvider>
    </ShipProvider>
  );
}
