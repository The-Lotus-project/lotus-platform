-- =====================================================================
-- LOTUS: Privacy, automatic creator approval, communities without admin
-- approval, Super Community consent, audio for reels and stories, and
-- Marketplace shops (13 Dec 2026 update from SPS)
--
-- Kit file 13. Run AFTER 20261213000000_stories_address_privacy.sql (kit
-- file 12). Safe to re-run. It deletes no member, post, community, listing
-- or file. Changes to existing rows:
--   * pending creator applications become approved;
--   * every member's Marital Status moves to the owner-only profile_private
--     table (it is shown to others only when they may see the About tab);
--   * members who already have Marketplace listings are recorded as
--     approved shop owners, so their listings keep working.
--
-- 1. Profile privacy
--    Dashboard, Courses, Badges and Activity are private to the member.
--    About and Soulmate are seen by others only when the member allows it
--    (Settings > Profile settings): 'everyone' | 'friends' (Soulmates) |
--    'only_me' (the default). LOTUS admins still see them for moderation.
--    Enforced in the database: skills, certificates, Soulmate lists,
--    courses, badges, Marital Status and the Present Address.
-- 2. Content Creator applications are approved automatically.
-- 3. Communities: any member who has completed the Content Creator form
--    creates one directly (no admin approval). The creator is its admin.
-- 4. Super Communities: a community's admin can make it a Super Community
--    and add communities to it. Adding a community you are not the admin of
--    sends a request; it joins only when that community's admin accepts.
-- 5. Audio library: approved creators and LOTUS admins add tracks. Reels
--    and stories can carry audio from the member's device or the library.
-- 6. Marketplace: everyone can browse and buy. Selling needs an approved
--    shop: members ask in Settings > Marketplace & Ad booking, a LOTUS admin
--    approves it in Admin > Revenue. Shop owners add categories and remove
--    the ones they added. Ad booking requests arrive in the same place.
--
-- New tables (each gets the "website on" switch rule, so switch_rules goes
-- up by 4): super_community_invites, audio_tracks, market_sellers,
-- booking_requests.
-- =====================================================================

begin;
set local client_min_messages = warning;

-- ---------------------------------------------------------------------
-- 1. Profile privacy
-- ---------------------------------------------------------------------
alter table public.user_settings add column if not exists about_visibility text not null default 'only_me';
alter table public.user_settings add column if not exists soulmates_visibility text not null default 'only_me';
alter table public.user_settings drop constraint if exists user_settings_about_visibility_check;
alter table public.user_settings add constraint user_settings_about_visibility_check
  check (about_visibility in ('everyone', 'friends', 'only_me'));
alter table public.user_settings drop constraint if exists user_settings_soulmates_visibility_check;
alter table public.user_settings add constraint user_settings_soulmates_visibility_check
  check (soulmates_visibility in ('everyone', 'friends', 'only_me'));

-- May the viewer see this part of the owner's profile?
-- p_section: 'about' | 'soulmates' | 'private' (dashboard, courses, badges, activity).
create or replace function public.can_view_profile_section(p_owner uuid, p_section text, p_viewer uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when p_viewer is null or p_owner is null then false
    when p_owner = p_viewer or public.is_lotus_admin(p_viewer) then true
    when p_section not in ('about', 'soulmates') then false
    when public.is_blocked_between(p_owner, p_viewer) then false
    else coalesce((
      select case
        when v = 'everyone' then true
        when v = 'friends' then public.are_friends(p_owner, p_viewer)
        else false end
      from (select case when p_section = 'about' then s.about_visibility else s.soulmates_visibility end as v
            from public.user_settings s where s.user_id = p_owner) x), false)
  end;
$$;
revoke all on function public.can_view_profile_section(uuid, text, uuid) from public, anon;
grant execute on function public.can_view_profile_section(uuid, text, uuid) to authenticated;

-- Skills and certificates belong to About.
drop policy if exists "skills: about privacy" on public.skills;
create policy "skills: about privacy" on public.skills as restrictive for select to authenticated
  using (user_id = (select auth.uid()) or public.can_view_profile_section(user_id, 'about'));
drop policy if exists "certificates: about privacy" on public.certificates;
create policy "certificates: about privacy" on public.certificates as restrictive for select to authenticated
  using (user_id = (select auth.uid()) or public.can_view_profile_section(user_id, 'about'));

-- Courses and badges are private (the member and LOTUS admins).
drop policy if exists "user_courses: private to owner" on public.user_courses;
create policy "user_courses: private to owner" on public.user_courses as restrictive for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_lotus_admin()));
drop policy if exists "user_badges: private to owner" on public.user_badges;
create policy "user_badges: private to owner" on public.user_badges as restrictive for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_lotus_admin()));

-- Soulmate lists: the two members, LOTUS admins, or someone either member lets see their Soulmates.
drop policy if exists "friendships: soulmate list privacy" on public.friendships;
create policy "friendships: soulmate list privacy" on public.friendships as restrictive for select to authenticated
  using ((select auth.uid()) in (requester_id, addressee_id)
         or public.can_view_profile_section(requester_id, 'soulmates')
         or public.can_view_profile_section(addressee_id, 'soulmates'));

-- Marital Status moves to profile_private (owner-only), like the Present Address in file 12.
alter table public.profile_private add column if not exists marital_status text not null default '';
comment on column public.profile_private.marital_status is
  'Marital Status. Owner-only; others read it through get_profile_about(), which applies user_settings.about_visibility.';

-- Replaces the file 12 version: now also moves marital_status. Runs after profiles_guard (which validates it).
create or replace function public.profiles_move_present_address()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(new.location, '') <> '' then
    insert into public.profile_private (id, present_address)
    values (new.id, left(btrim(new.location), 160))
    on conflict (id) do update set present_address = excluded.present_address;
    new.location := '';
  end if;
  -- A new value, or '' to clear it (old is always null once moved).
  if coalesce(new.marital_status, '') <> ''
     or (new.marital_status is not null and new.marital_status is distinct from old.marital_status) then
    insert into public.profile_private (id, marital_status)
    values (new.id, coalesce(new.marital_status, ''))
    on conflict (id) do update set marital_status = excluded.marital_status;
    new.marital_status := null;
  end if;
  return new;
end $$;

create or replace function public.profiles_move_present_address_after_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set location = location
  where id = new.id and (coalesce(location, '') <> '' or coalesce(marital_status, '') <> '');
  return null;
end $$;

-- Move every existing Marital Status (the trigger does the work).
update public.profiles set marital_status = marital_status where coalesce(marital_status, '') <> '';

-- The Present Address is part of About: hidden when About is hidden.
create or replace function public.get_present_address(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when v.caller is null or p_user is null or not public.lotus_access_ok() then null
    when p_user = v.caller or public.is_lotus_admin(v.caller) then coalesce(pp.present_address, '')
    when public.is_blocked_between(p_user, v.caller) then null
    when not public.can_view_profile_section(p_user, 'about', v.caller) then null
    when coalesce(s.present_address_visibility, 'friends') = 'everyone' then coalesce(pp.present_address, '')
    when coalesce(s.present_address_visibility, 'friends') = 'friends'
         and public.are_friends(p_user, v.caller) then coalesce(pp.present_address, '')
    else null
  end
  from (select auth.uid() as caller) v
  left join public.profile_private pp on pp.id = p_user
  left join public.user_settings s on s.user_id = p_user;
$$;

-- What the viewer may see of a profile, plus the private About fields they may read.
create or replace function public.get_profile_about(p_user uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when v.caller is null or p_user is null or not public.lotus_access_ok() then null else
    jsonb_build_object(
      'about', public.can_view_profile_section(p_user, 'about', v.caller),
      'soulmates', public.can_view_profile_section(p_user, 'soulmates', v.caller),
      'maritalStatus', case when public.can_view_profile_section(p_user, 'about', v.caller)
                            then coalesce((select pp.marital_status from public.profile_private pp where pp.id = p_user), '') end)
  end
  from (select auth.uid() as caller) v;
$$;
revoke all on function public.get_profile_about(uuid) from public, anon;
grant execute on function public.get_profile_about(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 2. Content Creator applications are approved automatically
-- ---------------------------------------------------------------------
create or replace function public.creator_applications_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email      text;
  v_confirmed  timestamptz;
begin
  select u.email, u.email_confirmed_at into v_email, v_confirmed
  from auth.users u where u.id = new.user_id;

  if v_confirmed is null then
    raise exception 'Please verify your email address before applying.'
      using errcode = 'P0001';
  end if;

  select coalesce(p.full_name, ''), coalesce(p.username, '')
    into new.full_name, new.username
  from public.profiles p where p.id = new.user_id;

  new.email            := coalesce(v_email, '');
  new.status           := 'approved';        -- approved automatically (no admin step)
  new.rejection_reason := null;
  new.reviewed_by      := null;
  new.reviewed_at      := now();
  new.created_at       := now();
  new.updated_at       := now();
  new.country          := btrim(new.country);
  new.state_city       := btrim(new.state_city);
  new.motivation       := btrim(coalesce(new.motivation, ''));
  return new;
end;
$$;

drop policy if exists "creator_applications: insert own pending" on public.creator_applications;
drop policy if exists "creator_applications: insert own" on public.creator_applications;
create policy "creator_applications: insert own"
  on public.creator_applications for insert
  to authenticated
  with check (user_id = (select auth.uid()) and reviewed_by is null);

-- Applications still waiting are approved now.
update public.creator_applications
   set status = 'approved', reviewed_at = now(), updated_at = now()
 where status in ('pending', 'under_review');

-- ---------------------------------------------------------------------
-- 3. Communities: creators create them directly
-- ---------------------------------------------------------------------
drop policy if exists "communities: creators create" on public.communities;
create policy "communities: creators create" on public.communities for insert to authenticated
  with check ((select public.can_publish_content()));

create or replace function public.communities_rate_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is not null and not public.is_lotus_admin(v_uid) then
    perform public.lotus_rate_limit(
      (select count(*) from public.communities c where c.created_by = v_uid and c.created_at > now() - interval '1 day'),
      5, 'new communities per day');
  end if;
  return new;
end $$;
-- The creator becomes the community's admin. (Replaces the file 5 version: the members
-- guard turned a member-made community's creator into a plain member.)
create or replace function public.communities_after_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.created_by is not null and exists (select 1 from public.profiles p where p.id = new.created_by) then
    insert into public.community_members (community_id, user_id, role) values (new.id, new.created_by, 'admin')
    on conflict do nothing;
    update public.community_members set role = 'admin'
     where community_id = new.id and user_id = new.created_by and role <> 'admin';
  end if;
  return new;
end $$;

drop trigger if exists communities_rate_limit on public.communities;
create trigger communities_rate_limit before insert on public.communities
  for each row execute function public.communities_rate_limit();
revoke all on function public.communities_rate_limit() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. Super Communities: community admins, with each owner's consent
-- ---------------------------------------------------------------------
create or replace function public.communities_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_admin boolean := public.is_lotus_admin(v_uid);
  v_flow  text := coalesce(current_setting('lotus.community_flow', true), '');
  v_owner text := coalesce(current_setting('lotus.community_owner', true), '');
  v_parent_parent text;
  v_parent_super  boolean;
  v_children      boolean;
begin
  new.name := btrim(new.name);
  new.rules := coalesce(new.rules, '');
  new.category := btrim(coalesce(new.category, ''));
  new.cover_url := coalesce(new.cover_url, '');
  if char_length(new.name) not between 3 and 80 then
    raise exception 'Community names are 3 to 80 characters.' using errcode = '23514';
  end if;
  if char_length(coalesce(new.description, '')) > 2000 then
    raise exception 'The description can be at most 2,000 characters.' using errcode = '23514';
  end if;
  if char_length(new.rules) > 3000 then
    raise exception 'Community rules can be at most 3,000 characters.' using errcode = '23514';
  end if;
  if char_length(new.category) > 40 then
    raise exception 'The category can be at most 40 characters.' using errcode = '23514';
  end if;
  if not public.lotus_safe_url(new.image_url) or not public.lotus_safe_url(new.cover_url) then
    raise exception 'The image must be an https link or uploaded through LOTUS.' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' then
    if v_uid is not null and not v_admin then
      new.created_by := old.created_by;
      -- A community's own admin (its creator) may turn Super Community on or off.
      if public.community_role(old.id, v_uid) is distinct from 'admin' then new.is_super := old.is_super; end if;
      if v_flow <> 'parent' then
        new.parent_id := old.parent_id;          -- grouping goes through set_community_parent()
      end if;
    end if;
    new.created_at := old.created_at;
  else
    if v_uid is not null then
      new.created_by := v_uid;
      -- A LOTUS admin approving a community request makes the requester its creator.
      if v_admin and v_owner <> '' then new.created_by := v_owner::uuid; end if;
    end if;
    if v_uid is not null and not v_admin then new.is_super := false; new.parent_id := null; end if;
  end if;
  if new.parent_id is not null then
    if new.parent_id = new.id then raise exception 'A community cannot be its own parent.' using errcode = '23514'; end if;
    if new.is_super then
      raise exception 'A Super Community cannot be placed inside another community.' using errcode = '23514';
    end if;
    execute 'select parent_id::text, is_super from public.communities where id = $1'
      into v_parent_parent, v_parent_super using new.parent_id;
    if v_parent_parent is not null then
      raise exception 'Sub-communities can only sit under a main community (two levels).' using errcode = '23514';
    end if;
    if tg_op = 'INSERT' or new.parent_id is distinct from old.parent_id then
      if not coalesce(v_parent_super, false) then
        if v_uid is null or v_admin then
          -- A LOTUS admin grouping under a main community makes it a Super Community (as before).
          execute 'update public.communities set is_super = true where id = $1' using new.parent_id;
        else
          raise exception 'Communities can only be grouped under a Super Community.' using errcode = '23514';
        end if;
      end if;
      if tg_op = 'UPDATE' then
        execute 'select exists (select 1 from public.communities where parent_id = $1)' into v_children using new.id;
        if v_children then
          raise exception 'This community has communities under it, so it cannot be placed inside another.' using errcode = '23514';
        end if;
      end if;
    end if;
  end if;
  if tg_op = 'UPDATE' and old.is_super and not new.is_super then
    execute 'select exists (select 1 from public.communities where parent_id = $1)' into v_children using new.id;
    if v_children then
      raise exception 'Detach its communities before turning off Super Community.' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;

-- Requests to add a community to a Super Community (communities.id kept as text,
-- so this works whatever type the id column has).
create table if not exists public.super_community_invites (
  id           uuid primary key default gen_random_uuid(),
  super_id     text not null,
  community_id text not null,
  requested_by uuid not null references public.profiles (id) on delete cascade,
  status       text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  decided_by   uuid references auth.users (id) on delete set null,
  decided_at   timestamptz,
  created_at   timestamptz not null default now()
);
create unique index if not exists super_community_invites_one_pending
  on public.super_community_invites (super_id, community_id) where status = 'pending';
create index if not exists super_community_invites_community on public.super_community_invites (community_id, status);

alter table public.super_community_invites enable row level security;
-- Admins of either community (and LOTUS admins) read; changes go only through the functions below.
create or replace function public.is_community_admin_text(p_community text, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select p_user is not null and (public.is_lotus_admin(p_user) or exists (
    select 1 from public.community_members m join public.communities c on c.id = m.community_id
    where c.id::text = p_community and m.user_id = p_user and m.role = 'admin'));
$$;
revoke all on function public.is_community_admin_text(text, uuid) from public, anon;
grant execute on function public.is_community_admin_text(text, uuid) to authenticated;

drop policy if exists "super_community_invites: admins of either read" on public.super_community_invites;
create policy "super_community_invites: admins of either read" on public.super_community_invites for select to authenticated
  using (public.is_community_admin_text(super_id) or public.is_community_admin_text(community_id));
revoke insert, update, delete on public.super_community_invites from authenticated;
grant select on public.super_community_invites to authenticated;

-- Ask to add p_child to the Super Community p_super. Returns 'added' (you are the
-- admin of both, so it is added at once) or 'requested' (waits for its admin).
create or replace function public.request_super_community_link(p_super text, p_child text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_super public.communities;
  v_child public.communities;
  v_inv   uuid;
begin
  if v_uid is null then raise exception 'Please sign in.' using errcode = '42501'; end if;
  select * into v_super from public.communities where id::text = p_super;
  if not found then raise exception 'Community not found.' using errcode = 'P0002'; end if;
  select * into v_child from public.communities where id::text = p_child;
  if not found then raise exception 'Community not found.' using errcode = 'P0002'; end if;
  if not public.is_community_admin_text(p_super, v_uid) then
    raise exception 'Only the admin of the Super Community can add communities to it.' using errcode = '42501';
  end if;
  if not v_super.is_super then
    raise exception 'Turn on Super Community for this community first.' using errcode = '23514';
  end if;
  if v_child.id = v_super.id then raise exception 'A community cannot be added to itself.' using errcode = '23514'; end if;
  if v_child.parent_id is not null then
    if v_child.parent_id = v_super.id then return 'added'; end if;
    raise exception 'That community already belongs to a Super Community.' using errcode = '23514';
  end if;
  if public.is_community_admin_text(p_child, v_uid) then
    perform set_config('lotus.community_flow', 'parent', true);
    update public.communities set parent_id = v_super.id where id = v_child.id;
    perform set_config('lotus.community_flow', '', true);
    perform public.lotus_audit('community.grouped', 'community', p_child, jsonb_build_object('to', p_super));
    return 'added';
  end if;
  insert into public.super_community_invites (super_id, community_id, requested_by)
  values (v_super.id::text, v_child.id::text, v_uid)
  on conflict (super_id, community_id) where status = 'pending' do nothing
  returning id into v_inv;
  if v_inv is not null then
    perform public.lotus_notify(m.user_id, v_uid, 'system',
      'asked to add your community "' || v_child.name || '" to the Super Community "' || v_super.name || '". Open Community settings to accept or decline.',
      null, '/settings/communities')
    from public.community_members m where m.community_id = v_child.id and m.role = 'admin';
  end if;
  return 'requested';
end $$;
revoke all on function public.request_super_community_link(text, text) from public, anon;
grant execute on function public.request_super_community_link(text, text) to authenticated;

-- The admin of the invited community accepts or declines.
create or replace function public.respond_super_community_invite(p_invite uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_inv   public.super_community_invites;
  v_super public.communities;
  v_child public.communities;
begin
  select * into v_inv from public.super_community_invites where id = p_invite for update;
  if not found then raise exception 'Request not found.' using errcode = 'P0002'; end if;
  if not public.is_community_admin_text(v_inv.community_id, v_uid) then
    raise exception 'Only the admin of this community can answer.' using errcode = '42501';
  end if;
  if v_inv.status <> 'pending' then raise exception 'This request was already answered.' using errcode = '22023'; end if;
  select * into v_super from public.communities where id::text = v_inv.super_id;
  select * into v_child from public.communities where id::text = v_inv.community_id;
  if p_accept then
    if v_super.id is null or v_child.id is null then raise exception 'Community not found.' using errcode = 'P0002'; end if;
    if v_child.parent_id is not null and v_child.parent_id <> v_super.id then
      raise exception 'Your community already belongs to a Super Community. Detach it first.' using errcode = '23514';
    end if;
    perform set_config('lotus.community_flow', 'parent', true);
    update public.communities set parent_id = v_super.id where id = v_child.id;
    perform set_config('lotus.community_flow', '', true);
    perform public.lotus_audit('community.grouped', 'community', v_inv.community_id, jsonb_build_object('to', v_inv.super_id, 'invite', p_invite));
  end if;
  update public.super_community_invites
     set status = case when p_accept then 'accepted' else 'declined' end, decided_by = v_uid, decided_at = now()
   where id = p_invite;
  perform public.lotus_notify(v_inv.requested_by, v_uid, 'system',
    case when p_accept then 'accepted adding "' || coalesce(v_child.name, 'their community') || '" to "' || coalesce(v_super.name, 'your Super Community') || '".'
         else 'declined adding "' || coalesce(v_child.name, 'their community') || '" to "' || coalesce(v_super.name, 'your Super Community') || '".' end,
    null, '/groups/' || v_inv.super_id);
end $$;
revoke all on function public.respond_super_community_invite(uuid, boolean) from public, anon;
grant execute on function public.respond_super_community_invite(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Audio for reels and stories
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('audio', 'audio', true, 10485760,
        array['audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/webm'])
on conflict (id) do update
  set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "lotus storage: audio upload own folder" on storage.objects;
create policy "lotus storage: audio upload own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'audio');
drop policy if exists "lotus storage: audio own folder and type" on storage.objects;
create policy "lotus storage: audio own folder and type" on storage.objects as restrictive for insert to authenticated
  with check (
    bucket_id <> 'audio'
    or ((storage.foldername(name))[1] = (select auth.uid())::text
        and name !~ '(^|/)\.\.(/|$)'
        and lower(storage.extension(name)) = any (array['mp3', 'm4a', 'aac', 'wav', 'ogg', 'webm'])));
drop policy if exists "lotus storage: audio own files change" on storage.objects;
create policy "lotus storage: audio own files change" on storage.objects as restrictive for update to authenticated
  using (bucket_id <> 'audio' or (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "lotus storage: audio delete own" on storage.objects;
create policy "lotus storage: audio delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'audio' and (storage.foldername(name))[1] = (select auth.uid())::text);

create table if not exists public.audio_tracks (
  id          uuid primary key default gen_random_uuid(),
  uploader_id uuid not null references public.profiles (id) on delete cascade,
  title       text not null,
  artist      text not null default '',
  audio_url   text not null,
  created_at  timestamptz not null default now()
);
create index if not exists audio_tracks_created on public.audio_tracks (created_at desc);
create index if not exists audio_tracks_uploader on public.audio_tracks (uploader_id);

create or replace function public.audio_tracks_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  new.title := btrim(coalesce(new.title, ''));
  new.artist := btrim(coalesce(new.artist, ''));
  if char_length(new.title) not between 2 and 100 or char_length(new.artist) > 100 then
    raise exception 'Track names are 2 to 100 characters (artist up to 100).' using errcode = '23514';
  end if;
  if tg_op = 'INSERT' then
    if v_uid is not null and not public.is_lotus_admin(v_uid) then
      if new.uploader_id <> v_uid then raise exception 'You can only add tracks as yourself.' using errcode = '42501'; end if;
      perform public.lotus_rate_limit(
        (select count(*) from public.audio_tracks t where t.uploader_id = v_uid and t.created_at > now() - interval '1 day'),
        20, 'audio tracks per day');
    end if;
    if v_uid is not null and not public.lotus_media_ok(new.audio_url, 'audio', new.uploader_id) then
      raise exception 'Audio must be uploaded through LOTUS.' using errcode = '23514';
    end if;
    new.created_at := now();
  else
    if new.uploader_id is distinct from old.uploader_id or new.audio_url is distinct from old.audio_url then
      raise exception 'Only the name of a track can be changed.' using errcode = '42501';
    end if;
    new.created_at := old.created_at;
  end if;
  return new;
end $$;
drop trigger if exists audio_tracks_guard on public.audio_tracks;
create trigger audio_tracks_guard before insert or update on public.audio_tracks
  for each row execute function public.audio_tracks_guard();

alter table public.audio_tracks enable row level security;
drop policy if exists "audio_tracks: read" on public.audio_tracks;
create policy "audio_tracks: read" on public.audio_tracks for select to authenticated using (true);
drop policy if exists "audio_tracks: creators add" on public.audio_tracks;
create policy "audio_tracks: creators add" on public.audio_tracks for insert to authenticated
  with check (uploader_id = (select auth.uid()) and (select public.can_publish_content()));
drop policy if exists "audio_tracks: uploader or admin edits" on public.audio_tracks;
create policy "audio_tracks: uploader or admin edits" on public.audio_tracks for update to authenticated
  using (uploader_id = (select auth.uid()) or (select public.is_lotus_admin()))
  with check (uploader_id = (select auth.uid()) or (select public.is_lotus_admin()));
drop policy if exists "audio_tracks: uploader or admin removes" on public.audio_tracks;
create policy "audio_tracks: uploader or admin removes" on public.audio_tracks for delete to authenticated
  using (uploader_id = (select auth.uid()) or (select public.is_lotus_admin()));
grant select, insert, update, delete on public.audio_tracks to authenticated;

alter table public.reels   add column if not exists audio_url text not null default '';
alter table public.stories add column if not exists audio_url text not null default '';

-- Audio on a reel or story: the author's own upload, or a track from the LOTUS library.
-- TG_ARGV[0] = the author column. The audio cannot be changed afterwards.
create or replace function public.media_audio_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_owner uuid := (to_jsonb(new) ->> tg_argv[0])::uuid;
begin
  new.audio_url := coalesce(new.audio_url, '');
  if tg_op = 'UPDATE' then
    if new.audio_url is distinct from old.audio_url and v_uid is not null and not public.is_lotus_admin(v_uid) then
      raise exception 'The audio cannot be changed after publishing.' using errcode = '42501';
    end if;
    return new;
  end if;
  if new.audio_url <> '' and v_uid is not null
     and not public.lotus_media_ok(new.audio_url, 'audio', v_owner)
     and not exists (select 1 from public.audio_tracks t where t.audio_url = new.audio_url) then
    raise exception 'Audio must be uploaded through LOTUS or chosen from the LOTUS library.' using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists reels_audio_guard on public.reels;
create trigger reels_audio_guard before insert or update on public.reels
  for each row execute function public.media_audio_guard('author_id');
drop trigger if exists stories_audio_guard on public.stories;
create trigger stories_audio_guard before insert or update on public.stories
  for each row execute function public.media_audio_guard('user_id');
revoke all on function public.media_audio_guard(), public.audio_tracks_guard() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 6. Marketplace shops, categories, and shop / ad booking requests
-- ---------------------------------------------------------------------
create table if not exists public.market_sellers (
  user_id     uuid primary key references public.profiles (id) on delete cascade,
  shop_name   text not null default '',
  approved_by uuid references auth.users (id) on delete set null,
  approved_at timestamptz not null default now(),
  active      boolean not null default true
);
alter table public.market_sellers enable row level security;
drop policy if exists "market_sellers: own or admins read" on public.market_sellers;
create policy "market_sellers: own or admins read" on public.market_sellers for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_lotus_admin()));
drop policy if exists "market_sellers: admins manage" on public.market_sellers;
create policy "market_sellers: admins manage" on public.market_sellers for all to authenticated
  using ((select public.is_lotus_admin())) with check ((select public.is_lotus_admin()));
grant select, insert, update, delete on public.market_sellers to authenticated;

create or replace function public.is_market_seller(p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select p_user is not null and (public.is_lotus_admin(p_user)
    or exists (select 1 from public.market_sellers s where s.user_id = p_user and s.active));
$$;
revoke all on function public.is_market_seller(uuid) from public, anon;
grant execute on function public.is_market_seller(uuid) to authenticated;

-- Members who already sell keep their shop.
insert into public.market_sellers (user_id, shop_name)
select distinct l.seller_id, '' from public.market_listings l
where exists (select 1 from public.profiles p where p.id = l.seller_id)
on conflict (user_id) do nothing;

drop policy if exists "market_listings: only approved shops list" on public.market_listings;
create policy "market_listings: only approved shops list" on public.market_listings as restrictive for insert to authenticated
  with check ((select public.is_market_seller()));

-- Categories: shop owners add their own and remove the ones they added.
alter table public.market_categories add column if not exists created_by uuid references public.profiles (id) on delete set null;

create or replace function public.market_categories_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if tg_op = 'DELETE' then
    if v_uid is not null and not public.is_lotus_admin(v_uid) and exists (
         select 1 from public.market_listings l where l.category_id = old.id::text and l.seller_id <> v_uid) then
      raise exception 'Other sellers use this category, so only a LOTUS admin can remove it.' using errcode = '42501';
    end if;
    -- Listings in a removed category stay, without a category.
    update public.market_listings set category_id = null where category_id = old.id::text;
    return old;
  end if;
  new.name := btrim(coalesce(new.name, ''));
  if char_length(new.name) not between 2 and 40 then
    raise exception 'Category names are 2 to 40 characters.' using errcode = '23514';
  end if;
  if exists (select 1 from public.market_categories c where lower(c.name) = lower(new.name)
             and (tg_op = 'INSERT' or c.id <> new.id)) then
    raise exception 'There is already a category called "%".', new.name using errcode = '23505';
  end if;
  if tg_op = 'INSERT' then
    if v_uid is not null and not public.is_lotus_admin(v_uid) then
      new.created_by := v_uid;
      perform public.lotus_rate_limit(
        (select count(*) from public.market_categories c where c.created_by = v_uid), 20, 'categories per shop');
    end if;
  elsif v_uid is not null and not public.is_lotus_admin(v_uid) then
    new.created_by := old.created_by;
  end if;
  return new;
end $$;
drop trigger if exists market_categories_guard on public.market_categories;
create trigger market_categories_guard before insert or update or delete on public.market_categories
  for each row execute function public.market_categories_guard();
revoke all on function public.market_categories_guard() from public, anon, authenticated;

drop policy if exists "market_categories: shops add" on public.market_categories;
create policy "market_categories: shops add" on public.market_categories for insert to authenticated
  with check ((select public.is_market_seller()));
drop policy if exists "market_categories: shops edit own" on public.market_categories;
create policy "market_categories: shops edit own" on public.market_categories for update to authenticated
  using (created_by = (select auth.uid()) and (select public.is_market_seller()))
  with check (created_by = (select auth.uid()));
drop policy if exists "market_categories: shops remove own" on public.market_categories;
create policy "market_categories: shops remove own" on public.market_categories for delete to authenticated
  using (created_by = (select auth.uid()) and (select public.is_market_seller()));
-- The restrictive "only admins" rules from file 5 now also let shop owners through (their own only).
drop policy if exists "market_categories: only admins write" on public.market_categories;
create policy "market_categories: only admins write" on public.market_categories as restrictive for insert to authenticated
  with check ((select public.is_lotus_admin()) or (select public.is_market_seller()));
drop policy if exists "market_categories: only admins update" on public.market_categories;
create policy "market_categories: only admins update" on public.market_categories as restrictive for update to authenticated
  using ((select public.is_lotus_admin()) or created_by = (select auth.uid()));
drop policy if exists "market_categories: only admins delete" on public.market_categories;
create policy "market_categories: only admins delete" on public.market_categories as restrictive for delete to authenticated
  using ((select public.is_lotus_admin()) or created_by = (select auth.uid()));
grant select, insert, update, delete on public.market_categories to authenticated;

-- Shop and ad booking requests (Settings > Marketplace & Ad booking).
create table if not exists public.booking_requests (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  kind        text not null check (kind in ('shop', 'ad')),
  title       text not null,
  message     text not null default '',
  contact     text not null default '',
  status      text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  admin_note  text,
  decided_by  uuid references auth.users (id) on delete set null,
  decided_at  timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists booking_requests_status on public.booking_requests (status, created_at desc);
create index if not exists booking_requests_user on public.booking_requests (user_id, created_at desc);

create or replace function public.booking_requests_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is not null then
    if new.user_id <> v_uid then raise exception 'You can only send requests as yourself.' using errcode = '42501'; end if;
    perform public.lotus_rate_limit(
      (select count(*) from public.booking_requests r where r.user_id = v_uid and r.status = 'pending'),
      3, 'open booking requests');
    if new.kind = 'shop' and exists (select 1 from public.booking_requests r
        where r.user_id = v_uid and r.kind = 'shop' and r.status = 'pending') then
      raise exception 'Your shop request is already waiting for the LOTUS team.' using errcode = '23505';
    end if;
  end if;
  new.title := btrim(coalesce(new.title, ''));
  new.message := btrim(coalesce(new.message, ''));
  new.contact := btrim(coalesce(new.contact, ''));
  if char_length(new.title) not between 2 and 100 then
    raise exception 'Please give a name of 2 to 100 characters.' using errcode = '23514';
  end if;
  if char_length(new.message) > 2000 or char_length(new.contact) > 200 then
    raise exception 'Please shorten the message (2,000) or contact details (200 characters).' using errcode = '23514';
  end if;
  new.status := 'pending'; new.admin_note := null; new.decided_by := null; new.decided_at := null;
  new.created_at := now();
  return new;
end $$;
drop trigger if exists booking_requests_guard on public.booking_requests;
create trigger booking_requests_guard before insert on public.booking_requests
  for each row execute function public.booking_requests_guard();
revoke all on function public.booking_requests_guard() from public, anon, authenticated;

alter table public.booking_requests enable row level security;
drop policy if exists "booking_requests: own or admins read" on public.booking_requests;
create policy "booking_requests: own or admins read" on public.booking_requests for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_lotus_admin()));
drop policy if exists "booking_requests: ask as self" on public.booking_requests;
create policy "booking_requests: ask as self" on public.booking_requests for insert to authenticated
  with check (user_id = (select auth.uid()));
drop policy if exists "booking_requests: withdraw own pending" on public.booking_requests;
create policy "booking_requests: withdraw own pending" on public.booking_requests for delete to authenticated
  using (user_id = (select auth.uid()) and status = 'pending');
grant select, insert, delete on public.booking_requests to authenticated;

-- A LOTUS admin answers. Approving a shop request opens the member's shop.
create or replace function public.decide_booking_request(p_request uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid  uuid := auth.uid();
  v_req  public.booking_requests;
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 1000), '');
begin
  if not public.is_lotus_admin(v_uid) then
    raise exception 'Only LOTUS administrators can answer booking requests.' using errcode = '42501';
  end if;
  select * into v_req from public.booking_requests where id = p_request for update;
  if not found then raise exception 'Request not found.' using errcode = 'P0002'; end if;
  if v_req.status <> 'pending' then raise exception 'This request was already answered.' using errcode = '22023'; end if;
  if p_approve and v_req.kind = 'shop' then
    insert into public.market_sellers (user_id, shop_name, approved_by, approved_at, active)
    values (v_req.user_id, v_req.title, v_uid, now(), true)
    on conflict (user_id) do update set shop_name = excluded.shop_name, approved_by = v_uid, approved_at = now(), active = true;
  end if;
  update public.booking_requests
     set status = case when p_approve then 'approved' else 'declined' end,
         admin_note = v_note, decided_by = v_uid, decided_at = now()
   where id = p_request;
  perform public.lotus_notify(v_req.user_id, v_uid, 'system',
    case
      when v_req.kind = 'shop' and p_approve then 'approved your Marketplace shop "' || v_req.title || '". You can now sell items.'
      when v_req.kind = 'shop' then 'did not approve your Marketplace shop request.'
      when p_approve then 'accepted your ad booking "' || v_req.title || '". The LOTUS team will contact you.'
      else 'did not accept your ad booking request.' end
      || coalesce(' ' || left(v_note, 300), ''),
    null, case when v_req.kind = 'shop' then '/settings/marketplace' else '/settings/bookings' end);
  perform public.lotus_audit('booking.' || v_req.kind || case when p_approve then '_approved' else '_declined' end,
    'booking_request', p_request::text, jsonb_build_object('user_id', v_req.user_id, 'title', v_req.title, 'note', v_note));
end $$;
revoke all on function public.decide_booking_request(uuid, boolean, text) from public, anon;
grant execute on function public.decide_booking_request(uuid, boolean, text) to authenticated;

-- A LOTUS admin closes (or reopens) a shop.
create or replace function public.set_market_seller_active(p_user uuid, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_lotus_admin(auth.uid()) then
    raise exception 'Only LOTUS administrators can do this.' using errcode = '42501';
  end if;
  update public.market_sellers set active = p_active where user_id = p_user;
  if not found then raise exception 'This member has no shop.' using errcode = 'P0002'; end if;
  perform public.lotus_audit(case when p_active then 'shop.reopened' else 'shop.closed' end, 'member', p_user::text, '{}'::jsonb);
end $$;
revoke all on function public.set_market_seller_active(uuid, boolean) from public, anon;
grant execute on function public.set_market_seller_active(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- 7. Daily storage cleanup: audio files in use are kept
-- ---------------------------------------------------------------------
create or replace function public.list_orphaned_media(p_bucket text, p_older_than interval default '1 day', p_limit int default 200)
returns table (path text) language plpgsql stable security definer set search_path = '' as $$
begin
  if p_bucket not in ('avatars', 'covers', 'post-images', 'stories', 'certificates', 'market-images', 'reels', 'message-attachments', 'audio') then
    raise exception 'Unknown bucket.' using errcode = '22023';
  end if;
  return query
  with refs as (
    select u as url from public.posts, unnest(image_urls) u where p_bucket = 'post-images'
    union all select p.video_url from public.posts p where p_bucket = 'reels' and p.video_url <> ''
    union all select m.image_url from public.messages m where p_bucket in ('post-images', 'message-attachments') and m.image_url is not null
    union all select p.avatar_url from public.profiles p where p_bucket = 'avatars' and p.avatar_url is not null
    union all select p.cover_url from public.profiles p where p_bucket = 'covers' and p.cover_url is not null
    union all select s.image_url from public.stories s where p_bucket = 'stories'
    union all select c.image_url from public.certificates c where p_bucket = 'certificates' and c.image_url is not null
    union all select u from public.market_listings, unnest(image_urls) u where p_bucket = 'market-images'
    union all select r.video_url from public.reels r where p_bucket = 'reels'
    union all select c.image_url from public.communities c where p_bucket = 'post-images'
    union all select c.cover_url from public.communities c where p_bucket = 'post-images' and c.cover_url <> ''
    union all select u from public.community_posts, unnest(image_urls) u where p_bucket = 'post-images'
    union all select p.video_url from public.community_posts p where p_bucket = 'reels' and p.video_url <> ''
    union all select e.image_url from public.events e where p_bucket = 'post-images'
    union all select a.image_url from public.announcements a where p_bucket = 'post-images'
    union all select t.audio_url from public.audio_tracks t where p_bucket = 'audio'
    union all select r.audio_url from public.reels r where p_bucket = 'audio' and r.audio_url <> ''
    union all select s.audio_url from public.stories s where p_bucket = 'audio' and s.audio_url <> ''
  ),
  names as (
    select coalesce(
      substring(r.url from '/storage/v1/object/public/' || p_bucket || '/([^?#]+)$'),
      substring(r.url from '^' || p_bucket || '/(.+)$')) as name
    from refs r
  )
  select o.name from storage.objects o
  where o.bucket_id = p_bucket
    and o.created_at < now() - p_older_than
    and not exists (select 1 from names n where n.name = o.name)
  order by o.created_at
  limit greatest(p_limit, 1);
end $$;
revoke all on function public.list_orphaned_media(text, interval, int) from public, anon, authenticated;
grant execute on function public.list_orphaned_media(text, interval, int) to service_role;

-- ---------------------------------------------------------------------
-- 8. Audit, privileges, website switch for the new tables
-- ---------------------------------------------------------------------
do $$
declare r record;
begin
  for r in select * from (values
    ('market_sellers', 'market_seller')
  ) as t(tbl, kind) loop
    execute format('drop trigger if exists lotus_audit on public.%I', r.tbl);
    execute format('create trigger lotus_audit after insert or update or delete on public.%I for each row execute function public.lotus_audit_trigger(%L)', r.tbl, r.kind);
  end loop;
end $$;
-- Audio tracks: logged when someone other than the uploader (a LOTUS admin) removes one.
drop trigger if exists lotus_audit on public.audio_tracks;
create trigger lotus_audit after delete on public.audio_tracks
  for each row execute function public.lotus_audit_trigger('audio_track', 'uploader_id');

do $$
declare t text;
begin
  foreach t in array array['super_community_invites', 'audio_tracks', 'market_sellers', 'booking_requests'] loop
    execute format('revoke all on public.%I from anon', t);
  end loop;
  if to_regprocedure('public.lotus_access_ok()') is null then return; end if;
  foreach t in array array['super_community_invites', 'audio_tracks', 'market_sellers', 'booking_requests'] loop
    execute format('drop policy if exists "lotus: website on and account active" on public.%I', t);
    execute format(
      'create policy "lotus: website on and account active" on public.%I as restrictive for all to authenticated '
      'using ((select public.lotus_access_ok())) with check ((select public.lotus_access_ok()))', t);
  end loop;
end $$;

commit;
