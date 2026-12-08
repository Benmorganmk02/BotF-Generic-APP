import { useParams, useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { isGuestMode } from '../utils/storage';
import type { Ship } from '../types/ship';
import { normalizeShip } from '../utils/shipData';
import { getLocalShip, saveLocalShip } from '../utils/shipStorage';
import { getShips, saveShip } from '../lib/api/ships';
import ShipSheet from '../components/ship/ShipSheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Home, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';

export default function ShipSheetPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [ship, setShip] = useState<Ship | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!id) { setNotFound(true); setLoading(false); return; }
    const local = getLocalShip(id);
    if (local) { setShip(normalizeShip(local)); setLoading(false); return; }
    // Not on this device: look in the account
    if (user && !isGuestMode()) {
      getShips().then(r => {
        const match = r.ships.map(s => { try { return { ...(JSON.parse(s.data) as Ship), cloudId: s.cloudId }; } catch { return null; } }).find(s => s && s.id === id);
        if (match) { const s = normalizeShip(match); saveLocalShip(s); setShip(s); } else setNotFound(true);
        setLoading(false);
      }).catch(() => { setNotFound(true); setLoading(false); });
    } else { setNotFound(true); setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const handleSave = async (s: Ship): Promise<{ cloudId?: string } | void> => {
    saveLocalShip(s);
    if (user && !isGuestMode()) {
      try {
        const r = await saveShip({ cloudId: s.cloudId, name: s.name, data: JSON.stringify(s) });
        saveLocalShip({ ...s, cloudId: r.cloudId });
        toast.success('Ship saved to your account!');
        return { cloudId: r.cloudId };
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Could not save to your account. Kept on this device.');
        return;
      }
    }
    toast.success('Ship saved on this device!');
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background p-4 space-y-4">
        <Skeleton className="h-12 w-full" />
        <div className="grid grid-cols-3 gap-3">{[1, 2, 3].map(i => <Skeleton key={i} className="h-40" />)}</div>
      </div>
    );
  }
  if (notFound || !ship) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="text-center space-y-4 max-w-sm">
          <AlertCircle className="h-12 w-12 text-muted-foreground/40 mx-auto" />
          <h2 className="text-lg font-bold text-foreground">Ship Not Found</h2>
          <p className="text-sm text-muted-foreground">This ship may have been deleted or isn't available on this device.</p>
          <Button onClick={() => navigate('/')}><Home className="h-4 w-4 mr-2" />Go Home</Button>
        </div>
      </div>
    );
  }
  return <ShipSheet initialShip={ship} onSave={handleSave} onHome={() => navigate('/')} />;
}
