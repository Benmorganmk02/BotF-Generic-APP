import { useEffect, useState } from 'react';
import type { Ship } from '../../types/ship';
import { getShipSize } from '../../types/ship';
import {
  normalizeShip, getShieldsNow, getShieldMax, getHullNow, getHullIntegrityMax, getStructureNow, getStructuralIntegrityMax, describeShipHit,
  isShipDestroyed,
} from '../../utils/shipData';
import { getLocalShips, saveLocalShip } from '../../utils/shipStorage';
import { getShips } from '../../lib/api/ships';
import SpaceMap from './SpaceMap';
import ShipControl from './ShipControl';
import ShipCombatLog from './ShipCombatLog';
import { usePersistedState } from '../../utils/usePersistedState';
import { addShipToCampaign, removeCampaignShip, CAMPAIGN_SHIPS_SETUP_HINT } from '../../lib/api/campaignShips';
import type { CampaignShipsApi, LoadedCampaignShip } from '../../hooks/useCampaignShips';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from '@/components/ui/alert-dialog';
import { Rocket, Plus, Trash2, Edit, Loader2, UserCheck, Map as MapIcon, LogOut } from 'lucide-react';
import { toast } from 'sonner';

const fmt = (n: number) => Math.round(n).toLocaleString();

/** The campaign's Ships: everyone's ships in this campaign, with their shields, hull and structure, ready for ship-vs-ship combat. */
export default function CampaignShips({ api, campaignId, onOpen, addOpen, setAddOpen, showMap, onOpenMap, onCloseMap, onReveal }: {
  api: CampaignShipsApi; campaignId: string; onOpen: (campaignShipId: string) => void; addOpen: boolean; setAddOpen: (v: boolean) => void;
  /** The space map shows only while the GM has it open (opened from this tab; the battle map opens from Combat). */
  showMap: boolean;
  /** The GM opens or closes the space map for everyone. */
  onOpenMap?: () => void; onCloseMap?: () => void;
  /** Called when "Show controls" is pressed, so the page can show where the controls are. */
  onReveal?: () => void;
}) {
  const [removeTarget, setRemoveTarget] = useState<LoadedCampaignShip | null>(null);
  const setupMissing = api.error === CAMPAIGN_SHIPS_SETUP_HINT;
  // Ship controls: the ship this screen runs from the campaign page (its owner or the GM), kept on this device
  const runnable = api.ships.filter(s => s.canEdit);
  const [shownId, setShownId] = usePersistedState<string>(`botv_ship_shown:${campaignId}`, '', 365 * 24 * 60 * 60 * 1000);
  const shown = runnable.find(s => s.id === shownId) ?? runnable[0] ?? null;
  const [collapsed, setCollapsed] = usePersistedState<boolean>(`botv_ship_control_collapsed:${campaignId}`, false, 365 * 24 * 60 * 60 * 1000);
  const [targetId, setTargetId] = useState<string | null>(null);
  const showControls = (id: string) => {
    setShownId(id); setCollapsed(false);
    onReveal?.();
    requestAnimationFrame(() => document.querySelector('[data-ship-controls]')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  const handleRemove = async () => {
    if (!removeTarget) return;
    try { await removeCampaignShip({ campaignShipId: removeTarget.id }); toast.success(`${removeTarget.name} left the campaign.`); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Could not remove the ship.'); }
    setRemoveTarget(null);
    void api.refresh();
  };

  if (api.loading && api.ships.length === 0) return null;
  return (
    <div className="space-y-2 pt-2">
      <div className="flex items-center gap-2">
        <Rocket className="h-4 w-4 text-sky-400 shrink-0" />
        <h2 className="text-sm font-semibold text-foreground">Ships</h2>
        <span className="text-xs text-muted-foreground max-sm:hidden">Run your ship from Ship controls: rolls, reactor and attacks</span>
        <div className="flex-1 h-px bg-border" />
        {!setupMissing && <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setAddOpen(true)}><Plus className="h-3.5 w-3.5 mr-1" />Add Ship</Button>}
      </div>
      {setupMissing ? (
        <p className="text-xs text-muted-foreground">{api.isGM ? CAMPAIGN_SHIPS_SETUP_HINT : 'Ships can be added once the GM has set them up.'}</p>
      ) : api.error ? (
        <p className="text-xs text-destructive">{api.error}</p>
      ) : api.ships.length === 0 ? (
        <p className="text-xs text-muted-foreground">No ships yet. Add one of yours to fight other ships in this campaign.</p>
      ) : (
        <>
          {/* the space map, with the ship combat history under it (like the battle map and its combat history) */}
          {showMap ? (
            <div className="rounded-xl border border-sky-500/30 bg-card p-3 space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <MapIcon className="h-4 w-4 text-sky-400 shrink-0" />
                <h3 className="text-sm font-semibold text-foreground">Space map</h3>
                {onCloseMap && <Button size="sm" variant="outline" className="h-7 text-xs gap-1 ml-auto" onClick={onCloseMap} title="Close the space map for everyone (ships keep their places)"><LogOut className="h-3 w-3" />Close space map</Button>}
              </div>
              <SpaceMap api={api} focusId={shown?.id} targetId={targetId ?? undefined} />
            </div>
          ) : onOpenMap ? (
            <div className="flex items-center gap-2 flex-wrap rounded-xl border border-dashed border-border p-3">
              <span className="text-xs text-muted-foreground flex-1 min-w-[12rem]">The space map is closed. Opening it shows it to everyone here.</span>
              <Button size="sm" className="h-7 text-xs gap-1" onClick={onOpenMap}><MapIcon className="h-3 w-3" />Open space map</Button>
            </div>
          ) : <p className="text-[11px] text-muted-foreground">The space map shows here when the GM opens it.</p>}
          <ShipCombatLog api={api} />

          {/* Ship controls: run a ship from here, like the character controls */}
          {shown && (
            <div className="space-y-2" data-ship-controls>
              <div className="flex items-center gap-2 flex-wrap">
                <UserCheck className="h-4 w-4 text-sky-400 shrink-0" />
                <h3 className="text-sm font-semibold text-foreground whitespace-nowrap">Ship controls</h3>
                <span className="text-xs text-muted-foreground max-sm:hidden">Changes save by themselves</span>
                {runnable.length > 1 && (
                  <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label="Choose the ship to run">
                    {runnable.map(s => (
                      <Button key={s.id} size="sm" variant={s.id === shown.id ? 'default' : 'outline'} aria-pressed={s.id === shown.id}
                        className={`h-7 text-xs max-w-[12rem] ${s.id === shown.id ? 'bg-sky-500 hover:bg-sky-500/90 text-black' : ''}`} onClick={() => setShownId(s.id)}>
                        <span className="truncate">{s.name}{isShipDestroyed(s.ship) ? ' (destroyed)' : ''}</span>
                      </Button>
                    ))}
                  </div>
                )}
              </div>
              <ShipControl key={shown.id} api={api} row={shown} campaignId={campaignId} hitKey={0} onOpenSheet={() => onOpen(shown.id)}
                onTargetChange={setTargetId} collapsed={collapsed} onToggleCollapsed={() => setCollapsed(v => !v)} />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {api.ships.map(s => <ShipCard key={s.id} s={s} shown={s.id === shown?.id} onShow={() => showControls(s.id)} onOpen={() => onOpen(s.id)} onRemove={() => setRemoveTarget(s)} />)}
          </div>
        </>
      )}

      <AddShipDialog open={addOpen} onClose={() => setAddOpen(false)} campaignId={campaignId} onAdded={() => void api.refresh()} />
      <AlertDialog open={!!removeTarget} onOpenChange={() => setRemoveTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {removeTarget?.name} from the campaign?</AlertDialogTitle>
            <AlertDialogDescription>Only the campaign copy is removed (with its damage). The ship itself stays in your Ships tab.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void handleRemove()} className="bg-destructive text-destructive-foreground">Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Bar({ label, now, max, color }: { label: string; now: number; max: number; color: string }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (now / max) * 100)) : 0;
  return (
    <div className="space-y-0.5">
      <div className="flex justify-between text-[10px]"><span className="text-muted-foreground">{label}</span><span className="text-foreground font-medium">{max > 0 ? `${fmt(now)} / ${fmt(max)}` : 'none'}</span></div>
      <div className="h-1.5 rounded-full bg-muted overflow-hidden"><div className={`h-full ${color}`} style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

function ShipCard({ s, shown, onShow, onOpen, onRemove }: { s: LoadedCampaignShip; shown: boolean; onShow: () => void; onOpen: () => void; onRemove: () => void }) {
  const ship = s.ship;
  return (
    <div className={`rounded-xl border ${shown ? 'border-sky-500/60' : 'border-border'} bg-card p-3 space-y-2 relative group`}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="font-bold text-foreground truncate flex items-center gap-1.5"><Rocket className="h-4 w-4 text-primary shrink-0" />{s.name}</h3>
          <p className="text-[11px] text-muted-foreground truncate">{[getShipSize(ship.size).label, ship.shipClass].filter(Boolean).join(' · ')} · {ship.length} m · Lvl {ship.level}</p>
        </div>
        {s.canEdit && (
          <div className="flex shrink-0">
            <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Open ${s.name}`} onClick={e => { e.stopPropagation(); onOpen(); }}><Edit className="h-3.5 w-3.5" /></Button>
            <Button size="icon" variant="ghost" className="h-7 w-7 hover-reveal" aria-label={`Remove ${s.name}`} onClick={e => { e.stopPropagation(); onRemove(); }}><Trash2 className="h-3.5 w-3.5" /></Button>
          </div>
        )}
      </div>
      <div className="flex items-center gap-1.5 flex-wrap">
        <Badge className="text-[10px] border bg-sky-500/20 text-sky-400 border-sky-500/40">Ship</Badge>
        {isShipDestroyed(ship) && <Badge className="text-[10px] border bg-red-500/20 text-red-400 border-red-500/40">Destroyed</Badge>}
        <span className="text-[11px] text-muted-foreground truncate">{s.isMine ? 'Yours' : s.ownerEmail}</span>
      </div>
      <Bar label="Shields" now={getShieldsNow(ship)} max={getShieldMax(ship)} color="bg-sky-400" />
      <Bar label="Hull Integrity" now={getHullNow(ship)} max={getHullIntegrityMax(ship)} color="bg-emerald-500" />
      <Bar label="Structural Integrity" now={getStructureNow(ship)} max={getStructuralIntegrityMax(ship)} color="bg-amber-500" />
      {ship.lastHit && <p className="text-[10px] text-destructive">Last hit: {describeShipHit(ship.lastHit)}</p>}
      {s.canEdit && (
        <Button size="sm" variant={shown ? 'secondary' : 'outline'} className="h-7 w-full text-xs gap-1" disabled={shown} onClick={onShow}>
          <UserCheck className="h-3 w-3" />{shown ? 'Controls shown' : 'Show controls'}
        </Button>
      )}
    </div>
  );
}

function AddShipDialog({ open, onClose, campaignId, onAdded }: { open: boolean; onClose: () => void; campaignId: string; onAdded: () => void }) {
  const [ships, setShips] = useState<Ship[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    (async () => {
      let list: Ship[] = [];
      try {
        const r = await getShips();
        list = r.ships.map(s => { try { return { ...normalizeShip(JSON.parse(s.data) as Ship), cloudId: s.cloudId }; } catch { return null; } }).filter(Boolean) as Ship[];
        list.forEach(saveLocalShip);
      } catch { /* the ships table may not be set up: use this device's ships */ }
      const known = new Set(list.map(s => s.id));
      if (!cancelled) { setShips([...list, ...getLocalShips().filter(s => !known.has(s.id))]); setLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [open]);

  const add = async (ship: Ship) => {
    setAdding(ship.id);
    try {
      await addShipToCampaign({ campaignId, ship });
      toast.success(`${ship.name} joined the campaign.`);
      onAdded();
      onClose();
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not add the ship.'); }
    finally { setAdding(null); }
  };

  return (
    <Dialog open={open} onOpenChange={v => { if (!v) onClose(); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle>Add one of your ships</DialogTitle></DialogHeader>
        <div className="space-y-1.5 max-h-80 overflow-y-auto py-1">
          {loading ? <p className="text-sm text-muted-foreground">Loading your ships…</p>
            : ships.length === 0 ? <p className="text-sm text-muted-foreground">You have no ships yet. Build one in the Ships tab on the home page.</p>
            : ships.map(s => (
              <button key={s.id} type="button" disabled={!!adding} onClick={() => void add(s)}
                className="w-full text-left rounded-lg border border-border px-3 py-2 hover:border-primary/50 disabled:opacity-60 flex items-center gap-2">
                <Rocket className="h-4 w-4 text-primary shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-foreground truncate">{s.name || 'Unnamed'}</span>
                  <span className="block text-[11px] text-muted-foreground truncate">{[getShipSize(s.size).label, s.shipClass].filter(Boolean).join(' · ')} · Lvl {s.level}</span>
                </span>
                {adding === s.id && <Loader2 className="h-4 w-4 animate-spin" />}
              </button>
            ))}
        </div>
        <p className="text-[11px] text-muted-foreground">The campaign gets a copy. Saving it in the campaign also updates your own ship.</p>
        <DialogFooter><Button variant="outline" onClick={onClose}>Close</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
