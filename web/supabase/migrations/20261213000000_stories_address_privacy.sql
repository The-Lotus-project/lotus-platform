-- =====================================================================
-- LOTUS: Stories for approved creators only + Present Address privacy
--
-- Kit file 12. Run AFTER 20261211000000_communities.sql (kit file 10).
-- It does not need kit file 11 (revenue): it touches nothing file 11 adds,
-- so the two can run in either order. Safe to re-run. It adds no table, so
-- the number of "website on" switch rules does not change.
--
-- 1. Stories: only approved Content Creators (and LOTUS admins) can add a
--    story, the same rule as posts (can_publish_content()). Enforced by a
--    restrictive insert policy, so it holds whatever the browser does.
--    Stories already shared stay until they expire (24 hours).
--
-- 2. Present Address: each member chooses who can see it, in
--    Settings > Notifications & privacy:
--      'everyone' = every signed-in LOTUS member
--      'friends'  = only their Soulmates            (the default)
--      'only_me'  = only the member
--    The member always sees their own, and LOTUS administrators still see it
--    (Admin > Members), for moderation. Blocked members never see it.
--    The address moves from profiles.location (readable by every member) to
--    profile_private.present_address (owner-only). Others read it only
--    through get_present_address(), which applies the member's choice.
--    profiles.location stays as an empty column, so nothing that reads it
--    breaks; any address written to it (profile editor, sign-up) is moved to
--    profile_private at once and the column is blanked.
--    Existing members start on 'friends' (Soulmates only) until they choose.
-- =====================================================================

begin;
set local client_min_messages = warning;

-- ---------------------------------------------------------------------
-- 1. Stories: approved creators only
-- ---------------------------------------------------------------------
drop policy if exists "stories: only approved creators publish" on public.stories;
create policy "stories: only approved creators publish"
  on public.stories
  as restrictive
  for insert
  to authenticated
  with check ((select public.can_publish_content()));

-- ---------------------------------------------------------------------
-- 2. Present Address: who can see it
-- ---------------------------------------------------------------------
alter table public.user_settings
  add column if not exists present_address_visibility text not null default 'friends';
alter table public.user_settings drop constraint if exists user_settings_present_address_visibility_check;
alter table public.user_settings add constraint user_settings_present_address_visibility_check
  check (present_address_visibility in ('everyone', 'friends', 'only_me'));

alter table public.profile_private
  add column if not exists present_address text not null default '';

comment on column public.profile_private.present_address is
  'Present Address. Owner-only; others read it through get_present_address(), which applies user_settings.present_address_visibility.';
comment on column public.profiles.location is
  'No longer used for the Present Address (kept empty; see profile_private.present_address).';

-- Any address written to profiles.location is moved to profile_private.
-- Runs after profiles_guard / profiles_ui_guard (alphabetical), so their
-- length check still applies to member edits.
create or replace function public.profiles_move_present_address()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(new.location, '') <> '' then
    insert into public.profile_private (id, present_address)
    values (new.id, left(btrim(new.location), 160))
    on conflict (id) do update set present_address = excluded.present_address;
    new.location := '';
  end if;
  return new;
end $$;
drop trigger if exists zz_profiles_move_present_address on public.profiles;
create trigger zz_profiles_move_present_address before update on public.profiles
  for each row execute function public.profiles_move_present_address();

-- New profiles (sign-up): profile_private.id references profiles, so the move
-- waits until the end of the sign-up transaction, after both rows exist.
create or replace function public.profiles_move_present_address_after_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Re-saving the value fires the BEFORE UPDATE trigger above, which moves it.
  update public.profiles set location = location where id = new.id and coalesce(location, '') <> '';
  return null;
end $$;
drop trigger if exists zz_profiles_move_present_address_insert on public.profiles;
create constraint trigger zz_profiles_move_present_address_insert after insert on public.profiles
  deferrable initially deferred
  for each row execute function public.profiles_move_present_address_after_insert();

-- Move every existing address (the trigger above does the work).
update public.profiles set location = location where coalesce(location, '') <> '';

-- Who may read a member's Present Address. Returns null when hidden.
create or replace function public.get_present_address(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when v.caller is null or p_user is null or not public.lotus_access_ok() then null
    when p_user = v.caller or public.is_lotus_admin(v.caller) then coalesce(pp.present_address, '')
    when public.is_blocked_between(p_user, v.caller) then null
    when coalesce(s.present_address_visibility, 'friends') = 'everyone' then coalesce(pp.present_address, '')
    when coalesce(s.present_address_visibility, 'friends') = 'friends'
         and public.are_friends(p_user, v.caller) then coalesce(pp.present_address, '')
    else null
  end
  from (select auth.uid() as caller) v
  left join public.profile_private pp on pp.id = p_user
  left join public.user_settings s on s.user_id = p_user;
$$;
revoke all on function public.get_present_address(uuid) from public, anon;
grant execute on function public.get_present_address(uuid) to authenticated;

revoke all on function public.profiles_move_present_address() from public, anon, authenticated;
revoke all on function public.profiles_move_present_address_after_insert() from public, anon, authenticated;

-- Admin > Members: same as before, but the address now comes from profile_private.
create or replace function public.admin_list_members(p_search text default '', p_limit int default 50, p_offset int default 0)
returns table (
  id             uuid,
  username       text,
  full_name      text,
  avatar_url     text,
  email          text,
  location       text,
  is_verified    boolean,
  is_admin       boolean,
  creator_status text,
  joined_at      timestamptz,
  post_count     bigint
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_q text := btrim(coalesce(p_search, ''));
begin
  if not public.is_lotus_admin(auth.uid()) then
    raise exception 'Only LOTUS administrators can list members.' using errcode = '42501';
  end if;
  -- Search text is matched literally (no LIKE wildcards from the caller).
  v_q := replace(replace(replace(left(v_q, 80), '\', '\\'), '%', '\%'), '_', '\_');
  return query
    select p.id, p.username, p.full_name, p.avatar_url,
           coalesce(pp.email, '')::text,
           coalesce(nullif(pp.present_address, ''), p.location, '')::text, p.is_verified,
           exists (select 1 from public.admin_users a where a.user_id = p.id),
           (select ca.status::text from public.creator_applications ca where ca.user_id = p.id order by ca.created_at desc limit 1),
           p.created_at,
           (select count(*) from public.posts po where po.author_id = p.id)
    from public.profiles p
    left join public.profile_private pp on pp.id = p.id
    where v_q = ''
       or p.full_name ilike '%' || v_q || '%'
       or p.username ilike '%' || v_q || '%'
       or pp.email ilike '%' || v_q || '%'
    order by p.created_at desc, p.id
    limit least(greatest(coalesce(p_limit, 50), 1), 100)
    offset greatest(coalesce(p_offset, 0), 0);
end $$;
revoke all on function public.admin_list_members(text, int, int) from public, anon;
grant execute on function public.admin_list_members(text, int, int) to authenticated;

commit;
