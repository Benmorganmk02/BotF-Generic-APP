import { useParams, useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import type { Ship } from '../types/ship';
import { useCampaignShips } from '../hooks/useCampaignShips';
import { useCampaignShipCopy } from '../hooks/useCampaignShipCopy';
import { ShipCampaignContext } from '../context/ShipCampaignContext';
import ShipSheet from '../components/ship/ShipSheet';
import ShipDefensePrompts from '../components/campaign/ShipDefensePrompts';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';

/** A ship's campaign copy, opened as a full ship sheet. Its Combat tab can attack the other ships in the campaign. */
export default function CampaignShipPage() {
  const { campaignId, shipId } = useParams<{ campaignId: string; shipId: string }>();
  const navigate = useNavigate();
  const [hitKey, setHitKey] = useState(0);
  const api = useCampaignShips(campaignId, { onHit: id => { if (id === shipId) setHitKey(k => k + 1); } });
  const row = api.ships.find(s => s.id === shipId);
  const [initial, setInitial] = useState<Ship | null>(null);

  useEffect(() => {
    if (api.loading || initial) return;
    if (!row) { toast.error(api.error || 'Ship not found in this campaign.'); navigate(`/campaign/${campaignId}`); return; }
    if (!row.canEdit) { toast.error('Only its owner and the GM can open this ship.'); navigate(`/campaign/${campaignId}`); return; }
    setInitial(row.ship);
  }, [api.loading, api.error, row, initial, campaignId, navigate]);

  const { externalPatch, save: handleSave } = useCampaignShipCopy(api, shipId, hitKey, { initialHitId: initial?.lastHit?.id ?? undefined, announce: !!initial });

  if (!initial || !campaignId || !shipId) {
    return (
      <div className="min-h-screen bg-background p-4 space-y-4">
        <Skeleton className="h-12 w-full" />
        <div className="grid grid-cols-3 gap-3">{[1, 2, 3].map(i => <Skeleton key={i} className="h-40" />)}</div>
      </div>
    );
  }
  return (
    <ShipCampaignContext.Provider value={{ api, selfId: shipId, campaignId }}>
      <ShipSheet
        initialShip={initial}
        onSave={handleSave}
        onHome={() => navigate(`/campaign/${campaignId}`)}
        campaignMode
        externalPatch={externalPatch}
        banner={<ShipDefensePrompts api={api} onlyShipId={shipId} className="px-4 pt-3" />}
      />
    </ShipCampaignContext.Provider>
  );
}
