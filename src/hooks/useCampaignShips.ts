import { useCallback, useEffect, useRef, useState } from 'react';
import type { Ship, ShipHit, ShipMapPos } from '../types/ship';
import { normalizeShip, applyShipDamage, isShipDestroyed } from '../utils/shipData';
import type { ShipDamageResult } from '../utils/shipData';
import {
  getCampaignShips, subscribeToCampaignShips, openShipCombatChannel, hitCampaignShip, saveCampaignShip,
} from '../lib/api/campaignShips';
import type { CampaignShip, DefenseRequest, DefenseAnswer, ShipCombatChannel, HitNotice } from '../lib/api/campaignShips';

/** One attack in the ship combat history: asked for the target's maneuvering roll, answered, and the hit (if one landed).
 * Kept on this device (per campaign, for a day), like the character combat history. */
export interface ShipLogEntry {
  id: string; at: number;
  attackerShipId?: string; attackerName: string; targetShipId: string; targetName: string;
  /** The target's maneuvering roll was asked for (and not answered yet, unless `answer` is there). */
  asked?: boolean;
  answer?: { successes: number; by: string };
  hit?: ShipHit;
}
const LOG_KEEP = 12, LOG_MS = 24 * 60 * 60 * 1000;

export interface LoadedCampaignShip extends CampaignShip { ship: Ship }

const parse = (c: CampaignShip): LoadedCampaignShip | null => {
  try { return { ...c, ship: normalizeShip(JSON.parse(c.data) as Ship) }; } catch { return null; }
};
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/** The campaign's ships, kept up to date live, and the messages of ship-vs-ship combat: asking a target to roll its
 * maneuvering, answering such a request, and landing hits (with the shared applyShipDamage rule). */
export function useCampaignShips(campaignId: string | undefined, opts?: { onHit?: (targetShipId: string) => void }) {
  const [ships, setShips] = useState<LoadedCampaignShip[]>([]);
  const [isGM, setIsGM] = useState(false);
  const [userId, setUserId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [requests, setRequests] = useState<DefenseRequest[]>([]);
  const [answers, setAnswers] = useState<Record<string, DefenseAnswer>>({});
  // the ship combat history, kept on this device
  const logKey = campaignId ? `botv_ship_log:${campaignId}` : '';
  const [log, setLog] = useState<ShipLogEntry[]>(() => {
    try {
      const raw = logKey ? localStorage.getItem(logKey) : null;
      const saved = raw ? JSON.parse(raw) as { t?: number; log?: ShipLogEntry[] } : null;
      return saved?.t && Date.now() - saved.t < LOG_MS && Array.isArray(saved.log) ? saved.log.slice(-LOG_KEEP) : [];
    } catch { return []; }
  });
  const upsertLog = useCallback((id: string, f: (prev: ShipLogEntry | undefined) => ShipLogEntry | null) => {
    setLog(prev => {
      const cur = prev.find(e => e.id === id);
      const next = f(cur);
      if (!next) return prev;
      const list = [...prev.filter(e => e.id !== id), next].sort((a, b) => a.at - b.at).slice(-LOG_KEEP);
      try { if (logKey) localStorage.setItem(logKey, JSON.stringify({ t: Date.now(), log: list })); } catch { /* not kept */ }
      return list;
    });
  }, [logKey]);
  const clearLog = useCallback(() => { setLog([]); try { if (logKey) localStorage.removeItem(logKey); } catch { /* nothing */ } }, [logKey]);
  const logRequest = useCallback((r: DefenseRequest) => upsertLog(r.attackId, e => ({ ...(e ?? { at: Date.now() }), id: r.attackId, attackerShipId: r.attackerShipId, attackerName: r.attackerName, targetShipId: r.targetShipId, targetName: r.targetName, asked: true })), [upsertLog]);
  const logAnswer = useCallback((a: DefenseAnswer) => upsertLog(a.attackId, e => (e ? { ...e, answer: { successes: a.successes, by: a.by } } : null)), [upsertLog]);
  const logHit = useCallback((targetShipId: string, n: HitNotice) => {
    const id = n.attackId || n.hit.id;
    upsertLog(id, e => ({ ...(e ?? { at: Date.now(), attackerName: n.hit.attacker, targetName: n.targetName, targetShipId }), id, attackerShipId: e?.attackerShipId ?? n.attackerShipId, targetShipId, hit: n.hit }));
  }, [upsertLog]);
  const channel = useRef<ShipCombatChannel | null>(null);
  const onHit = useRef(opts?.onHit);
  onHit.current = opts?.onHit;
  const seq = useRef(0);
  const pendingMoves = useRef(0);
  const shipsRef = useRef(ships);
  shipsRef.current = ships;

  const refresh = useCallback(async (): Promise<LoadedCampaignShip[]> => {
    if (!campaignId) return [];
    if (pendingMoves.current > 0) return shipsRef.current;
    const mine = ++seq.current;
    try {
      const r = await getCampaignShips({ campaignId });
      const list = r.ships.map(parse).filter(Boolean) as LoadedCampaignShip[];
      if (mine === seq.current) { setShips(list); setIsGM(r.isGM); setUserId(r.userId); setError(''); }
      return list;
    } catch (e) {
      if (mine === seq.current) setError(e instanceof Error ? e.message : 'Could not load the ships.');
      return [];
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [campaignId]);

  useEffect(() => {
    if (!campaignId) return;
    void refresh();
    const unsubscribe = subscribeToCampaignShips(campaignId, () => { void refresh(); });
    const ch = openShipCombatChannel(campaignId, {
      request: r => { setRequests(prev => [...prev.filter(x => x.attackId !== r.attackId), r]); logRequest(r); },
      answer: a => { setAnswers(prev => ({ ...prev, [a.attackId]: a })); setRequests(prev => prev.filter(x => x.attackId !== a.attackId)); logAnswer(a); },
      cancel: id => setRequests(prev => prev.filter(x => x.attackId !== id)),
      hit: (targetId, notice) => { void refresh(); onHit.current?.(targetId); if (notice) logHit(targetId, notice); },
    });
    channel.current = ch;
    // a safety net if the live connection drops
    const timer = window.setInterval(() => { void refresh(); }, 30000);
    return () => { unsubscribe(); ch.close(); channel.current = null; window.clearInterval(timer); };
  }, [campaignId, refresh, logRequest, logAnswer, logHit]);

  /** Ask whoever runs the target to roll its Sublight Maneuvering; their answer arrives in `answers` under the returned id. */
  const requestDefense = useCallback((attacker: { id: string; name: string }, target: { id: string; name: string }): string => {
    const attackId = newId();
    const req: DefenseRequest = { attackId, attackerShipId: attacker.id, attackerName: attacker.name, targetShipId: target.id, targetName: target.name, senderId: userId };
    channel.current?.requestDefense(req);
    // shown here too: in the history, and as a prompt when this screen runs the target as well (the GM running both ships)
    setRequests(prev => [...prev.filter(x => x.attackId !== attackId), req]);
    logRequest(req);
    return attackId;
  }, [userId, logRequest]);

  const answerDefense = useCallback((req: DefenseRequest, successes: number, by: string) => {
    channel.current?.answer({ attackId: req.attackId, successes, by });
    // answering on this device too (the GM running both ships)
    setAnswers(prev => ({ ...prev, [req.attackId]: { attackId: req.attackId, successes, by } }));
    setRequests(prev => prev.filter(x => x.attackId !== req.attackId));
    logAnswer({ attackId: req.attackId, successes, by });
  }, [logAnswer]);

  const dismissRequest = useCallback((attackId: string) => setRequests(prev => prev.filter(x => x.attackId !== attackId)), []);

  /** Fire at a ship: read its newest numbers, apply the damage (shields first, then hull and structure together) and save it. */
  const fire = useCallback(async (attackerName: string, targetShipId: string, damage: number, info?: { attackId?: string; attackerShipId?: string }): Promise<ShipDamageResult> => {
    const list = await refresh();
    const target = list.find(s => s.id === targetShipId);
    if (!target) throw new Error('That ship is no longer in the campaign.');
    if (isShipDestroyed(target.ship)) throw new Error(`${target.name} is already destroyed.`);
    const attacker = info?.attackerShipId ? list.find(s => s.id === info.attackerShipId) : undefined;
    if (attacker && isShipDestroyed(attacker.ship)) throw new Error(`${attacker.name} is destroyed and can't fire.`);
    const r = applyShipDamage(target.ship, damage);
    const hit: ShipHit = {
      id: newId(), at: new Date().toISOString(), attacker: attackerName.slice(0, 60),
      damage: Math.round(r.damage), toShields: Math.round(r.toShields), toHull: Math.round(r.toHull), toStructure: Math.round(r.toStructure),
    };
    await hitCampaignShip({
      campaignShipId: targetShipId,
      shields: r.ship.shields.current ?? null, hull: r.ship.hull.current ?? null, structure: r.ship.structure.current ?? null, hit,
    });
    const notice: HitNotice = { attackId: info?.attackId, attackerShipId: info?.attackerShipId, targetName: target.name, hit };
    channel.current?.hit(targetShipId, notice);
    logHit(targetShipId, notice);
    onHit.current?.(targetShipId);
    await refresh();
    return r;
  }, [refresh, logHit]);

  /** Move, turn, place or take a ship off the space map (owner or GM): the change is laid over its newest position. Shown at once, then saved. */
  const moveShip = useCallback(async (shipId: string, patch: Partial<ShipMapPos> | null) => {
    const row = shipsRef.current.find(s => s.id === shipId);
    if (!row || !row.canEdit) return;
    const next: Ship = { ...row.ship };
    const map = patch ? { x: 0, y: 0, facing: 0, ...row.ship.map, ...patch } : null;
    if (map) next.map = { ...map, x: Math.round(map.x), y: Math.round(map.y), facing: ((Math.round(map.facing) % 360) + 360) % 360, ...(map.moved !== undefined ? { moved: Math.round(map.moved) } : {}) }; else delete next.map;
    shipsRef.current = shipsRef.current.map(s => (s.id === shipId ? { ...s, ship: next } : s));
    setShips(shipsRef.current);
    // quick taps (turning 15° at a time) each save; the list is read back only after the last one, so it never jumps back
    pendingMoves.current++;
    seq.current++; // a read already on its way would bring back the old position
    try { await saveCampaignShip({ campaignShipId: shipId, name: row.name, data: JSON.stringify(next) }); }
    finally { if (--pendingMoves.current === 0) void refresh(); }
  }, [refresh]);

  return { ships, isGM, userId, loading, error, refresh, requests, answers, requestDefense, answerDefense, dismissRequest, fire, moveShip, log, clearLog };
}
export type CampaignShipsApi = ReturnType<typeof useCampaignShips>;
