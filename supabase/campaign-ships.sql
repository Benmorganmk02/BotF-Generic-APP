-- Blades of the Valorous (BotV) - ships in campaigns, for ship-vs-ship combat.
-- Lives in the "public" schema of the shared Supabase project (BotV's). Run this once in the SQL Editor AFTER ships.sql
-- (it is safe to run again). It never touches the other app's schema.
--
-- Each campaign ship is a copy of one of your ships (like a campaign character), so the GM and players can fight with it.
-- Everyone in the campaign can see the campaign's ships (they need the target's numbers to attack it). Only the ship's owner and
-- the GM can change one. Anyone in the campaign can land a hit on one, through hit_campaign_ship at the bottom, which only ever
-- changes the shields, hull, structure and "last hit" of that ship.

create table if not exists public.campaign_ships (
  id uuid primary key default gen_random_uuid(),
  campaign uuid not null references public.campaigns(id) on delete cascade,
  original_ship uuid references public.ships(id) on delete set null,
  owner uuid not null references public.profiles(id) on delete cascade,
  ship_name text not null default 'Unnamed',
  ship_data text not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.campaign_ships enable row level security;

-- Is the signed-in user part of this campaign (the GM, an invited player, or someone with a character in it)?
create or replace function public.is_campaign_member(p_campaign uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and (
    exists (select 1 from public.campaigns c where c.id = p_campaign and (c.gm = auth.uid() or auth.uid() = any(c.members)))
    or exists (select 1 from public.campaign_characters m where m.campaign = p_campaign and m.player = auth.uid())
  );
$$;
revoke all on function public.is_campaign_member(uuid) from public;
revoke all on function public.is_campaign_member(uuid) from anon;
grant execute on function public.is_campaign_member(uuid) to authenticated;

drop policy if exists "campaign members can view campaign ships" on public.campaign_ships;
create policy "campaign members can view campaign ships"
  on public.campaign_ships for select
  to authenticated
  using (public.is_campaign_member(campaign));

drop policy if exists "owner or gm can change campaign ships" on public.campaign_ships;
create policy "owner or gm can change campaign ships"
  on public.campaign_ships for all
  to authenticated
  using (
    owner = auth.uid()
    or auth.uid() in (select gm from public.campaigns where id = campaign)
  )
  with check (
    (owner = auth.uid() and public.is_campaign_member(campaign))
    or auth.uid() in (select gm from public.campaigns where id = campaign)
  );

-- Saving a campaign ship (owner or GM). If another ship hit it since this copy was loaded, the hit is kept (shields, hull,
-- structure and last hit come from what is stored), so a save from an open sheet never undoes a hit. Returns what was saved.
create or replace function public.save_campaign_ship(p_id uuid, p_name text, p_data text)
returns text
language plpgsql
set search_path = public
as $$
declare
  stored jsonb;
  incoming jsonb := p_data::jsonb;
begin
  if not exists (
    select 1 from public.campaign_ships s join public.campaigns c on c.id = s.campaign
    where s.id = p_id and (s.owner = auth.uid() or c.gm = auth.uid())
  ) then
    raise exception 'Only the owner of this ship or the GM can change it.';
  end if;

  select ship_data::jsonb into stored from public.campaign_ships where id = p_id for update;
  if coalesce(stored #>> '{lastHit,id}', '') <> coalesce(incoming #>> '{lastHit,id}', '') then
    incoming := incoming || jsonb_build_object(
      'shields', coalesce(stored -> 'shields', '{}'::jsonb),
      'hull', coalesce(stored -> 'hull', '{}'::jsonb),
      'structure', coalesce(stored -> 'structure', '{}'::jsonb),
      'lastHit', stored -> 'lastHit'
    );
  end if;

  update public.campaign_ships set ship_name = coalesce(p_name, ship_name), ship_data = incoming::text, updated_at = now() where id = p_id;
  return incoming::text;
end;
$$;
revoke all on function public.save_campaign_ship(uuid, text, text) from public;
revoke all on function public.save_campaign_ship(uuid, text, text) from anon;
grant execute on function public.save_campaign_ship(uuid, text, text) to authenticated;

-- Landing a hit on a campaign ship (anyone in the campaign). Only the shields, hull, structure and last hit are changed. An empty
-- (null) value means "full", the same as on the sheet.
create or replace function public.hit_campaign_ship(p_id uuid, p_shields numeric, p_hull numeric, p_structure numeric, p_hit jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_campaign uuid;
  d jsonb;
begin
  select campaign, ship_data::jsonb into v_campaign, d from public.campaign_ships where id = p_id for update;
  if v_campaign is null then
    raise exception 'Ship not found.';
  end if;
  if not public.is_campaign_member(v_campaign) then
    raise exception 'You are not part of this campaign.';
  end if;

  d := d || jsonb_build_object(
    'shields', case when p_shields is null then '{}'::jsonb else jsonb_build_object('current', greatest(0, round(p_shields))) end,
    'hull', case when p_hull is null then '{}'::jsonb else jsonb_build_object('current', greatest(0, round(p_hull))) end,
    'structure', case when p_structure is null then '{}'::jsonb else jsonb_build_object('current', greatest(0, round(p_structure))) end,
    'lastHit', p_hit
  );
  update public.campaign_ships set ship_data = d::text, updated_at = now() where id = p_id;
end;
$$;
revoke all on function public.hit_campaign_ship(uuid, numeric, numeric, numeric, jsonb) from public;
revoke all on function public.hit_campaign_ship(uuid, numeric, numeric, numeric, jsonb) from anon;
grant execute on function public.hit_campaign_ship(uuid, numeric, numeric, numeric, jsonb) to authenticated;

-- Live updates: everyone's ship cards change the moment a ship is hit or saved.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'campaign_ships'
  ) then
    alter publication supabase_realtime add table public.campaign_ships;
  end if;
end;
$$;
