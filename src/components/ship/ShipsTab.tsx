import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { isGuestMode } from '../../utils/storage';
import type { Ship } from '../../types/ship';
import { createDefaultShip, normalizeShip, getHullIntegrityMax, getHullNow } from '../../utils/shipData';
import { SHIP_SIZES, SHIP_LEVELS, getShipSize } from '../../types/ship';
import type { ShipSizeKey } from '../../types/ship';
import { getLocalShips, saveLocalShip, deleteLocalShip } from '../../utils/shipStorage';
import { getShips, saveShip, deleteShip, SHIPS_SETUP_HINT } from '../../lib/api/ships';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from '@/components/ui/alert-dialog';
import { Plus, Rocket, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

/** The Ships tab on the home page: your ships, and a button to make a new one. */
export default function ShipsTab() {
  const { user, isLoading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [ships, setShips] = useState<Ship[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [shipClass, setShipClass] = useState('');
  const [size, setSize] = useState<ShipSizeKey>('medium');
  const [length, setLength] = useState('10');
  const [level, setLevel] = useState('1');
  const [deleteTarget, setDeleteTarget] = useState<Ship | null>(null);
  const cloud = !!user && !isGuestMode();

  useEffect(() => {
    if (authLoading) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      if (cloud) {
        try {
          const r = await getShips();
          const list = r.ships.map(s => { try { return { ...normalizeShip(JSON.parse(s.data) as Ship), cloudId: s.cloudId }; } catch { return null; } }).filter(Boolean) as Ship[];
          list.forEach(saveLocalShip);
          // ships made on this device before the cloud table existed stay in the list
          const known = new Set(list.map(s => s.id));
          if (!cancelled) setShips([...list, ...getLocalShips().filter(s => !known.has(s.id))]);
        } catch (e) {
          if (!cancelled) { setShips(getLocalShips()); if (e instanceof Error && e.message === SHIPS_SETUP_HINT) toast.info(SHIPS_SETUP_HINT, { id: 'ships-setup', duration: 8000 }); }
        }
      } else if (!cancelled) setShips(getLocalShips());
      if (!cancelled) setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [user, authLoading, cloud]);

  const handleCreate = async () => {
    const ship = { ...createDefaultShip(name.trim() || 'New Ship', shipClass.trim(), '', size, Math.max(1, Number(length) || 10)), level: Number(level) || 1 };
    saveLocalShip(ship);
    if (cloud) {
      try { const r = await saveShip({ name: ship.name, data: JSON.stringify(ship) }); saveLocalShip({ ...ship, cloudId: r.cloudId }); }
      catch (e) { toast.error(e instanceof Error ? e.message : 'Could not save to your account. Kept on this device.'); }
    }
    setCreateOpen(false); setName(''); setShipClass(''); setSize('medium'); setLength('10'); setLevel('1');
    navigate(`/ship/${ship.id}`);
  };

  const handleDelete = async (ship: Ship) => {
    deleteLocalShip(ship.id);
    if (cloud && ship.cloudId) { try { await deleteShip({ cloudId: ship.cloudId }); } catch { toast.error('Could not delete it from your account.'); } }
    setShips(prev => prev.filter(s => s.id !== ship.id));
    setDeleteTarget(null);
    toast.success('Ship deleted.');
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-foreground">Your Ships</h2>
        <div className="flex items-center gap-2">
          <Button size="sm" onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4 mr-1" />New Ship</Button>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">{[1, 2].map(i => <Skeleton key={i} className="h-28 rounded-xl" />)}</div>
      ) : ships.length === 0 ? (
        <div className="text-center py-20 space-y-3">
          <Rocket className="h-12 w-12 text-muted-foreground/40 mx-auto" />
          <p className="text-muted-foreground">No ships yet.</p>
          <Button onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4 mr-1" />Build your first ship</Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
          {ships.map(s => (
            <div key={s.id} className="rounded-xl border border-border bg-card p-4 hover:border-primary/50 transition-colors cursor-pointer group relative" onClick={() => navigate(`/ship/${s.id}`)}>
              <div className="absolute top-2 right-2 flex">
                <Button size="icon" variant="ghost" className="h-7 w-7 hover-reveal" aria-label={`Delete ${s.name}`}
                  onClick={e => { e.stopPropagation(); setDeleteTarget(s); }}><Trash2 className="h-3.5 w-3.5" /></Button>
              </div>
              <div className="space-y-2">
                <h3 className="font-bold text-foreground truncate pr-16 flex items-center gap-1.5"><Rocket className="h-4 w-4 text-primary shrink-0" />{s.name || 'Unnamed'}</h3>
                <p className="text-xs text-muted-foreground truncate">{[getShipSize(s.size).label, s.shipClass, s.model].filter(Boolean).join(' · ')} · {s.length} m</p>
                <div className="flex items-center gap-2">
                  <Badge className="text-xs border bg-sky-500/20 text-sky-400 border-sky-500/40">Ship</Badge>
                  <span className="text-xs text-muted-foreground">Level {s.level}</span>
                  <span className="text-xs text-muted-foreground">Hull {getHullNow(s).toLocaleString()}/{getHullIntegrityMax(s).toLocaleString()}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>New Ship</DialogTitle></DialogHeader>
          <div className="space-y-3 py-1">
            <div className="space-y-1"><Label>Ship name</Label><Input value={name} onChange={e => setName(e.target.value)} placeholder="Name your ship..." autoFocus onKeyDown={e => { if (e.key === 'Enter') void handleCreate(); }} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Size</Label>
                <Select value={size} onValueChange={v => setSize(v as ShipSizeKey)}>
                  <SelectTrigger aria-label="Ship size"><SelectValue /></SelectTrigger>
                  <SelectContent>{SHIP_SIZES.map(s => <SelectItem key={s.key} value={s.key}>{s.label} (×{s.multiplier})</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Length (m)</Label>
                <Input type="number" min={1} value={length} onChange={e => setLength(e.target.value)} aria-label="Ship length in meters" />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Level</Label>
              <Select value={level} onValueChange={setLevel}>
                <SelectTrigger aria-label="Ship level"><SelectValue /></SelectTrigger>
                <SelectContent>{SHIP_LEVELS.map(l => <SelectItem key={l.value} value={String(l.value)}>{l.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1"><Label>Class</Label><Input value={shipClass} onChange={e => setShipClass(e.target.value)} placeholder="Corvette, light freighter, starfighter..." onKeyDown={e => { if (e.key === 'Enter') void handleCreate(); }} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button onClick={() => void handleCreate()}>Create Ship</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={() => setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleteTarget?.name}?</AlertDialogTitle>
            <AlertDialogDescription>This action cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => deleteTarget && void handleDelete(deleteTarget)} className="bg-destructive text-destructive-foreground">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
