import { useState } from 'react';
import type { Ship } from '../../types/ship';
import type { CampaignShipsApi } from '../../hooks/useCampaignShips';
import { endTurn } from '../../utils/shipData';
import { Button } from '@/components/ui/button';
import { RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

/** New round: the one action for a new turn and a new round (Amdrick 2026-12-19). Shields are kept up or recharged from the reactor
 * points in the shield generators, the reactor points stay as set (pick next round's power before you end your turn), and in a
 * campaign every ship you run starts the round again on the space map (nothing flown or turned, a new maneuvering roll, no target).
 * Ships must fly their full distance first; the GM can go on anyway. Without a campaign it is just this ship's shields.
 * `self`/`ship`: the ship open in an editor here, so changes not saved yet are used. */
export default function NewRoundButton({ api, selfId, ship, setShip, className = '' }: {
  api?: CampaignShipsApi | null; selfId?: string; ship?: Ship; setShip?: (s: Ship) => void; className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const run = async (force: boolean) => {
    if (!api) {
      if (!ship || !setShip) return;
      const r = endTurn(ship); setShip(r.ship);
      toast.success('New round: reactor points stay as set.', { description: r.note ?? undefined });
      return;
    }
    setBusy(true);
    try {
      const r = await api.newRound({ force, current: selfId && ship ? { [selfId]: ship } : undefined });
      if (r.unfinished) {
        if (api.isGM) toast.warning(`Ships must fly their full distance each round: ${r.unfinished}.`, { action: { label: 'New round anyway', onClick: () => void run(true) }, duration: 10000 });
        else toast.error(`Ships must fly their full distance before the round ends: ${r.unfinished}.`);
        return;
      }
      toast.success(`New round for ${r.count === 1 ? 'your ship' : `your ${r.count} ships`}: shields updated, reactor points kept, and a new maneuvering roll to make.`,
        { description: r.notes.join(' ') || undefined, duration: 8000 });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not start the new round.');
    } finally { setBusy(false); }
  };
  if (api && !api.ships.some(s => s.canEdit)) return null;
  return (
    <Button size="sm" variant="outline" className={`gap-1 ${className}`} disabled={busy} onClick={() => void run(false)}
      title="Shields recharge from the shield generators' reactor points; reactor points stay as set; ships start a new round on the space map">
      <RefreshCw className="h-3 w-3" />New round
    </Button>
  );
}
