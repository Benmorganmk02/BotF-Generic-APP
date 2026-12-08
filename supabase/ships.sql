-- Ship sheets: each ship is saved to your account in its own table (the sheet also keeps a copy on the device).
-- Lives in the "public" schema of the shared project (BotV's tables; the other app's schema is never touched). Run this once in the Supabase SQL editor (it is safe to run again).
create table if not exists public.ships (
  id uuid primary key default gen_random_uuid(),
  ship_name text not null default 'Unnamed',
  owner uuid not null references public.profiles(id) on delete cascade,
  ship_data text not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.ships enable row level security;

drop policy if exists "owner has full access to their ships" on public.ships;
create policy "owner has full access to their ships"
  on public.ships for all
  to authenticated
  using (owner = auth.uid())
  with check (owner = auth.uid());

-- Friends can see each other's ships, so they can copy one into their own account (Friends tab > Sheets).
-- Read-only: only the owner can change or delete a ship.
drop policy if exists "friends can view each other's ships" on public.ships;
create policy "friends can view each other's ships"
  on public.ships for select
  to authenticated
  using (
    exists (
      select 1 from public.friend_requests fr
      where fr.status = 'accepted'
        and ((fr.sender = auth.uid() and fr.receiver = owner)
          or (fr.receiver = auth.uid() and fr.sender = owner))
    )
  );
