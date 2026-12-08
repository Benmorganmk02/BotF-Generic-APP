import { useEffect, useMemo, useRef } from 'react';
import type { Ship } from '../types/ship';
import { normalizeShip, describeShipHit } from '../utils/shipData';
import { getLocalShip, saveLocalShip } from '../utils/shipStorage';
import { saveCampaignShip, syncCampaignShipToOriginal } from '../lib/api/campaignShips';
import type { CampaignShipsApi } from './useCampaignShips';
import { toast } from 'sonner';

/** One ship's campaign copy, edited on this screen (the full ship sheet, or the ship controls on the campaign page):
 * - `save`: saves the copy (keeping the newest space map position, and a hit that landed meanwhile), and updates the owner's own ship too;
 * - `externalPatch`: a hit from another ship, for the open editor to take in;
 * - a toast when this ship is hit (`announce`). */
export function useCampaignShipCopy(api: CampaignShipsApi, shipId: string | undefined, hitKey: number, opts: { initialHitId?: string; announce?: boolean } = {}) {
  const row = api.ships.find(s => s.id === shipId);
  const rowRef = useRef(row);
  rowRef.current = row;

  // When this ship is hit, the open editor takes in the new shields, hull and structure (nothing else changes)
  const lastHitId = row?.ship.lastHit?.id;
  const externalPatch = useMemo(() => {
    if (!row || !lastHitId) return null;
    const { shields, hull, structure, lastHit } = row.ship;
    return { key: lastHitId, patch: { shields, hull, structure, lastHit } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastHitId, hitKey]);

  const announced = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!opts.announce || !row) return;
    if (announced.current === undefined) { announced.current = opts.initialHitId ?? row.ship.lastHit?.id ?? ''; }
    if (row.ship.lastHit && row.ship.lastHit.id !== announced.current) {
      announced.current = row.ship.lastHit.id;
      toast.warning(`${row.name} was hit: ${describeShipHit(row.ship.lastHit)}`, { duration: 8000 });
    }
  }, [row, opts.announce, opts.initialHitId]);

  const save = async (s: Ship, o?: { silent?: boolean }): Promise<{ patch?: Partial<Ship> } | void> => {
    if (!shipId) return;
    // the space map position belongs to the map, not to this editor: always save the newest one
    const pos = rowRef.current?.ship.map;
    const data = JSON.stringify({ ...s, map: pos });
    const savedText = await saveCampaignShip({ campaignShipId: shipId, name: s.name, data });
    let patch: Partial<Ship> | undefined;
    try {
      const saved = normalizeShip(JSON.parse(savedText) as Ship);
      if ((saved.lastHit?.id ?? '') !== (s.lastHit?.id ?? '')) patch = { shields: saved.shields, hull: saved.hull, structure: saved.structure, lastHit: saved.lastHit };
    } catch { /* keep what we have */ }
    // the campaign copy and your own ship are the same ship: your own one is updated too
    const r = rowRef.current;
    let mainToo = false;
    if (r?.isMine && r.originalShipId) {
      const savedShip = patch ? { ...s, ...patch } : s;
      mainToo = await syncCampaignShipToOriginal({ originalShipId: r.originalShipId, name: s.name, data: JSON.stringify({ ...savedShip, cloudId: undefined }) });
      if (mainToo && getLocalShip(s.id)) saveLocalShip({ ...savedShip, cloudId: r.originalShipId });
    }
    if (!o?.silent) toast.success(mainToo ? 'Campaign ship saved! Your own ship was updated too.' : 'Campaign ship saved!');
    return patch ? { patch } : undefined;
  };

  return { row, externalPatch, save };
}
