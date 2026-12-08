import { useEffect, useRef, useState } from 'react';
import type { Ship } from '../types/ship';
import { saveLocalShip } from '../utils/shipStorage';
import { useHoldReload } from '@/utils/appUpdate';
import { toast } from 'sonner';

export type ShipSaveFn = (ship: Ship, opts?: { silent?: boolean }) => Promise<{ cloudId?: string; patch?: Partial<Ship> } | void>;

/** A ship being edited: the ship sheet and the campaign page's ship controls both use this.
 * - Your own ship is kept on this device at every change; Save also sends it to your account.
 * - A campaign copy (`campaignMode`) is not kept on the device as your own ship: it saves to the campaign by itself a moment
 *   after each change, when the page is hidden and when it closes.
 * - `externalPatch`: changes from outside (a hit from another ship), taken in once per key.
 * `patch` in a save's result: changes that came back from the save (a hit that landed meanwhile). */
export function useShipEditor(initialShip: Ship, onSave: ShipSaveFn, opts: { campaignMode?: boolean; externalPatch?: { key: string; patch: Partial<Ship> } | null } = {}) {
  const { campaignMode, externalPatch } = opts;
  const [ship, setShipState] = useState<Ship>(initialShip);
  const [saving, setSaving] = useState(false);
  const setShip = (updater: Ship | ((prev: Ship) => Ship)) => {
    setShipState(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      if (!campaignMode) saveLocalShip(next);
      return next;
    });
  };

  const latest = useRef(ship);
  latest.current = ship;
  const savedSig = useRef(JSON.stringify(initialShip));
  const busy = useRef(false);
  const again = useRef(false);
  const [dirty, setDirty] = useState(false);
  const [failed, setFailed] = useState(false);
  useHoldReload(!!campaignMode && dirty, 'unsaved ship changes');
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;

  const runSave = async (silent: boolean) => {
    if (busy.current) { again.current = true; return; }
    const snapshot = latest.current;
    const sig = JSON.stringify(snapshot);
    if (silent && sig === savedSig.current) return;
    busy.current = true;
    setSaving(true);
    try {
      const result = await onSaveRef.current(snapshot, { silent });
      savedSig.current = sig;
      setFailed(false);
      if (result?.cloudId && !snapshot.cloudId) setShip(prev => ({ ...prev, cloudId: result.cloudId }));
      if (result?.patch) { const patch = result.patch; setShip(prev => ({ ...prev, ...patch })); }
    } catch {
      setFailed(true);
      if (silent) toast.error('Auto-save failed. Keep this page open: it will try again.', { id: 'ship-autosave' });
    } finally {
      busy.current = false;
      setSaving(false);
      setDirty(JSON.stringify(latest.current) !== savedSig.current);
      if (again.current) { again.current = false; void runSaveRef.current(true); }
    }
  };
  const runSaveRef = useRef(runSave);
  runSaveRef.current = runSave;

  // campaign copies: save a moment after each change, and when leaving
  useEffect(() => {
    if (!campaignMode) return;
    const changed = JSON.stringify(ship) !== savedSig.current;
    setDirty(changed);
    if (!changed) return;
    const t = window.setTimeout(() => { void runSaveRef.current(true); }, 1200);
    return () => window.clearTimeout(t);
  }, [ship, campaignMode]);
  useEffect(() => {
    if (!campaignMode) return;
    const onHide = () => { if (document.visibilityState === 'hidden') void runSaveRef.current(true); };
    document.addEventListener('visibilitychange', onHide);
    return () => { document.removeEventListener('visibilitychange', onHide); void runSaveRef.current(true); };
  }, [campaignMode]);

  // a hit from another ship lands on the open ship
  const appliedPatch = useRef<string | null>(null);
  useEffect(() => {
    if (!externalPatch || appliedPatch.current === externalPatch.key) return;
    appliedPatch.current = externalPatch.key;
    const patch = externalPatch.patch;
    setShip(prev => ({ ...prev, ...patch }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalPatch]);

  const status: 'saving' | 'dirty' | 'error' | 'saved' = saving ? 'saving' : failed ? 'error' : dirty ? 'dirty' : 'saved';
  return { ship, setShip, saving, dirty, status, save: () => runSave(false) };
}
