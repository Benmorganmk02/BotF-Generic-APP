-- The campaign's Aeontide (era number, 1-6) for worlds that have eras (Aetherastra). Picked by the GM when the campaign
-- is made and changeable on the campaign page. Empty = the world's default era (the Third Aeontide).
-- Run this once in the Supabase SQL editor (it is safe to run again). The existing policies already cover it.
alter table public.campaigns
  add column if not exists aeontide smallint;
