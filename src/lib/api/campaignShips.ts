import { supabase } from '@/lib/supabaseClient';
import type { RealtimeChannel } from '@supabase/supabase-js';
import type { Ship, ShipHit } from '../../types/ship';

/** Ships in a campaign (supabase/campaign-ships.sql): each is a copy of one of your ships, like a campaign character, so ships can
 * fight each other. Everyone in the campaign can see them; the owner and the GM can change them; anyone in the campaign can hit one. */
export const CAMPAIGN_SHIPS_SETUP_HINT = 'Run supabase/campaign-ships.sql in the Supabase SQL editor to add ships to campaigns.';
const isMissing = (m: string) => /campaign_ships|save_campaign_ship|hit_campaign_ship|is_campaign_member|schema cache|does not exist|relation/i.test(m);
const toError = (e: { message: string }) => new Error(isMissing(e.message) ? CAMPAIGN_SHIPS_SETUP_HINT : e.message);

async function requireUser() {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error('Not authenticated');
  return data.user;
}

export interface CampaignShip {
  id: string;
  name: string;
  data: string;
  ownerId: string;
  ownerEmail: string;
  originalShipId?: string;
  /** The owner and the GM can open and change it. */
  canEdit: boolean;
  isMine: boolean;
}

export async function getCampaignShips(input: { campaignId: string }): Promise<{ ships: CampaignShip[]; isGM: boolean; userId: string }> {
  const user = await requireUser();
  const { data: campaign } = await supabase.from('campaigns').select('gm').eq('id', input.campaignId).single();
  const isGM = (campaign as { gm?: string } | null)?.gm === user.id;
  const { data, error } = await supabase.from('campaign_ships').select('*').eq('campaign', input.campaignId).order('created_at');
  if (error) throw toError(error);
  const rows = (data ?? []) as { id: string; ship_name: string; ship_data: string; owner: string; original_ship: string | null }[];
  const ownerIds = [...new Set(rows.map(r => r.owner))];
  const emails = new Map<string, string>();
  if (ownerIds.length) {
    const { data: profiles } = await supabase.from('profiles').select('id, email').in('id', ownerIds);
    (profiles ?? []).forEach((p: { id: string; email: string }) => emails.set(p.id, p.email));
  }
  return {
    isGM, userId: user.id,
    ships: rows.map(r => ({
      id: r.id, name: r.ship_name ?? 'Unnamed', data: r.ship_data ?? '{}', ownerId: r.owner, ownerEmail: emails.get(r.owner) ?? '',
      originalShipId: r.original_ship ?? undefined, canEdit: isGM || r.owner === user.id, isMine: r.owner === user.id,
    })),
  };
}

/** Add one of your ships to the campaign (the GM and players alike). A ship that is only on this device is copied in too. */
export async function addShipToCampaign(input: { campaignId: string; ship: Ship }): Promise<{ campaignShipId: string }> {
  const user = await requireUser();
  const { data: existing, error: readErr } = await supabase.from('campaign_ships').select('id, ship_data, original_ship').eq('campaign', input.campaignId);
  if (readErr) throw toError(readErr);
  const already = (existing ?? []).some((r: { ship_data: string; original_ship: string | null }) => {
    if (input.ship.cloudId && r.original_ship === input.ship.cloudId) return true;
    try { return (JSON.parse(r.ship_data) as Ship).id === input.ship.id; } catch { return false; }
  });
  if (already) throw new Error('This ship is already in the campaign.');
  const { cloudId: _cloud, lastHit: _hit, ...rest } = input.ship;
  void _cloud; void _hit;
  const { data, error } = await supabase.from('campaign_ships').insert({
    campaign: input.campaignId, owner: user.id, original_ship: input.ship.cloudId ?? null,
    ship_name: input.ship.name || 'Unnamed', ship_data: JSON.stringify(rest),
  }).select('id').single();
  if (error) throw toError(error);
  return { campaignShipId: (data as { id: string }).id };
}

export async function removeCampaignShip(input: { campaignShipId: string }): Promise<void> {
  const { error } = await supabase.from('campaign_ships').delete().eq('id', input.campaignShipId);
  if (error) throw toError(error);
}

/** Save a campaign ship (owner or GM). A hit that landed since it was loaded is kept; the saved data comes back. */
export async function saveCampaignShip(input: { campaignShipId: string; name: string; data: string }): Promise<string> {
  const { data, error } = await supabase.rpc('save_campaign_ship', { p_id: input.campaignShipId, p_name: input.name, p_data: input.data });
  if (error) throw toError(error);
  return (data as string) ?? input.data;
}

/** The campaign copy and your own ship are the same ship: a save also updates your ship (only when it is yours). */
export async function syncCampaignShipToOriginal(input: { originalShipId: string; name: string; data: string }): Promise<boolean> {
  const { data, error } = await supabase.from('ships').update({ ship_name: input.name, ship_data: input.data, updated_at: new Date().toISOString() }).eq('id', input.originalShipId).select('id');
  if (error) return false;
  return (data ?? []).length > 0;
}

/** Land a hit (anyone in the campaign). Values are the target's new shields, hull and structure; null means full. */
export async function hitCampaignShip(input: { campaignShipId: string; shields: number | null; hull: number | null; structure: number | null; hit: ShipHit }): Promise<void> {
  const { error } = await supabase.rpc('hit_campaign_ship', { p_id: input.campaignShipId, p_shields: input.shields, p_hull: input.hull, p_structure: input.structure, p_hit: input.hit });
  if (error) throw toError(error);
}

/** Calls onChange when any ship in the campaign is added, saved, hit or removed. */
export function subscribeToCampaignShips(campaignId: string, onChange: () => void): () => void {
  const channel: RealtimeChannel = supabase
    .channel(`campaign-ships-db:${campaignId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'campaign_ships', filter: `campaign=eq.${campaignId}` }, () => onChange())
    .subscribe();
  return () => { supabase.removeChannel(channel); };
}

/** Ship combat messages between devices (nothing is saved): an attacker asks the target's side to roll Sublight Maneuvering, the
 * target's side answers with its successes, and a hit tells everyone to look again. */
export interface DefenseRequest { attackId: string; attackerShipId: string; attackerName: string; targetShipId: string; targetName: string; senderId: string }
export interface DefenseAnswer { attackId: string; successes: number; by: string }
/** A hit that landed, sent with the "look again" message so every screen can add it to its ship combat history. */
export interface HitNotice { attackId?: string; attackerShipId?: string; targetName: string; hit: ShipHit }
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.round(v)) : d);
function parseHitNotice(v: unknown): HitNotice | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const r = v as Record<string, unknown>;
  const h = r.hit as Record<string, unknown> | undefined;
  if (!h || typeof h.id !== 'string') return undefined;
  return {
    attackId: typeof r.attackId === 'string' ? r.attackId.slice(0, 40) : undefined,
    attackerShipId: typeof r.attackerShipId === 'string' ? r.attackerShipId.slice(0, 80) : undefined,
    targetName: String(r.targetName ?? '').slice(0, 60),
    hit: { id: h.id.slice(0, 40), at: String(h.at ?? ''), attacker: String(h.attacker ?? '').slice(0, 60), damage: num(h.damage), toShields: num(h.toShields), toHull: num(h.toHull), toStructure: num(h.toStructure) },
  };
}
export interface ShipCombatChannel {
  requestDefense: (r: DefenseRequest) => void;
  answer: (a: DefenseAnswer) => void;
  cancel: (attackId: string) => void;
  hit: (targetShipId: string, notice?: HitNotice) => void;
  close: () => void;
}
export function openShipCombatChannel(campaignId: string, on: {
  request: (r: DefenseRequest) => void; answer: (a: DefenseAnswer) => void; cancel: (attackId: string) => void; hit: (targetShipId: string, notice?: HitNotice) => void;
}): ShipCombatChannel {
  const channel: RealtimeChannel = supabase
    .channel(`campaign-ships:${campaignId}`)
    .on('broadcast', { event: 'defend' }, (m: { payload?: Partial<DefenseRequest> }) => {
      const p = m?.payload;
      if (!p || typeof p.attackId !== 'string' || typeof p.targetShipId !== 'string') return;
      on.request({ attackId: p.attackId, attackerShipId: String(p.attackerShipId ?? ''), attackerName: String(p.attackerName ?? 'A ship').slice(0, 60), targetShipId: p.targetShipId, targetName: String(p.targetName ?? '').slice(0, 60), senderId: String(p.senderId ?? '') });
    })
    .on('broadcast', { event: 'answer' }, (m: { payload?: Partial<DefenseAnswer> }) => {
      const p = m?.payload;
      if (!p || typeof p.attackId !== 'string' || typeof p.successes !== 'number') return;
      on.answer({ attackId: p.attackId, successes: Math.max(0, Math.round(p.successes)), by: String(p.by ?? '').slice(0, 60) });
    })
    .on('broadcast', { event: 'cancel' }, (m: { payload?: { attackId?: unknown } }) => { if (typeof m?.payload?.attackId === 'string') on.cancel(m.payload.attackId); })
    .on('broadcast', { event: 'hit' }, (m: { payload?: { targetShipId?: unknown; notice?: unknown } }) => { if (typeof m?.payload?.targetShipId === 'string') on.hit(m.payload.targetShipId, parseHitNotice(m.payload.notice)); })
    .subscribe();
  const send = (event: string, payload: unknown) => { void channel.send({ type: 'broadcast', event, payload }); };
  return {
    requestDefense: r => send('defend', r),
    answer: a => send('answer', a),
    cancel: attackId => send('cancel', { attackId }),
    hit: (targetShipId, notice) => send('hit', { targetShipId, notice }),
    close: () => { supabase.removeChannel(channel); },
  };
}
