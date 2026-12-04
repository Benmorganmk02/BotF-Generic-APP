-- Friend invites sent to an email that hadn't signed up yet.
-- When that person signs up, the app calls this function to attach those
-- invites to their new account. It has to run in the database with extra
-- rights because the row-level security rules hide rows where receiver is
-- still empty. It only ever touches pending invites addressed to the signed-in
-- user's own email. Safe to run more than once.

create or replace function public.link_my_friend_invites()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  my_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  linked integer;
begin
  if auth.uid() is null or my_email = '' then
    return 0;
  end if;

  update public.friend_requests
     set receiver = auth.uid(), receiver_email = null
   where receiver is null
     and status = 'pending'
     and lower(receiver_email) = my_email
     and sender <> auth.uid();

  get diagnostics linked = row_count;
  return linked;
end;
$$;

revoke all on function public.link_my_friend_invites() from public;
grant execute on function public.link_my_friend_invites() to authenticated;
