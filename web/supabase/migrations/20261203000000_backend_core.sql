-- =====================================================================
-- LOTUS: complete website backend (security, integrity, moderation,
-- RSVPs, story views, blocks, reports, settings, audit, storage, cleanup)
--
-- Run AFTER, in this order:
--   1. your original schema (profiles, posts, stories, ... )
--   2. 20261201000000_creator_applications.sql
--   3. 20261202000000_frontend_features.sql
--   4. this file
--
-- Safe to re-run. Additive only:
--   * no table, column or row of yours is dropped;
--   * new CHECK constraints are added NOT VALID, so existing rows are never
--     rejected; they apply to new and changed rows only;
--   * the one object that is replaced is the read-only view public.post_feed,
--     which is recreated with security_invoker so it obeys row level security.
-- The whole file runs in one transaction: if any statement fails, nothing
-- is changed.
-- =====================================================================
begin;
set local client_min_messages = warning;

-- ---------------------------------------------------------------------
-- 0. Shared helpers
-- ---------------------------------------------------------------------

-- Optional settings an administrator can set from the SQL editor, e.g.
--   insert into public.app_settings (key, value) values ('storage_host', 'abcd.supabase.co')
--   on conflict (key) do update set value = excluded.value;
create table if not exists public.app_settings (
  key        text primary key check (key ~ '^[a-z_]{2,40}$'),
  value      text not null check (char_length(value) <= 500),
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;
drop policy if exists "app_settings: admins read" on public.app_settings;
create policy "app_settings: admins read" on public.app_settings
  for select to authenticated using ((select public.is_lotus_admin()));
revoke insert, update, delete on public.app_settings from anon, authenticated;

-- Raises the standard "too many requests" error (HTTP 429 through the Data API).
create or replace function public.lotus_rate_limit(p_count bigint, p_max int, p_what text)
returns void language plpgsql immutable set search_path = '' as $$
begin
  if p_count >= p_max then
    raise exception 'You are doing that too often (%). Please wait a little and try again.', p_what
      using errcode = 'PT429';
  end if;
end $$;

-- true when a link is empty, an https URL, or a path on this site.
create or replace function public.lotus_safe_url(p_url text)
returns boolean language sql immutable set search_path = '' as $$
  select p_url is null or p_url = ''
      or (p_url ~* '^https://[^\s/]+[^\s]*$' and char_length(p_url) <= 1000)
      or (p_url ~ '^/[^/\\]' and char_length(p_url) <= 500);
$$;

-- Validates a public Storage URL that a member stores on a row:
--  * it is a public URL of the expected bucket,
--  * the object is inside the member's own folder (<uid>/...),
--  * the object really exists in this project's storage,
--  * and, if app_settings.storage_host is set, the host matches.
-- Client-supplied URLs are never trusted on their own.
create or replace function public.lotus_media_ok(p_url text, p_bucket text, p_owner uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  v_name   text;
  v_host   text;
  v_pinned text;
begin
  if p_url is null or p_url = '' then return true; end if;
  v_host := substring(p_url from '^https://([^/]+)/');
  v_name := substring(p_url from '^https://[^/]+/storage/v1/object/public/' || p_bucket || '/([^?#]+)$');
  if v_name is null or v_host is null or v_name ~ '(^|/)\.\.(/|$)' then return false; end if;
  if split_part(v_name, '/', 1) <> p_owner::text then return false; end if;
  select s.value into v_pinned from public.app_settings s where s.key = 'storage_host';
  if v_pinned is not null and lower(v_host) <> lower(v_pinned) then return false; end if;
  return exists (select 1 from storage.objects o where o.bucket_id = p_bucket and o.name = v_name);
end $$;

create or replace function public.lotus_media_list_ok(p_urls text[], p_bucket text, p_owner uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(bool_and(public.lotus_media_ok(u, p_bucket, p_owner)), true) from unnest(p_urls) u;
$$;

-- Adds a CHECK constraint once, NOT VALID (existing rows are not re-checked).
create or replace function public.lotus_add_check(p_table regclass, p_name text, p_expr text)
returns void language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from pg_constraint where conrelid = p_table and conname = p_name) then
    execute format('alter table %s add constraint %I check (%s) not valid', p_table, p_name, p_expr);
  end if;
end $$;

-- Type of an existing id column (communities.id, events.id, ... may be uuid or bigint).
create or replace function public.lotus_col_type(p_table regclass, p_col text)
returns text language sql stable set search_path = '' as $$
  select format_type(a.atttypid, a.atttypmod) from pg_attribute a
  where a.attrelid = p_table and a.attname = p_col and not a.attisdropped;
$$;

-- ---------------------------------------------------------------------
-- 1. Relationships: friendships ("Soulmate" tab) and blocks
--    LOTUS has one relationship: a mutual friendship (request + accept),
--    shown on the profile as "Soulmate". There is no one-way follow.
-- ---------------------------------------------------------------------
create table if not exists public.user_blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index if not exists user_blocks_blocked on public.user_blocks (blocked_id);

create or replace function public.is_blocked_between(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select a is not null and b is not null and exists (
    select 1 from public.user_blocks x
    where (x.blocker_id = a and x.blocked_id = b) or (x.blocker_id = b and x.blocked_id = a));
$$;

create or replace function public.are_friends(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select a is not null and b is not null and exists (
    select 1 from public.friendships f
    where f.accepted and ((f.requester_id = a and f.addressee_id = b) or (f.requester_id = b and f.addressee_id = a)));
$$;

alter table public.user_blocks enable row level security;
drop policy if exists "user_blocks: own" on public.user_blocks;
create policy "user_blocks: own" on public.user_blocks
  for all to authenticated
  using (blocker_id = (select auth.uid()))
  with check (blocker_id = (select auth.uid()));

-- Blocking someone also ends any friendship or request between you.
create or replace function public.user_blocks_after_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.friendships f
  where (f.requester_id = new.blocker_id and f.addressee_id = new.blocked_id)
     or (f.requester_id = new.blocked_id and f.addressee_id = new.blocker_id);
  return new;
end $$;
drop trigger if exists user_blocks_after_insert on public.user_blocks;
create trigger user_blocks_after_insert after insert on public.user_blocks
  for each row execute function public.user_blocks_after_insert();

-- Friendships: request, accept, remove.
create or replace function public.friendships_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_admin boolean := public.is_lotus_admin(v_uid);
begin
  if tg_op = 'INSERT' then
    if new.requester_id = new.addressee_id then
      raise exception 'You cannot send a request to yourself.' using errcode = '23514';
    end if;
    if v_uid is not null and not v_admin then
      if new.requester_id <> v_uid then
        raise exception 'You can only send requests as yourself.' using errcode = '42501';
      end if;
      if public.is_blocked_between(new.requester_id, new.addressee_id) then
        raise exception 'You cannot send a request to this member.' using errcode = '42501';
      end if;
      perform public.lotus_rate_limit(
        (select count(*) from public.friendships f where f.requester_id = v_uid and f.created_at > now() - interval '1 day'),
        50, 'friend requests per day');
    end if;
    if exists (select 1 from public.friendships f
               where f.requester_id = new.addressee_id and f.addressee_id = new.requester_id) then
      raise exception 'This member already sent you a request. Accept it from their profile.' using errcode = '23505';
    end if;
    new.accepted := false;
    new.created_at := now();
  else
    if new.requester_id is distinct from old.requester_id or new.addressee_id is distinct from old.addressee_id then
      raise exception 'A request cannot be moved to other members.' using errcode = '42501';
    end if;
    if v_uid is not null and not v_admin then
      if new.accepted is distinct from old.accepted and (v_uid <> old.addressee_id or not new.accepted) then
        raise exception 'Only the member who received the request can accept it.' using errcode = '42501';
      end if;
    end if;
    new.created_at := old.created_at;
  end if;
  return new;
end $$;

do $$ begin
  if not exists (select 1 from pg_attribute where attrelid = 'public.friendships'::regclass and attname = 'created_at' and not attisdropped) then
    alter table public.friendships add column created_at timestamptz not null default now();
  end if;
end $$;
drop trigger if exists friendships_guard on public.friendships;
create trigger friendships_guard before insert or update on public.friendships
  for each row execute function public.friendships_guard();

create index if not exists friendships_addressee_accepted on public.friendships (addressee_id, accepted);
create index if not exists friendships_requester_accepted on public.friendships (requester_id, accepted);
create index if not exists friendships_requester_created on public.friendships (requester_id, created_at desc);

alter table public.friendships enable row level security;
drop policy if exists "friendships: read" on public.friendships;
create policy "friendships: read" on public.friendships for select to authenticated using (true);
drop policy if exists "friendships: send" on public.friendships;
create policy "friendships: send" on public.friendships for insert to authenticated
  with check (requester_id = (select auth.uid()));
drop policy if exists "friendships: accept" on public.friendships;
create policy "friendships: accept" on public.friendships for update to authenticated
  using (addressee_id = (select auth.uid())) with check (addressee_id = (select auth.uid()));
drop policy if exists "friendships: remove" on public.friendships;
create policy "friendships: remove" on public.friendships for delete to authenticated
  using ((select auth.uid()) in (requester_id, addressee_id));
-- Restrictive rules are AND-ed with any older policy, so they hold whatever else exists.
drop policy if exists "friendships: pending requests are private" on public.friendships;
create policy "friendships: pending requests are private" on public.friendships as restrictive
  for select to authenticated
  using (accepted or (select auth.uid()) in (requester_id, addressee_id) or (select public.is_lotus_admin()));
drop policy if exists "friendships: only as requester" on public.friendships;
create policy "friendships: only as requester" on public.friendships as restrictive
  for insert to authenticated with check (requester_id = (select auth.uid()) and not accepted);
drop policy if exists "friendships: only addressee accepts" on public.friendships;
create policy "friendships: only addressee accepts" on public.friendships as restrictive
  for update to authenticated using (addressee_id = (select auth.uid()) or (select public.is_lotus_admin()));
drop policy if exists "friendships: only the two members delete" on public.friendships;
create policy "friendships: only the two members delete" on public.friendships as restrictive
  for delete to authenticated using ((select auth.uid()) in (requester_id, addressee_id) or (select public.is_lotus_admin()));

-- ---------------------------------------------------------------------
-- 2. Member settings (notification and privacy preferences)
-- ---------------------------------------------------------------------
create table if not exists public.user_settings (
  user_id                uuid primary key references public.profiles (id) on delete cascade,
  notify_comments        boolean not null default true,
  notify_reactions       boolean not null default true,
  notify_shares          boolean not null default true,
  notify_friend_requests boolean not null default true,
  allow_messages_from    text not null default 'everyone' check (allow_messages_from in ('everyone', 'friends')),
  updated_at             timestamptz not null default now()
);
alter table public.user_settings enable row level security;
drop policy if exists "user_settings: own" on public.user_settings;
create policy "user_settings: own" on public.user_settings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create or replace function public.lotus_wants(p_user uuid, p_kind text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case p_kind
      when 'comment' then s.notify_comments
      when 'reply' then s.notify_comments
      when 'reaction' then s.notify_reactions
      when 'share' then s.notify_shares
      when 'friend_request' then s.notify_friend_requests
      when 'friend_accept' then s.notify_friend_requests
      else true end
    from public.user_settings s where s.user_id = p_user), true);
$$;

-- ---------------------------------------------------------------------
-- 3. Profiles: public fields, private email, validation
--    Public to members: full name, username, role, bio, website, avatar,
--    cover, Present Address (profiles.location, deliberately public),
--    marital status, joined date, verification badge.
--    Private to the owner: email (profile_private), and any contact or
--    birth-date columns (see section 17).
-- ---------------------------------------------------------------------
-- Columns the app reads; added only if your original table lacks them.
alter table public.profiles add column if not exists full_name      text not null default '';
alter table public.profiles add column if not exists avatar_url     text;
alter table public.profiles add column if not exists cover_url      text;
alter table public.profiles add column if not exists bio            text not null default '';
alter table public.profiles add column if not exists role           text not null default '';
alter table public.profiles add column if not exists location       text not null default '';
alter table public.profiles add column if not exists website        text not null default '';
alter table public.profiles add column if not exists marital_status text;
alter table public.profiles add column if not exists is_verified    boolean not null default false;
alter table public.profiles add column if not exists created_at     timestamptz not null default now();
comment on column public.profiles.location is
  'Present Address. Deliberately public: every signed-in member can read it on the profile.';

create or replace function public.profiles_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_admin boolean := public.is_lotus_admin(v_uid);
begin
  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id then raise exception 'A profile id cannot change.' using errcode = '42501'; end if;
    new.created_at := old.created_at;
    if v_uid is not null and not v_admin then
      new.is_verified := old.is_verified;  -- only administrators verify members
    end if;
  elsif v_uid is not null and not v_admin then
    new.is_verified := false;
  end if;

  -- Rows written by the sign-up trigger or the SQL editor (no member session) are
  -- trusted; members' own writes are validated, and only for what changed, so
  -- older rows never block an unrelated edit.
  if v_uid is null then return new; end if;
  if tg_op = 'INSERT' or new.username is distinct from old.username then
    if new.username is not null and new.username !~ '^[A-Za-z0-9._]{3,30}$' then
      raise exception 'Usernames are 3 to 30 letters, numbers, dots or underscores.' using errcode = '23514';
    end if;
  end if;
  if (tg_op = 'INSERT' or new.full_name is distinct from old.full_name) and char_length(coalesce(new.full_name, '')) > 80 then
    raise exception 'Full name can be at most 80 characters.' using errcode = '23514';
  end if;
  if (tg_op = 'INSERT' or new.bio is distinct from old.bio) and char_length(coalesce(new.bio, '')) > 500 then
    raise exception 'Bio can be at most 500 characters.' using errcode = '23514';
  end if;
  if (tg_op = 'INSERT' or new.role is distinct from old.role) and char_length(coalesce(new.role, '')) > 80 then
    raise exception 'Role can be at most 80 characters.' using errcode = '23514';
  end if;
  if (tg_op = 'INSERT' or new.location is distinct from old.location) and char_length(coalesce(new.location, '')) > 160 then
    raise exception 'Present Address can be at most 160 characters.' using errcode = '23514';
  end if;
  if (tg_op = 'INSERT' or new.website is distinct from old.website) and not (
       coalesce(new.website, '') = '' or (new.website ~* '^https?://[^\s]+$' and char_length(new.website) <= 200)) then
    raise exception 'Website must start with http:// or https://.' using errcode = '23514';
  end if;
  if (tg_op = 'INSERT' or new.marital_status is distinct from old.marital_status)
     and coalesce(new.marital_status, '') not in ('', 'Single', 'Married', 'Divorced', 'Widowed', 'Prefer not to say') then
    raise exception 'Please choose a marital status from the list.' using errcode = '23514';
  end if;
  if v_uid is not null and tg_op = 'UPDATE' then
    if new.avatar_url is distinct from old.avatar_url and not public.lotus_media_ok(new.avatar_url, 'avatars', new.id) then
      raise exception 'Profile photos must be uploaded through LOTUS.' using errcode = '23514';
    end if;
    if new.cover_url is distinct from old.cover_url and not public.lotus_media_ok(new.cover_url, 'covers', new.id) then
      raise exception 'Cover photos must be uploaded through LOTUS.' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before insert or update on public.profiles
  for each row execute function public.profiles_guard();

create index if not exists profiles_username_lower on public.profiles (lower(username));

alter table public.profiles enable row level security;
drop policy if exists "profiles: members read" on public.profiles;
create policy "profiles: members read" on public.profiles for select to authenticated using (true);
drop policy if exists "profiles: insert own" on public.profiles;
create policy "profiles: insert own" on public.profiles for insert to authenticated with check (id = (select auth.uid()));
drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: update own" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
drop policy if exists "profiles: only own row changes" on public.profiles;
create policy "profiles: only own row changes" on public.profiles as restrictive for update to authenticated
  using (id = (select auth.uid()) or (select public.is_lotus_admin()));
drop policy if exists "profiles: only own row inserted" on public.profiles;
create policy "profiles: only own row inserted" on public.profiles as restrictive for insert to authenticated
  with check (id = (select auth.uid()));
drop policy if exists "profiles: no member deletes" on public.profiles;
create policy "profiles: no member deletes" on public.profiles as restrictive for delete to authenticated
  using ((select public.is_lotus_admin()));

-- Private email: only the owner can read or change it.
alter table public.profile_private enable row level security;
drop policy if exists "profile_private: own read" on public.profile_private;
create policy "profile_private: own read" on public.profile_private for select to authenticated using (id = (select auth.uid()));
drop policy if exists "profile_private: owner only" on public.profile_private;
create policy "profile_private: owner only" on public.profile_private as restrictive for all to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
revoke insert, update, delete on public.profile_private from authenticated;

-- Keep profile_private.email in step with the login email (also after "change email").
create or replace function public.lotus_sync_private_email()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.profiles p where p.id = new.id) then
    insert into public.profile_private (id, email) values (new.id, coalesce(new.email, ''))
    on conflict (id) do update set email = excluded.email;
  end if;
  return new;
end $$;
drop trigger if exists zz_lotus_sync_private_email on auth.users;
create trigger zz_lotus_sync_private_email after insert or update of email on auth.users
  for each row execute function public.lotus_sync_private_email();
insert into public.profile_private (id, email)
select p.id, coalesce(u.email, '') from public.profiles p join auth.users u on u.id = p.id
on conflict (id) do nothing;

-- Admin: verify a member (shows the verified badge).
create or replace function public.set_profile_verified(p_user uuid, p_verified boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_lotus_admin(auth.uid()) then
    raise exception 'Only LOTUS administrators can verify members.' using errcode = '42501';
  end if;
  update public.profiles set is_verified = p_verified where id = p_user;
  if not found then raise exception 'Member not found.' using errcode = 'P0002'; end if;
end $$;

-- ---------------------------------------------------------------------
-- 4. Posts: audience, edit, moderation, validation, rate limit
-- ---------------------------------------------------------------------
alter table public.posts add column if not exists updated_at timestamptz not null default now();
alter table public.posts add column if not exists edited_at  timestamptz;
alter table public.posts add column if not exists visibility text not null default 'public';
alter table public.posts add column if not exists hidden_at  timestamptz;
alter table public.posts add column if not exists hidden_by  uuid references auth.users (id) on delete set null;
select public.lotus_add_check('public.posts', 'posts_visibility_allowed', $c$visibility in ('public', 'friends', 'only_me')$c$);
select public.lotus_add_check('public.posts', 'posts_content_length', $c$char_length(content) <= 5000$c$);
select public.lotus_add_check('public.posts', 'posts_image_count', $c$cardinality(image_urls) <= 10$c$);

create or replace function public.posts_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_admin boolean := public.is_lotus_admin(v_uid);
begin
  new.content := coalesce(new.content, '');
  new.image_urls := coalesce(new.image_urls, '{}');
  if tg_op = 'INSERT' then
    if v_uid is not null and not v_admin then
      if new.author_id <> v_uid then raise exception 'You can only post as yourself.' using errcode = '42501'; end if;
      perform public.lotus_rate_limit(
        (select count(*) from public.posts p where p.author_id = v_uid and p.created_at > now() - interval '1 hour'),
        20, 'posts per hour');
    end if;
    new.created_at := now();
    new.updated_at := now();
    new.edited_at := null;
    if not v_admin then new.hidden_at := null; new.hidden_by := null; end if;
  else
    if new.author_id is distinct from old.author_id then
      raise exception 'The author of a post cannot change.' using errcode = '42501';
    end if;
    new.created_at := old.created_at;
    if v_uid is not null and not v_admin then
      new.hidden_at := old.hidden_at;
      new.hidden_by := old.hidden_by;
    end if;
    if new.content is distinct from old.content or new.image_urls is distinct from old.image_urls then
      new.edited_at := now();
    end if;
    new.updated_at := now();
  end if;

  if char_length(new.content) > 5000 then
    raise exception 'Posts can be at most 5,000 characters.' using errcode = '23514';
  end if;
  if cardinality(new.image_urls) > 10 then
    raise exception 'A post can have at most 10 photos.' using errcode = '23514';
  end if;
  if btrim(new.content) = '' and cardinality(new.image_urls) = 0 then
    raise exception 'A post needs some text or a photo.' using errcode = '23514';
  end if;
  if v_uid is not null and (tg_op = 'INSERT' or new.image_urls is distinct from old.image_urls)
     and not public.lotus_media_list_ok(new.image_urls, 'post-images', new.author_id) then
    raise exception 'Photos must be uploaded through LOTUS.' using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists posts_guard on public.posts;
create trigger posts_guard before insert or update on public.posts
  for each row execute function public.posts_guard();

create index if not exists posts_created_id on public.posts (created_at desc, id desc);
create index if not exists posts_author_created on public.posts (author_id, created_at desc);
create index if not exists posts_hidden on public.posts (hidden_at) where hidden_at is not null;

alter table public.posts enable row level security;
drop policy if exists "posts: members read" on public.posts;
create policy "posts: members read" on public.posts for select to authenticated using (true);
drop policy if exists "posts: insert own" on public.posts;
create policy "posts: insert own" on public.posts for insert to authenticated with check (author_id = (select auth.uid()));
drop policy if exists "posts: update own" on public.posts;
create policy "posts: update own" on public.posts for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
drop policy if exists "posts: delete own or admin" on public.posts;
create policy "posts: delete own or admin" on public.posts for delete to authenticated
  using (author_id = (select auth.uid()) or (select public.is_lotus_admin()));

-- Who may see a post: the author and admins always; everyone else only if it is
-- not hidden by a moderator, nobody blocked anybody, and the audience allows it.
drop policy if exists "posts: audience and moderation" on public.posts;
create policy "posts: audience and moderation" on public.posts as restrictive for select to authenticated
  using (
    author_id = (select auth.uid())
    or (select public.is_lotus_admin())
    or (
      hidden_at is null
      and not public.is_blocked_between(author_id, (select auth.uid()))
      and (visibility = 'public' or (visibility = 'friends' and public.are_friends(author_id, (select auth.uid()))))
    )
  );
drop policy if exists "posts: write own only" on public.posts;
create policy "posts: write own only" on public.posts as restrictive for update to authenticated
  using (author_id = (select auth.uid()) or (select public.is_lotus_admin()));
drop policy if exists "posts: delete own only" on public.posts;
create policy "posts: delete own only" on public.posts as restrictive for delete to authenticated
  using (author_id = (select auth.uid()) or (select public.is_lotus_admin()));

-- ---------------------------------------------------------------------
-- 5. Reactions (incl. Namaste), comments with replies, shares
-- ---------------------------------------------------------------------
select public.lotus_add_check('public.post_reactions', 'post_reactions_type_allowed',
  $c$type in ('namaste', 'like', 'love', 'wow', 'om', 'lotus')$c$);

-- One reaction per member per post. Created only when no duplicates exist yet.
do $$ begin
  if not exists (
    select 1 from pg_index i
    where i.indrelid = 'public.post_reactions'::regclass and i.indisunique
      and (select array_agg(a.attname::text order by a.attname) from pg_attribute a
           where a.attrelid = i.indrelid and a.attnum = any(i.indkey)) = array['post_id', 'user_id']
  ) then
    if exists (select 1 from public.post_reactions group by post_id, user_id having count(*) > 1) then
      raise warning 'post_reactions has duplicate rows; unique index not created. Reactions still stay unique through set_post_reaction().';
    else
      create unique index post_reactions_one_per_member on public.post_reactions (post_id, user_id);
    end if;
  end if;
end $$;
create index if not exists post_reactions_user on public.post_reactions (user_id);

alter table public.post_reactions enable row level security;
drop policy if exists "post_reactions: read" on public.post_reactions;
create policy "post_reactions: read" on public.post_reactions for select to authenticated using (true);
drop policy if exists "post_reactions: own write" on public.post_reactions;
create policy "post_reactions: own write" on public.post_reactions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "post_reactions: visible posts only" on public.post_reactions;
create policy "post_reactions: visible posts only" on public.post_reactions as restrictive for select to authenticated
  using (exists (select 1 from public.posts p where p.id = post_reactions.post_id));
drop policy if exists "post_reactions: own and visible" on public.post_reactions;
create policy "post_reactions: own and visible" on public.post_reactions as restrictive for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.posts p where p.id = post_reactions.post_id));
drop policy if exists "post_reactions: own changes" on public.post_reactions;
create policy "post_reactions: own changes" on public.post_reactions as restrictive for update to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists "post_reactions: own removes" on public.post_reactions;
create policy "post_reactions: own removes" on public.post_reactions as restrictive for delete to authenticated
  using (user_id = (select auth.uid()));

-- Sets (or clears, with null) the caller's reaction atomically; returns the new counts.
create or replace function public.set_post_reaction(p_post uuid, p_type text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_counts jsonb;
begin
  if v_uid is null then raise exception 'Please log in again.' using errcode = '42501'; end if;
  if p_type is not null and p_type not in ('namaste', 'like', 'love', 'wow', 'om', 'lotus') then
    raise exception 'Unknown reaction.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.posts p where p.id = p_post) then
    raise exception 'This post is no longer available.' using errcode = 'P0002';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('reaction:' || p_post::text || ':' || v_uid::text, 0));
  if p_type is null then
    delete from public.post_reactions r where r.post_id = p_post and r.user_id = v_uid;
  else
    update public.post_reactions r set type = p_type where r.post_id = p_post and r.user_id = v_uid;
    if not found then
      insert into public.post_reactions (post_id, user_id, type) values (p_post, v_uid, p_type);
    end if;
  end if;
  select coalesce(jsonb_object_agg(t.type, t.n), '{}'::jsonb) into v_counts
  from (select r.type, count(*) as n from public.post_reactions r where r.post_id = p_post group by r.type) t;
  return v_counts;
end $$;

-- Shares: one per member per post, however many times they press Share.
do $$ begin
  if not exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'post_shares_one_per_member') then
    if exists (select 1 from public.post_shares group by post_id, user_id having count(*) > 1) then
      raise warning 'post_shares has duplicate rows; they are counted once in post_feed. Unique index not created.';
    else
      create unique index post_shares_one_per_member on public.post_shares (post_id, user_id);
    end if;
  end if;
end $$;

alter table public.post_shares enable row level security;
drop policy if exists "post_shares: read" on public.post_shares;
create policy "post_shares: read" on public.post_shares for select to authenticated using (true);
drop policy if exists "post_shares: own insert" on public.post_shares;
create policy "post_shares: own insert" on public.post_shares for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "post_shares: own and visible" on public.post_shares;
create policy "post_shares: own and visible" on public.post_shares as restrictive for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.posts p where p.id = post_shares.post_id));
drop policy if exists "post_shares: no edits" on public.post_shares;
create policy "post_shares: no edits" on public.post_shares as restrictive for update to authenticated using (false);
drop policy if exists "post_shares: own delete" on public.post_shares;
create policy "post_shares: own delete" on public.post_shares as restrictive for delete to authenticated
  using (user_id = (select auth.uid()) or (select public.is_lotus_admin()));

create or replace function public.record_post_share(p_post uuid)
returns integer language plpgsql security invoker set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Please log in again.' using errcode = '42501'; end if;
  if not exists (select 1 from public.posts p where p.id = p_post) then
    raise exception 'This post is no longer available.' using errcode = 'P0002';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('share:' || p_post::text || ':' || v_uid::text, 0));
  if not exists (select 1 from public.post_shares s where s.post_id = p_post and s.user_id = v_uid) then
    insert into public.post_shares (post_id, user_id) values (p_post, v_uid);
  end if;
  return (select count(distinct s.user_id)::int from public.post_shares s where s.post_id = p_post);
end $$;

-- Comments: replies (one level), editing, moderation.
do $$
declare v_type text := public.lotus_col_type('public.post_comments', 'id');
begin
  if not exists (select 1 from pg_attribute where attrelid = 'public.post_comments'::regclass and attname = 'parent_id' and not attisdropped) then
    execute format('alter table public.post_comments add column parent_id %s references public.post_comments (id) on delete cascade', v_type);
  end if;
end $$;
alter table public.post_comments add column if not exists updated_at timestamptz;
alter table public.post_comments add column if not exists hidden_at  timestamptz;
alter table public.post_comments add column if not exists hidden_by  uuid references auth.users (id) on delete set null;
select public.lotus_add_check('public.post_comments', 'post_comments_content_length',
  $c$char_length(btrim(content)) between 1 and 2000$c$);

create or replace function public.post_comments_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := auth.uid();
  v_admin  boolean := public.is_lotus_admin(v_uid);
  v_parent record;
begin
  new.content := btrim(coalesce(new.content, ''));
  if char_length(new.content) not between 1 and 2000 then
    raise exception 'Comments are 1 to 2,000 characters.' using errcode = '23514';
  end if;
  if tg_op = 'INSERT' then
    if v_uid is not null and not v_admin then
      if new.author_id <> v_uid then raise exception 'You can only comment as yourself.' using errcode = '42501'; end if;
      perform public.lotus_rate_limit(
        (select count(*) from public.post_comments c where c.author_id = v_uid and c.created_at > now() - interval '5 minutes'),
        30, 'comments per 5 minutes');
    end if;
    if new.parent_id is not null then
      select c.post_id, c.parent_id into v_parent from public.post_comments c where c.id = new.parent_id;
      if not found or v_parent.post_id <> new.post_id then
        raise exception 'You can only reply to a comment on the same post.' using errcode = '23514';
      end if;
      if v_parent.parent_id is not null then
        new.parent_id := v_parent.parent_id;  -- replies stay one level deep
      end if;
    end if;
    new.created_at := now();
    new.updated_at := null;
    if not v_admin then new.hidden_at := null; new.hidden_by := null; end if;
  else
    if new.author_id is distinct from old.author_id or new.post_id is distinct from old.post_id
       or new.parent_id is distinct from old.parent_id then
      raise exception 'Only the text of a comment can be edited.' using errcode = '42501';
    end if;
    new.created_at := old.created_at;
    if v_uid is not null and not v_admin then
      new.hidden_at := old.hidden_at;
      new.hidden_by := old.hidden_by;
    end if;
    if new.content is distinct from old.content then new.updated_at := now(); end if;
  end if;
  return new;
end $$;
drop trigger if exists post_comments_guard on public.post_comments;
create trigger post_comments_guard before insert or update on public.post_comments
  for each row execute function public.post_comments_guard();

create index if not exists post_comments_post_created on public.post_comments (post_id, created_at, id);
create index if not exists post_comments_parent on public.post_comments (parent_id);
create index if not exists post_comments_author_created on public.post_comments (author_id, created_at desc);

alter table public.post_comments enable row level security;
drop policy if exists "post_comments: read" on public.post_comments;
create policy "post_comments: read" on public.post_comments for select to authenticated using (true);
drop policy if exists "post_comments: insert own" on public.post_comments;
create policy "post_comments: insert own" on public.post_comments for insert to authenticated with check (author_id = (select auth.uid()));
drop policy if exists "post_comments: edit own" on public.post_comments;
create policy "post_comments: edit own" on public.post_comments for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
drop policy if exists "post_comments: delete own, post owner or admin" on public.post_comments;
create policy "post_comments: delete own, post owner or admin" on public.post_comments for delete to authenticated
  using (
    author_id = (select auth.uid())
    or (select public.is_lotus_admin())
    or exists (select 1 from public.posts p where p.id = post_comments.post_id and p.author_id = (select auth.uid()))
  );
drop policy if exists "post_comments: visible" on public.post_comments;
create policy "post_comments: visible" on public.post_comments as restrictive for select to authenticated
  using (
    exists (select 1 from public.posts p where p.id = post_comments.post_id)
    and (
      author_id = (select auth.uid()) or (select public.is_lotus_admin())
      or (hidden_at is null and not public.is_blocked_between(author_id, (select auth.uid())))
    )
  );
drop policy if exists "post_comments: own on visible post" on public.post_comments;
create policy "post_comments: own on visible post" on public.post_comments as restrictive for insert to authenticated
  with check (author_id = (select auth.uid()) and exists (select 1 from public.posts p where p.id = post_comments.post_id));
drop policy if exists "post_comments: only author edits" on public.post_comments;
create policy "post_comments: only author edits" on public.post_comments as restrictive for update to authenticated
  using (author_id = (select auth.uid()) or (select public.is_lotus_admin()));
drop policy if exists "post_comments: delete rules" on public.post_comments;
create policy "post_comments: delete rules" on public.post_comments as restrictive for delete to authenticated
  using (
    author_id = (select auth.uid())
    or (select public.is_lotus_admin())
    or exists (select 1 from public.posts p where p.id = post_comments.post_id and p.author_id = (select auth.uid()))
  );

-- The feed view. security_invoker makes it obey the policies above, so a
-- member never sees a hidden, blocked or friends-only post through it.
drop view if exists public.post_feed;
create view public.post_feed with (security_invoker = true) as
select
  p.id,
  p.author_id,
  p.content,
  p.image_urls,
  p.created_at,
  p.updated_at,
  p.edited_at,
  p.visibility,
  (p.hidden_at is not null) as is_hidden,
  pr.username,
  pr.full_name,
  pr.avatar_url,
  pr.is_verified,
  coalesce(rc.counts, '{}'::jsonb) as reaction_counts,
  coalesce(cc.n, 0)::int as comment_count,
  coalesce(sc.n, 0)::int as share_count
from public.posts p
join public.profiles pr on pr.id = p.author_id
left join lateral (
  select jsonb_object_agg(t.type, t.n) as counts
  from (select r.type, count(*) as n from public.post_reactions r where r.post_id = p.id group by r.type) t
) rc on true
left join lateral (select count(*) as n from public.post_comments c where c.post_id = p.id and c.hidden_at is null) cc on true
left join lateral (select count(distinct s.user_id) as n from public.post_shares s where s.post_id = p.id) sc on true;
grant select on public.post_feed to authenticated;

-- ---------------------------------------------------------------------
-- 6. Stories: 24-hour lifetime set by the server, views, moderation
-- ---------------------------------------------------------------------
alter table public.stories add column if not exists expires_at timestamptz not null default now() + interval '24 hours';
select public.lotus_add_check('public.stories', 'stories_caption_length', $c$char_length(caption) <= 200$c$);

create or replace function public.stories_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_admin boolean := public.is_lotus_admin(v_uid);
begin
  if tg_op = 'INSERT' then
    if v_uid is not null and not v_admin then
      if new.user_id <> v_uid then raise exception 'You can only add your own story.' using errcode = '42501'; end if;
      perform public.lotus_rate_limit(
        (select count(*) from public.stories s where s.user_id = v_uid and s.created_at > now() - interval '1 day'),
        20, 'stories per day');
    end if;
    new.created_at := now();
    new.expires_at := now() + interval '24 hours';  -- never trust the client's expiry
    new.caption := left(btrim(coalesce(new.caption, '')), 200);
    if v_uid is not null and not public.lotus_media_ok(new.image_url, 'stories', new.user_id) then
      raise exception 'Story photos must be uploaded through LOTUS.' using errcode = '23514';
    end if;
  else
    if v_uid is not null and not v_admin then
      raise exception 'Stories cannot be edited. Delete it and add a new one.' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists stories_guard on public.stories;
create trigger stories_guard before insert or update on public.stories
  for each row execute function public.stories_guard();

create index if not exists stories_expires on public.stories (expires_at);
create index if not exists stories_user_created on public.stories (user_id, created_at desc);

alter table public.stories enable row level security;
drop policy if exists "stories: read" on public.stories;
create policy "stories: read" on public.stories for select to authenticated using (true);
drop policy if exists "stories: insert own" on public.stories;
create policy "stories: insert own" on public.stories for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "stories: delete own or admin" on public.stories;
create policy "stories: delete own or admin" on public.stories for delete to authenticated
  using (user_id = (select auth.uid()) or (select public.is_lotus_admin()));
drop policy if exists "stories: live and not blocked" on public.stories;
create policy "stories: live and not blocked" on public.stories as restrictive for select to authenticated
  using (
    user_id = (select auth.uid()) or (select public.is_lotus_admin())
    or (expires_at > now() and not public.is_blocked_between(user_id, (select auth.uid())))
  );
drop policy if exists "stories: own insert only" on public.stories;
create policy "stories: own insert only" on public.stories as restrictive for insert to authenticated
  with check (user_id = (select auth.uid()));
drop policy if exists "stories: own delete only" on public.stories;
create policy "stories: own delete only" on public.stories as restrictive for delete to authenticated
  using (user_id = (select auth.uid()) or (select public.is_lotus_admin()));

do $$
declare v_type text := public.lotus_col_type('public.stories', 'id');
begin
  execute format($f$
    create table if not exists public.story_views (
      story_id  %s not null references public.stories (id) on delete cascade,
      viewer_id uuid not null references public.profiles (id) on delete cascade,
      viewed_at timestamptz not null default now(),
      primary key (story_id, viewer_id)
    )$f$, v_type);
end $$;
create index if not exists story_views_viewer on public.story_views (viewer_id);

alter table public.story_views enable row level security;
-- A viewer sees their own view rows; the story's owner sees who viewed it.
drop policy if exists "story_views: viewer or owner reads" on public.story_views;
create policy "story_views: viewer or owner reads" on public.story_views for select to authenticated
  using (
    viewer_id = (select auth.uid())
    or exists (select 1 from public.stories s where s.id = story_views.story_id and s.user_id = (select auth.uid()))
  );
drop policy if exists "story_views: record own view" on public.story_views;
create policy "story_views: record own view" on public.story_views for insert to authenticated
  with check (
    viewer_id = (select auth.uid())
    and exists (select 1 from public.stories s where s.id = story_views.story_id and s.user_id <> (select auth.uid()))
  );
revoke update, delete on public.story_views from authenticated;

-- ---------------------------------------------------------------------
-- 7. Communities: roles, sub-communities, moderation
--    Roles inside a community: member, moderator, admin (Terms §4).
-- ---------------------------------------------------------------------
alter table public.community_members add column if not exists role text not null default 'member';
alter table public.community_members add column if not exists joined_at timestamptz not null default now();
select public.lotus_add_check('public.community_members', 'community_members_role_allowed',
  $c$role in ('member', 'moderator', 'admin')$c$);
create index if not exists community_members_user on public.community_members (user_id);

do $$
declare v_type text := public.lotus_col_type('public.communities', 'id');
begin
  if not exists (select 1 from pg_attribute where attrelid = 'public.communities'::regclass and attname = 'parent_id' and not attisdropped) then
    execute format('alter table public.communities add column parent_id %s references public.communities (id) on delete set null', v_type);
  end if;
  -- community_role(<community id>, <member>) with the real id type.
  execute format($f$
    create or replace function public.community_role(p_community %s, p_user uuid default auth.uid())
    returns text language sql stable security definer set search_path = '' as $b$
      select m.role from public.community_members m where m.community_id = p_community and m.user_id = p_user;
    $b$ $f$, v_type);
  execute format('grant execute on function public.community_role(%s, uuid) to authenticated', v_type);
end $$;

alter table public.community_posts add column if not exists hidden_at timestamptz;
alter table public.community_posts add column if not exists hidden_by uuid references auth.users (id) on delete set null;

create or replace function public.communities_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_admin boolean := public.is_lotus_admin(v_uid);
  v_parent_parent text;
begin
  new.name := btrim(new.name);
  if char_length(new.name) not between 3 and 80 then
    raise exception 'Community names are 3 to 80 characters.' using errcode = '23514';
  end if;
  if char_length(coalesce(new.description, '')) > 2000 then
    raise exception 'The description can be at most 2,000 characters.' using errcode = '23514';
  end if;
  if not public.lotus_safe_url(new.image_url) then
    raise exception 'The image must be an https link or uploaded through LOTUS.' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' then
    if v_uid is not null and not v_admin then
      new.created_by := old.created_by;
      new.parent_id := old.parent_id;  -- only LOTUS admins move communities
    end if;
    new.created_at := old.created_at;
  else
    if v_uid is not null then new.created_by := v_uid; end if;
  end if;
  if new.parent_id is not null then
    if new.parent_id = new.id then raise exception 'A community cannot be its own parent.' using errcode = '23514'; end if;
    execute 'select parent_id::text from public.communities where id = $1' into v_parent_parent using new.parent_id;
    if v_parent_parent is not null then
      raise exception 'Sub-communities can only sit under a main community (two levels).' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists communities_guard on public.communities;
create trigger communities_guard before insert or update on public.communities
  for each row execute function public.communities_guard();

-- The creator of a community becomes its first community admin.
create or replace function public.communities_after_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.created_by is not null and exists (select 1 from public.profiles p where p.id = new.created_by) then
    insert into public.community_members (community_id, user_id, role) values (new.id, new.created_by, 'admin')
    on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists communities_after_insert on public.communities;
create trigger communities_after_insert after insert on public.communities
  for each row execute function public.communities_after_insert();

drop policy if exists "communities: community admins update" on public.communities;
create policy "communities: community admins update" on public.communities for update to authenticated
  using (public.community_role(id) = 'admin') with check (public.community_role(id) = 'admin');

-- Members join only as plain members, and leave only themselves.
create or replace function public.community_members_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    if v_uid is not null and not public.is_lotus_admin(v_uid) then
      if new.user_id <> v_uid then raise exception 'You can only join as yourself.' using errcode = '42501'; end if;
      new.role := 'member';
    end if;
    new.joined_at := now();
  end if;
  return new;
end $$;
drop trigger if exists community_members_guard on public.community_members;
create trigger community_members_guard before insert on public.community_members
  for each row execute function public.community_members_guard();

drop policy if exists "community_members: only self joins" on public.community_members;
create policy "community_members: only self joins" on public.community_members as restrictive for insert to authenticated
  with check (user_id = (select auth.uid()) or (select public.is_lotus_admin()));
drop policy if exists "community_members: roles via function only" on public.community_members;
create policy "community_members: roles via function only" on public.community_members as restrictive for update to authenticated
  using ((select public.is_lotus_admin()));
drop policy if exists "community_members: leave or be removed" on public.community_members;
create policy "community_members: leave or be removed" on public.community_members for delete to authenticated
  using (public.community_role(community_id) in ('admin', 'moderator') and role = 'member');

-- Community admins (or LOTUS admins) give roles.
do $$
declare v_type text := public.lotus_col_type('public.communities', 'id');
begin
  execute format($f$
    create or replace function public.set_community_role(p_community %1$s, p_user uuid, p_role text)
    returns void language plpgsql security definer set search_path = '' as $b$
    declare v_uid uuid := auth.uid();
    begin
      if p_role not in ('member', 'moderator', 'admin') then
        raise exception 'Unknown community role.' using errcode = '22023';
      end if;
      if not (public.is_lotus_admin(v_uid) or public.community_role(p_community, v_uid) = 'admin') then
        raise exception 'Only community admins can change roles.' using errcode = '42501';
      end if;
      update public.community_members set role = p_role where community_id = p_community and user_id = p_user;
      if not found then raise exception 'That person is not a member of this community.' using errcode = 'P0002'; end if;
      perform public.lotus_audit('community.set_role', 'community', p_community::text,
        jsonb_build_object('user_id', p_user, 'role', p_role));
    end $b$ $f$, v_type);
end $$;

-- Community discussions: moderators and admins can remove posts; hidden posts stay with their author.
create or replace function public.community_posts_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    if v_uid is not null and not public.is_lotus_admin(v_uid) then
      perform public.lotus_rate_limit(
        (select count(*) from public.community_posts p where p.author_id = v_uid and p.created_at > now() - interval '10 minutes'),
        20, 'discussion posts per 10 minutes');
      new.hidden_at := null; new.hidden_by := null;
    end if;
    new.created_at := now();
  else
    if new.author_id is distinct from old.author_id or new.community_id is distinct from old.community_id then
      raise exception 'Only the text of a discussion can be edited.' using errcode = '42501';
    end if;
    new.created_at := old.created_at;
  end if;
  return new;
end $$;
drop trigger if exists community_posts_guard on public.community_posts;
create trigger community_posts_guard before insert or update on public.community_posts
  for each row execute function public.community_posts_guard();
create index if not exists community_posts_author_created on public.community_posts (author_id, created_at desc);

drop policy if exists "community_posts: moderators delete" on public.community_posts;
create policy "community_posts: moderators delete" on public.community_posts for delete to authenticated
  using (public.community_role(community_id) in ('moderator', 'admin'));
drop policy if exists "community_posts: moderators hide" on public.community_posts;
create policy "community_posts: moderators hide" on public.community_posts for update to authenticated
  using (public.community_role(community_id) in ('moderator', 'admin') or (select public.is_lotus_admin()))
  with check (public.community_role(community_id) in ('moderator', 'admin') or (select public.is_lotus_admin()));
drop policy if exists "community_posts: visible" on public.community_posts;
create policy "community_posts: visible" on public.community_posts as restrictive for select to authenticated
  using (
    author_id = (select auth.uid()) or (select public.is_lotus_admin())
    or public.community_role(community_id) in ('moderator', 'admin')
    or (hidden_at is null and not public.is_blocked_between(author_id, (select auth.uid())))
  );

-- ---------------------------------------------------------------------
-- 8. Events: time zone, end time, RSVPs
-- ---------------------------------------------------------------------
alter table public.events add column if not exists timezone   text not null default 'Asia/Kolkata';
alter table public.events add column if not exists ends_at    timestamptz;
alter table public.events add column if not exists created_by uuid references auth.users (id) on delete set null default auth.uid();
alter table public.events add column if not exists updated_at timestamptz not null default now();
select public.lotus_add_check('public.events', 'events_ends_after_start', $c$ends_at is null or ends_at >= starts_at$c$);

create or replace function public.events_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.title := btrim(new.title);
  if char_length(new.title) not between 2 and 140 then
    raise exception 'Event titles are 2 to 140 characters.' using errcode = '23514';
  end if;
  if not public.lotus_safe_url(new.image_url) then
    raise exception 'The image must be an https link or uploaded through LOTUS.' using errcode = '23514';
  end if;
  if not exists (select 1 from pg_timezone_names z where z.name = new.timezone) then
    raise exception 'Unknown time zone: %', new.timezone using errcode = '23514';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists events_guard on public.events;
create trigger events_guard before insert or update on public.events
  for each row execute function public.events_guard();

do $$
declare v_type text := public.lotus_col_type('public.events', 'id');
begin
  execute format($f$
    create table if not exists public.event_rsvps (
      event_id   %s not null references public.events (id) on delete cascade,
      user_id    uuid not null references public.profiles (id) on delete cascade,
      status     text not null check (status in ('going', 'interested')),
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      primary key (event_id, user_id)
    )$f$, v_type);

  -- Sets or clears (null) the caller's RSVP; returns counts and the caller's status.
  execute format($f$
    create or replace function public.set_event_rsvp(p_event %1$s, p_status text)
    returns jsonb language plpgsql security invoker set search_path = '' as $b$
    declare v_uid uuid := auth.uid();
    begin
      if v_uid is null then raise exception 'Please log in again.' using errcode = '42501'; end if;
      if p_status is not null and p_status not in ('going', 'interested') then
        raise exception 'Unknown RSVP.' using errcode = '22023';
      end if;
      if not exists (select 1 from public.events e where e.id = p_event) then
        raise exception 'This event is no longer available.' using errcode = 'P0002';
      end if;
      if p_status is null then
        delete from public.event_rsvps r where r.event_id = p_event and r.user_id = v_uid;
      else
        insert into public.event_rsvps (event_id, user_id, status) values (p_event, v_uid, p_status)
        on conflict (event_id, user_id) do update set status = excluded.status, updated_at = now();
      end if;
      return public.get_event_rsvp(p_event);
    end $b$ $f$, v_type);

  execute format($f$
    create or replace function public.get_event_rsvp(p_event %1$s)
    returns jsonb language sql stable security invoker set search_path = '' as $b$
      select jsonb_build_object(
        'going', count(*) filter (where r.status = 'going'),
        'interested', count(*) filter (where r.status = 'interested'),
        'mine', max(r.status) filter (where r.user_id = auth.uid()))
      from public.event_rsvps r where r.event_id = p_event;
    $b$ $f$, v_type);
  execute format('grant execute on function public.set_event_rsvp(%s, text), public.get_event_rsvp(%s) to authenticated', v_type, v_type);
end $$;
create index if not exists event_rsvps_user on public.event_rsvps (user_id);

alter table public.event_rsvps enable row level security;
drop policy if exists "event_rsvps: members read" on public.event_rsvps;
create policy "event_rsvps: members read" on public.event_rsvps for select to authenticated using (true);
drop policy if exists "event_rsvps: own" on public.event_rsvps;
create policy "event_rsvps: own" on public.event_rsvps for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "event_rsvps: own update" on public.event_rsvps;
create policy "event_rsvps: own update" on public.event_rsvps for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "event_rsvps: own delete" on public.event_rsvps;
create policy "event_rsvps: own delete" on public.event_rsvps for delete to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------
-- 9. Marketplace: ownership, categories, media, moderation, search
-- ---------------------------------------------------------------------
alter table public.market_listings add column if not exists moderated_at timestamptz;

create or replace function public.market_listings_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_admin boolean := public.is_lotus_admin(v_uid);
begin
  if tg_op = 'INSERT' then
    if v_uid is not null and not v_admin then
      if new.seller_id <> v_uid then raise exception 'You can only list items as yourself.' using errcode = '42501'; end if;
      perform public.lotus_rate_limit(
        (select count(*) from public.market_listings l where l.seller_id = v_uid and l.created_at > now() - interval '1 day'),
        20, 'listings per day');
      new.moderated_at := null;
    end if;
    new.created_at := now();
  else
    if new.seller_id is distinct from old.seller_id then
      raise exception 'The seller of a listing cannot change.' using errcode = '42501';
    end if;
    new.created_at := old.created_at;
    if v_uid is not null and not v_admin then
      new.moderated_at := old.moderated_at;
      if old.moderated_at is not null and new.status <> 'hidden' then
        raise exception 'A moderator hid this listing. Contact LOTUS support to restore it.' using errcode = '42501';
      end if;
    end if;
  end if;
  new.updated_at := now();
  if new.category_id is not null and (tg_op = 'INSERT' or new.category_id is distinct from old.category_id)
     and not exists (select 1 from public.market_categories c where c.id::text = new.category_id) then
    raise exception 'Please choose a category from the list.' using errcode = '23514';
  end if;
  if v_uid is not null and (tg_op = 'INSERT' or new.image_urls is distinct from old.image_urls)
     and not public.lotus_media_list_ok(new.image_urls, 'market-images', new.seller_id) then
    raise exception 'Listing photos must be uploaded through LOTUS.' using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists market_listings_guard on public.market_listings;
create trigger market_listings_guard before insert or update on public.market_listings
  for each row execute function public.market_listings_guard();
create index if not exists market_listings_seller_created on public.market_listings (seller_id, created_at desc);
create index if not exists market_listings_price on public.market_listings (status, price);

-- Fast "contains" search on titles, names and post text, when pg_trgm is available.
do $$ begin
  begin
    create extension if not exists pg_trgm with schema extensions;
  exception when others then
    raise warning 'pg_trgm is not available; search still works, without trigram indexes.';
  end;
  if exists (select 1 from pg_extension where extname = 'pg_trgm') then
    execute format('create index if not exists market_listings_title_trgm on public.market_listings using gin (title %I.gin_trgm_ops)',
      (select n.nspname from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'pg_trgm'));
    execute format('create index if not exists profiles_full_name_trgm on public.profiles using gin (full_name %I.gin_trgm_ops)',
      (select n.nspname from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'pg_trgm'));
    execute format('create index if not exists posts_content_trgm on public.posts using gin (content %I.gin_trgm_ops)',
      (select n.nspname from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'pg_trgm'));
  end if;
end $$;

drop policy if exists "market_listings: not blocked" on public.market_listings;
create policy "market_listings: not blocked" on public.market_listings as restrictive for select to authenticated
  using (seller_id = (select auth.uid()) or (select public.is_lotus_admin()) or not public.is_blocked_between(seller_id, (select auth.uid())));
drop policy if exists "market_saved: only visible listings" on public.market_saved;
create policy "market_saved: only visible listings" on public.market_saved as restrictive for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.market_listings l where l.id = market_saved.listing_id));

alter table public.market_categories enable row level security;
drop policy if exists "market_categories: read" on public.market_categories;
create policy "market_categories: read" on public.market_categories for select to authenticated using (true);
drop policy if exists "market_categories: admins write" on public.market_categories;
create policy "market_categories: admins write" on public.market_categories for all to authenticated
  using ((select public.is_lotus_admin())) with check ((select public.is_lotus_admin()));
drop policy if exists "market_categories: only admins write" on public.market_categories;
create policy "market_categories: only admins write" on public.market_categories as restrictive for insert to authenticated
  with check ((select public.is_lotus_admin()));
drop policy if exists "market_categories: only admins update" on public.market_categories;
create policy "market_categories: only admins update" on public.market_categories as restrictive for update to authenticated
  using ((select public.is_lotus_admin()));
drop policy if exists "market_categories: only admins delete" on public.market_categories;
create policy "market_categories: only admins delete" on public.market_categories as restrictive for delete to authenticated
  using ((select public.is_lotus_admin()));

-- ---------------------------------------------------------------------
-- 10. Announcements / advertisements (admin managed, scheduled)
-- ---------------------------------------------------------------------
alter table public.announcements add column if not exists body       text not null default '';
alter table public.announcements add column if not exists placement  text not null default 'right_rail';
alter table public.announcements add column if not exists kind       text not null default 'announcement';
alter table public.announcements add column if not exists pinned     boolean not null default false;
alter table public.announcements add column if not exists starts_at  timestamptz;
alter table public.announcements add column if not exists ends_at    timestamptz;
alter table public.announcements add column if not exists created_by uuid references auth.users (id) on delete set null default auth.uid();
alter table public.announcements add column if not exists updated_at timestamptz not null default now();
select public.lotus_add_check('public.announcements', 'announcements_placement_allowed', $c$placement in ('right_rail')$c$);
select public.lotus_add_check('public.announcements', 'announcements_kind_allowed', $c$kind in ('announcement', 'advertisement')$c$);
select public.lotus_add_check('public.announcements', 'announcements_schedule', $c$ends_at is null or starts_at is null or ends_at > starts_at$c$);
select public.lotus_add_check('public.announcements', 'announcements_safe_links', $c$public.lotus_safe_url(link_url) and public.lotus_safe_url(image_url)$c$);
create index if not exists announcements_live on public.announcements (placement, active, pinned desc, created_at desc);

create or replace function public.announcements_touch()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.title := btrim(new.title);
  if char_length(new.title) not between 1 and 140 then
    raise exception 'Titles are 1 to 140 characters.' using errcode = '23514';
  end if;
  if char_length(new.body) > 1000 then
    raise exception 'The text can be at most 1,000 characters.' using errcode = '23514';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists announcements_touch on public.announcements;
create trigger announcements_touch before insert or update on public.announcements
  for each row execute function public.announcements_touch();

alter table public.announcements enable row level security;
drop policy if exists "announcements: live ones" on public.announcements;
create policy "announcements: live ones" on public.announcements for select to authenticated using (true);
drop policy if exists "announcements: admins write" on public.announcements;
create policy "announcements: admins write" on public.announcements for all to authenticated
  using ((select public.is_lotus_admin())) with check ((select public.is_lotus_admin()));
drop policy if exists "announcements: members see live only" on public.announcements;
create policy "announcements: members see live only" on public.announcements as restrictive for select to authenticated
  using (
    (select public.is_lotus_admin())
    or (active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now()))
  );
drop policy if exists "announcements: only admins insert" on public.announcements;
create policy "announcements: only admins insert" on public.announcements as restrictive for insert to authenticated
  with check ((select public.is_lotus_admin()));
drop policy if exists "announcements: only admins update" on public.announcements;
create policy "announcements: only admins update" on public.announcements as restrictive for update to authenticated
  using ((select public.is_lotus_admin()));
drop policy if exists "announcements: only admins delete" on public.announcements;
create policy "announcements: only admins delete" on public.announcements as restrictive for delete to authenticated
  using ((select public.is_lotus_admin()));

-- The one announcement for a slot right now: pinned first, then newest.
create or replace function public.current_announcement(p_placement text default 'right_rail')
returns setof public.announcements language sql stable security invoker set search_path = '' as $$
  select a.* from public.announcements a
  where a.placement = p_placement and a.active
    and (a.starts_at is null or a.starts_at <= now()) and (a.ends_at is null or a.ends_at > now())
  order by a.pinned desc, a.created_at desc
  limit 1;
$$;

-- ---------------------------------------------------------------------
-- 11. Reels: media check, moderation, rate limit
-- ---------------------------------------------------------------------
alter table public.reels add column if not exists hidden_at timestamptz;
alter table public.reels add column if not exists hidden_by uuid references auth.users (id) on delete set null;

create or replace function public.reels_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_admin boolean := public.is_lotus_admin(v_uid);
begin
  if tg_op = 'INSERT' then
    if v_uid is not null and not v_admin then
      perform public.lotus_rate_limit(
        (select count(*) from public.reels r where r.author_id = v_uid and r.created_at > now() - interval '1 day'),
        10, 'reels per day');
      new.hidden_at := null; new.hidden_by := null;
    end if;
    new.created_at := now();
    if v_uid is not null and not public.lotus_media_ok(new.video_url, 'reels', new.author_id) then
      raise exception 'Videos must be uploaded through LOTUS.' using errcode = '23514';
    end if;
  else
    if new.author_id is distinct from old.author_id or new.video_url is distinct from old.video_url then
      raise exception 'Only the caption of a reel can be edited.' using errcode = '42501';
    end if;
    new.created_at := old.created_at;
    if v_uid is not null and not v_admin then new.hidden_at := old.hidden_at; new.hidden_by := old.hidden_by; end if;
  end if;
  return new;
end $$;
drop trigger if exists reels_guard on public.reels;
create trigger reels_guard before insert or update on public.reels
  for each row execute function public.reels_guard();
create index if not exists reels_author_created on public.reels (author_id, created_at desc);

drop policy if exists "reels: visible" on public.reels;
create policy "reels: visible" on public.reels as restrictive for select to authenticated
  using (
    author_id = (select auth.uid()) or (select public.is_lotus_admin())
    or (hidden_at is null and not public.is_blocked_between(author_id, (select auth.uid())))
  );
drop policy if exists "reels: author edits caption" on public.reels;
create policy "reels: author edits caption" on public.reels for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
drop policy if exists "reel_likes: visible reels only" on public.reel_likes;
create policy "reel_likes: visible reels only" on public.reel_likes as restrictive for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.reels r where r.id = reel_likes.reel_id));

-- ---------------------------------------------------------------------
-- 12. Messenger: private attachments, blocks, privacy, rate limit, realtime
-- ---------------------------------------------------------------------
create or replace function public.messages_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_uid  uuid := auth.uid();
  v_path text;
begin
  if v_uid is not null then
    if new.sender_id <> v_uid then raise exception 'You can only send messages as yourself.' using errcode = '42501'; end if;
    perform public.lotus_rate_limit(
      (select count(*) from public.messages m where m.sender_id = v_uid and m.created_at > now() - interval '1 minute'),
      30, 'messages per minute');
    if exists (
      select 1 from public.conversation_members cm
      where cm.conversation_id = new.conversation_id and cm.user_id <> v_uid
        and public.is_blocked_between(cm.user_id, v_uid)) then
      raise exception 'You cannot message this member.' using errcode = '42501';
    end if;
  end if;
  new.body := coalesce(new.body, '');
  new.created_at := now();
  if new.image_url is not null and new.image_url <> '' then
    -- New attachments: a private object path "message-attachments/<conversation>/<sender>/<file>".
    if new.image_url like 'message-attachments/%' then
      v_path := substr(new.image_url, char_length('message-attachments/') + 1);
      if split_part(v_path, '/', 1) <> new.conversation_id::text or split_part(v_path, '/', 2) <> new.sender_id::text
         or v_path ~ '(^|/)\.\.(/|$)'
         or not exists (select 1 from storage.objects o where o.bucket_id = 'message-attachments' and o.name = v_path) then
        raise exception 'Attachments must be uploaded through LOTUS.' using errcode = '23514';
      end if;
    elsif v_uid is not null and not public.lotus_media_ok(new.image_url, 'post-images', new.sender_id) then
      raise exception 'Attachments must be uploaded through LOTUS.' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists messages_guard on public.messages;
create trigger messages_guard before insert on public.messages
  for each row execute function public.messages_guard();
create index if not exists messages_sender_created on public.messages (sender_id, created_at desc);
revoke update on public.messages from authenticated;

-- Replaces the Messenger version: also respects blocks and "who can message me".
create or replace function public.start_direct_conversation(other uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me   uuid := auth.uid();
  conv uuid;
  v_allow text;
begin
  if me is null then raise exception 'Please log in again.' using errcode = '42501'; end if;
  if other is null or other = me then raise exception 'Choose someone else to message.' using errcode = '22023'; end if;
  if not exists (select 1 from public.profiles p where p.id = other) then
    raise exception 'That member does not exist.' using errcode = 'P0002';
  end if;
  if public.is_blocked_between(me, other) then
    raise exception 'You cannot message this member.' using errcode = '42501';
  end if;

  select a.conversation_id into conv
  from public.conversation_members a
  join public.conversation_members b on b.conversation_id = a.conversation_id and b.user_id = other
  where a.user_id = me
    and (select count(*) from public.conversation_members c where c.conversation_id = a.conversation_id) = 2
  limit 1;

  if conv is null then
    select s.allow_messages_from into v_allow from public.user_settings s where s.user_id = other;
    if coalesce(v_allow, 'everyone') = 'friends' and not public.are_friends(me, other) and not public.is_lotus_admin(me) then
      raise exception 'This member only accepts messages from friends.' using errcode = '42501';
    end if;
    perform pg_advisory_xact_lock(hashtextextended('dm:' || least(me, other)::text || ':' || greatest(me, other)::text, 0));
    -- Check again under the lock so two quick taps never create two conversations.
    select a.conversation_id into conv
    from public.conversation_members a
    join public.conversation_members b on b.conversation_id = a.conversation_id and b.user_id = other
    where a.user_id = me
      and (select count(*) from public.conversation_members c where c.conversation_id = a.conversation_id) = 2
    limit 1;
    if conv is null then
      insert into public.conversations default values returning id into conv;
      insert into public.conversation_members (conversation_id, user_id) values (conv, me), (conv, other);
    end if;
  end if;
  return conv;
end $$;

-- Realtime: deliver new messages and notifications (RLS still decides who receives them).
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['messages', 'notifications'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 13. Notifications: types, links, preferences, safe updates
-- ---------------------------------------------------------------------
alter table public.notifications add column if not exists type text not null default 'system';
alter table public.notifications add column if not exists link text;
select public.lotus_add_check('public.notifications', 'notifications_link_local', $c$link is null or link ~ '^/[^/\\]'$c$);
create index if not exists notifications_user_created on public.notifications (user_id, created_at desc, id desc);
create index if not exists notifications_user_unread on public.notifications (user_id) where not read;

create or replace function public.notifications_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.is_lotus_admin(auth.uid()) then
    if new.user_id is distinct from old.user_id or new.actor_id is distinct from old.actor_id
       or new.text is distinct from old.text or new.post_id is distinct from old.post_id
       or new.type is distinct from old.type or new.link is distinct from old.link
       or new.created_at is distinct from old.created_at then
      raise exception 'Only the read state of a notification can change.' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists notifications_guard on public.notifications;
create trigger notifications_guard before update on public.notifications
  for each row execute function public.notifications_guard();

alter table public.notifications enable row level security;
drop policy if exists "notifications: own read" on public.notifications;
create policy "notifications: own read" on public.notifications for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "notifications: own delete" on public.notifications;
create policy "notifications: own delete" on public.notifications for delete to authenticated using (user_id = (select auth.uid()));
drop policy if exists "notifications: recipient only" on public.notifications;
create policy "notifications: recipient only" on public.notifications as restrictive for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists "notifications: recipient updates" on public.notifications;
create policy "notifications: recipient updates" on public.notifications as restrictive for update to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists "notifications: recipient deletes" on public.notifications;
create policy "notifications: recipient deletes" on public.notifications as restrictive for delete to authenticated
  using (user_id = (select auth.uid()));
-- Members cannot write notifications as someone else; system ones are written by database functions.
drop policy if exists "notifications: no spoofed actor" on public.notifications;
create policy "notifications: no spoofed actor" on public.notifications as restrictive for insert to authenticated
  with check (actor_id = (select auth.uid()) and user_id <> (select auth.uid()));

create or replace function public.lotus_notify(p_user uuid, p_actor uuid, p_type text, p_text text, p_post uuid default null, p_link text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null or p_user = p_actor then return; end if;
  if p_actor is not null and public.is_blocked_between(p_user, p_actor) then return; end if;
  if not public.lotus_wants(p_user, p_type) then return; end if;
  insert into public.notifications (user_id, actor_id, text, post_id, type, link)
  values (p_user, p_actor, left(p_text, 500), p_post, p_type, p_link);
end $$;
revoke all on function public.lotus_notify(uuid, uuid, text, text, uuid, text) from public, anon, authenticated;

create or replace function public.lotus_notify_comment()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_owner uuid; v_parent_author uuid;
begin
  select p.author_id into v_owner from public.posts p where p.id = new.post_id;
  if new.parent_id is not null then
    select c.author_id into v_parent_author from public.post_comments c where c.id = new.parent_id;
    perform public.lotus_notify(v_parent_author, new.author_id, 'reply', 'replied to your comment.', new.post_id);
  end if;
  if v_owner is distinct from v_parent_author then
    perform public.lotus_notify(v_owner, new.author_id, 'comment', 'commented on your post.', new.post_id);
  end if;
  return new;
end $$;

create or replace function public.lotus_notify_reaction()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_owner uuid;
begin
  select p.author_id into v_owner from public.posts p where p.id = new.post_id;
  -- At most one reaction notification per member and post a day.
  if exists (select 1 from public.notifications n where n.user_id = v_owner and n.actor_id = new.user_id
             and n.post_id = new.post_id and n.type = 'reaction' and n.created_at > now() - interval '1 day') then
    return new;
  end if;
  perform public.lotus_notify(v_owner, new.user_id, 'reaction',
    case when new.type = 'namaste' then 'offered Namaste 🙏 on your post.' else 'reacted to your post.' end, new.post_id);
  return new;
end $$;

create or replace function public.lotus_notify_share()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.lotus_notify((select p.author_id from public.posts p where p.id = new.post_id), new.user_id,
    'share', 'shared your post.', new.post_id);
  return new;
end $$;

create or replace function public.lotus_notify_friendship()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_username text;
begin
  if tg_op = 'INSERT' then
    select p.username into v_username from public.profiles p where p.id = new.requester_id;
    perform public.lotus_notify(new.addressee_id, new.requester_id, 'friend_request', 'sent you a friend request.',
      null, case when v_username ~ '^[A-Za-z0-9._]+$' then '/profile/' || v_username end);
  elsif new.accepted and not old.accepted then
    select p.username into v_username from public.profiles p where p.id = new.addressee_id;
    perform public.lotus_notify(new.requester_id, new.addressee_id, 'friend_accept', 'accepted your friend request.',
      null, case when v_username ~ '^[A-Za-z0-9._]+$' then '/profile/' || v_username end);
  end if;
  return new;
end $$;

-- Create the notification triggers only where your original schema does not
-- already notify (so members never get two notifications for one action).
do $$
declare
  r record;
  v_has boolean;
begin
  for r in select * from (values
    ('post_comments',  'lotus_notify_comment',    'after insert'),
    ('post_reactions', 'lotus_notify_reaction',   'after insert'),
    ('post_shares',    'lotus_notify_share',      'after insert'),
    ('friendships',    'lotus_notify_friendship', 'after insert or update of accepted')
  ) as t(tbl, fn, evt) loop
    select exists (
      select 1 from pg_trigger tg join pg_proc p on p.oid = tg.tgfoid
      where tg.tgrelid = format('public.%I', r.tbl)::regclass and not tg.tgisinternal
        and p.proname not like 'lotus_notify%' and p.prosrc ilike '%notifications%'
    ) into v_has;
    execute format('drop trigger if exists %I on public.%I', r.fn, r.tbl);
    if v_has then
      raise warning 'public.% already creates notifications; LOTUS trigger % not added.', r.tbl, r.fn;
    else
      execute format('create trigger %I %s on public.%I for each row execute function public.%I()', r.fn, r.evt, r.tbl, r.fn);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 14. Daily activity (Chant, Read, Seva), skills, certificates, courses,
--     badges, feedback
-- ---------------------------------------------------------------------
create or replace function public.daily_activity_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null then
    if new.user_id <> auth.uid() then raise exception 'You can only record your own practice.' using errcode = '42501'; end if;
    if new.day > current_date + 1 or new.day < current_date - 30 then
      raise exception 'Practice can be recorded for the last 30 days only.' using errcode = '23514';
    end if;
  end if;
  if new.chant_rounds not between 0 and 192 or new.read_chapters not between 0 and 100 or new.seva_done not between 0 and 50 then
    raise exception 'Those numbers are outside the allowed range.' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and (new.user_id is distinct from old.user_id) then
    raise exception 'A practice record cannot move to another member.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists daily_activity_guard on public.daily_activity;
create trigger daily_activity_guard before insert or update on public.daily_activity
  for each row execute function public.daily_activity_guard();
create index if not exists daily_activity_user_day on public.daily_activity (user_id, day desc);

alter table public.daily_activity enable row level security;
drop policy if exists "daily_activity: own" on public.daily_activity;
create policy "daily_activity: own" on public.daily_activity for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "daily_activity: private to owner" on public.daily_activity;
create policy "daily_activity: private to owner" on public.daily_activity as restrictive for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Skills and certificates: public on the profile, written only by their owner.
create or replace function public.skills_certs_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.user_id is distinct from old.user_id then
    raise exception 'This item cannot move to another member.' using errcode = '42501';
  end if;
  if auth.uid() is not null and new.user_id <> auth.uid() then
    raise exception 'You can only edit your own profile.' using errcode = '42501';
  end if;
  if new.level not in ('Learning', 'Beginner', 'Intermediate', 'Advanced') then
    raise exception 'Please choose a level from the list.' using errcode = '23514';
  end if;
  if tg_table_name = 'skills' then
    if char_length(btrim(new.name)) not between 1 and 60 then
      raise exception 'Skill names are 1 to 60 characters.' using errcode = '23514';
    end if;
    if (to_jsonb(new) ->> 'icon') not in ('computer', 'communication', 'leadership', 'teamwork', 'problem', 'design', 'data', 'other') then
      raise exception 'Please choose an icon from the list.' using errcode = '23514';
    end if;
  else
    if char_length(btrim(to_jsonb(new) ->> 'title')) not between 1 and 120 or char_length(coalesce(to_jsonb(new) ->> 'issuer', '')) > 120 then
      raise exception 'Certificate titles are 1 to 120 characters, issuers up to 120.' using errcode = '23514';
    end if;
    if (to_jsonb(new) ->> 'status') not in ('Completed', 'In progress') then
      raise exception 'Please choose a status from the list.' using errcode = '23514';
    end if;
    if auth.uid() is not null and (tg_op = 'INSERT' or (to_jsonb(new) ->> 'image_url') is distinct from (to_jsonb(old) ->> 'image_url'))
       and not public.lotus_media_ok(to_jsonb(new) ->> 'image_url', 'certificates', new.user_id) then
      raise exception 'Certificate images must be uploaded through LOTUS.' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists skills_guard on public.skills;
create trigger skills_guard before insert or update on public.skills
  for each row execute function public.skills_certs_guard();
drop trigger if exists certificates_guard on public.certificates;
create trigger certificates_guard before insert or update on public.certificates
  for each row execute function public.skills_certs_guard();

do $$
declare t text;
begin
  foreach t in array array['skills', 'certificates'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%s: read" on public.%I', t, t);
    execute format('create policy "%s: read" on public.%I for select to authenticated using (true)', t, t);
    execute format('drop policy if exists "%s: own write" on public.%I', t, t);
    execute format('create policy "%s: own write" on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t, t);
    execute format('drop policy if exists "%s: owner inserts" on public.%I', t, t);
    execute format('create policy "%s: owner inserts" on public.%I as restrictive for insert to authenticated with check (user_id = (select auth.uid()))', t, t);
    execute format('drop policy if exists "%s: owner updates" on public.%I', t, t);
    execute format('create policy "%s: owner updates" on public.%I as restrictive for update to authenticated using (user_id = (select auth.uid()))', t, t);
    execute format('drop policy if exists "%s: owner deletes" on public.%I', t, t);
    execute format('create policy "%s: owner deletes" on public.%I as restrictive for delete to authenticated using (user_id = (select auth.uid()))', t, t);
    execute format('create index if not exists %I on public.%I (user_id)', t || '_user', t);
  end loop;

  -- Courses and badges are awarded by LOTUS, not typed in by members.
  foreach t in array array['user_courses', 'user_badges'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%s: read" on public.%I', t, t);
    execute format('create policy "%s: read" on public.%I for select to authenticated using (true)', t, t);
    execute format('drop policy if exists "%s: admins write" on public.%I', t, t);
    execute format('create policy "%s: admins write" on public.%I for all to authenticated using ((select public.is_lotus_admin())) with check ((select public.is_lotus_admin()))', t, t);
    execute format('drop policy if exists "%s: only admins insert" on public.%I', t, t);
    execute format('create policy "%s: only admins insert" on public.%I as restrictive for insert to authenticated with check ((select public.is_lotus_admin()))', t, t);
    execute format('drop policy if exists "%s: only admins update" on public.%I', t, t);
    execute format('create policy "%s: only admins update" on public.%I as restrictive for update to authenticated using ((select public.is_lotus_admin()))', t, t);
    execute format('drop policy if exists "%s: only admins delete" on public.%I', t, t);
    execute format('create policy "%s: only admins delete" on public.%I as restrictive for delete to authenticated using ((select public.is_lotus_admin()))', t, t);
    execute format('create index if not exists %I on public.%I (user_id)', t || '_user', t);
  end loop;
end $$;
select public.lotus_add_check('public.user_courses', 'user_courses_progress_range', $c$progress between 0 and 100$c$);

-- Feedback: members send and read their own; admins read all.
alter table public.feedback add column if not exists created_at timestamptz not null default now();
select public.lotus_add_check('public.feedback', 'feedback_category_allowed', $c$category in ('idea', 'problem', 'praise', 'other')$c$);
select public.lotus_add_check('public.feedback', 'feedback_rating_range', $c$rating is null or rating between 1 and 5$c$);
select public.lotus_add_check('public.feedback', 'feedback_message_length', $c$char_length(btrim(message)) between 1 and 2000$c$);
create or replace function public.feedback_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null then
    if new.user_id is distinct from auth.uid() then raise exception 'Feedback is sent as yourself.' using errcode = '42501'; end if;
    perform public.lotus_rate_limit(
      (select count(*) from public.feedback f where f.user_id = auth.uid() and f.created_at > now() - interval '1 day'),
      10, 'feedback messages per day');
  end if;
  new.created_at := now();
  return new;
end $$;
drop trigger if exists feedback_guard on public.feedback;
create trigger feedback_guard before insert on public.feedback
  for each row execute function public.feedback_guard();
create index if not exists feedback_user_created on public.feedback (user_id, created_at desc);
create index if not exists feedback_created on public.feedback (created_at desc);

alter table public.feedback enable row level security;
drop policy if exists "feedback: send own" on public.feedback;
create policy "feedback: send own" on public.feedback for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "feedback: own or admin read" on public.feedback;
create policy "feedback: own or admin read" on public.feedback for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_lotus_admin()));
drop policy if exists "feedback: private" on public.feedback;
create policy "feedback: private" on public.feedback as restrictive for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_lotus_admin()));
revoke update, delete on public.feedback from authenticated;

-- ---------------------------------------------------------------------
-- 15. Reports, moderation and the admin audit log
-- ---------------------------------------------------------------------
create table if not exists public.admin_audit_log (
  id          bigint generated always as identity primary key,
  actor_id    uuid references auth.users (id) on delete set null,
  action      text not null,
  target_type text not null,
  target_id   text,
  details     jsonb not null default '{}',
  created_at  timestamptz not null default now()
);
create index if not exists admin_audit_log_created on public.admin_audit_log (created_at desc, id desc);
create index if not exists admin_audit_log_target on public.admin_audit_log (target_type, target_id);
alter table public.admin_audit_log enable row level security;
drop policy if exists "admin_audit_log: admins read" on public.admin_audit_log;
create policy "admin_audit_log: admins read" on public.admin_audit_log for select to authenticated
  using ((select public.is_lotus_admin()));
revoke insert, update, delete on public.admin_audit_log from anon, authenticated;

create or replace function public.lotus_audit(p_action text, p_target_type text, p_target_id text, p_details jsonb default '{}')
returns void language sql security definer set search_path = '' as $$
  insert into public.admin_audit_log (actor_id, action, target_type, target_id, details)
  values (auth.uid(), p_action, p_target_type, p_target_id, coalesce(p_details, '{}'::jsonb));
$$;
revoke all on function public.lotus_audit(text, text, text, jsonb) from public, anon, authenticated;

-- Logs every change to admin-managed tables, and admin deletions of members' content.
-- TG_ARGV[0] = target type, TG_ARGV[1] = owner column (optional: only log when someone
-- other than the owner deletes).
create or replace function public.lotus_audit_trigger()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_row   jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_owner text := case when tg_nargs > 1 then v_row ->> tg_argv[1] end;
begin
  if tg_nargs > 1 then
    if auth.uid() is null or v_owner = auth.uid()::text then return null; end if;
  end if;
  perform public.lotus_audit(lower(tg_op) || '.' || tg_argv[0], tg_argv[0], v_row ->> 'id',
    case when tg_op = 'UPDATE' then jsonb_build_object('before', to_jsonb(old), 'after', to_jsonb(new))
         else jsonb_build_object('row', v_row) end);
  return null;
end $$;

do $$
declare r record;
begin
  for r in select * from (values
    ('communities', 'community', null),
    ('events', 'event', null),
    ('announcements', 'announcement', null),
    ('market_categories', 'market_category', null),
    ('user_badges', 'badge', null),
    ('user_courses', 'course', null),
    ('admin_users', 'admin_user', null),
    ('posts', 'post', 'author_id'),
    ('post_comments', 'comment', 'author_id'),
    ('stories', 'story', 'user_id'),
    ('reels', 'reel', 'author_id'),
    ('market_listings', 'listing', 'seller_id'),
    ('community_posts', 'community_post', 'author_id')
  ) as t(tbl, kind, owner_col) loop
    execute format('drop trigger if exists lotus_audit on public.%I', r.tbl);
    if r.owner_col is null then
      execute format('create trigger lotus_audit after insert or update or delete on public.%I for each row execute function public.lotus_audit_trigger(%L)', r.tbl, r.kind);
    else
      execute format('create trigger lotus_audit after delete on public.%I for each row execute function public.lotus_audit_trigger(%L, %L)', r.tbl, r.kind, r.owner_col);
    end if;
  end loop;
end $$;

-- Creator application decisions are audited too.
create or replace function public.lotus_audit_creator_review()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    perform public.lotus_audit('creator_application.' || new.status, 'creator_application', new.id::text,
      jsonb_build_object('user_id', new.user_id, 'from', old.status, 'to', new.status, 'reason', new.rejection_reason));
  end if;
  return null;
end $$;
drop trigger if exists lotus_audit on public.creator_applications;
create trigger lotus_audit after update on public.creator_applications
  for each row execute function public.lotus_audit_creator_review();

create table if not exists public.content_reports (
  id           uuid primary key default gen_random_uuid(),
  reporter_id  uuid not null references public.profiles (id) on delete cascade,
  target_type  text not null check (target_type in ('post', 'comment', 'story', 'reel', 'listing', 'community_post', 'community', 'message', 'profile')),
  target_id    text not null check (char_length(target_id) between 1 and 64),
  reason       text not null check (reason in ('spam', 'harassment', 'hate', 'violence', 'nudity', 'misinformation', 'scam', 'copyright', 'other')),
  details      text not null default '' check (char_length(details) <= 1000),
  -- What the reported item said when it was reported, so moderators can judge it
  -- (and so a later edit cannot hide what was reported).
  snapshot     jsonb not null default '{}',
  status       text not null default 'open' check (status in ('open', 'reviewing', 'actioned', 'dismissed')),
  resolution   text check (resolution is null or char_length(resolution) <= 1000),
  reviewed_by  uuid references auth.users (id) on delete set null,
  reviewed_at  timestamptz,
  created_at   timestamptz not null default now()
);
create unique index if not exists content_reports_one_open
  on public.content_reports (reporter_id, target_type, target_id) where status in ('open', 'reviewing');
create index if not exists content_reports_status_created on public.content_reports (status, created_at desc);
create index if not exists content_reports_reporter on public.content_reports (reporter_id, created_at desc);

-- Runs as the reporter (security invoker): a member can only report something
-- they are allowed to see, so the snapshot never leaks hidden content.
create or replace function public.content_reports_before_insert()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  v_table text;
  v_row   jsonb;
begin
  if auth.uid() is not null then
    if new.reporter_id <> auth.uid() then raise exception 'Reports are sent as yourself.' using errcode = '42501'; end if;
    perform public.lotus_rate_limit(
      (select count(*) from public.content_reports r where r.reporter_id = auth.uid() and r.created_at > now() - interval '1 day'),
      20, 'reports per day');
  end if;
  v_table := case new.target_type
    when 'post' then 'posts' when 'comment' then 'post_comments' when 'story' then 'stories'
    when 'reel' then 'reels' when 'listing' then 'market_listings' when 'community_post' then 'community_posts'
    when 'community' then 'communities' when 'message' then 'messages' when 'profile' then 'profiles' end;
  execute format('select to_jsonb(t) from public.%I t where t.id::text = $1', v_table) into v_row using new.target_id;
  if v_row is null then
    raise exception 'That item is no longer available.' using errcode = 'P0002';
  end if;
  new.snapshot := jsonb_strip_nulls(jsonb_build_object(
    'author_id', coalesce(v_row ->> 'author_id', v_row ->> 'user_id', v_row ->> 'seller_id', v_row ->> 'sender_id', v_row ->> 'id'),
    'text', left(coalesce(v_row ->> 'content', v_row ->> 'body', v_row ->> 'caption', v_row ->> 'title', v_row ->> 'name', v_row ->> 'bio'), 2000),
    'media', coalesce(v_row -> 'image_urls', v_row -> 'image_url', v_row -> 'video_url', v_row -> 'avatar_url'),
    'username', v_row ->> 'username'));
  new.status := 'open';
  new.resolution := null;
  new.reviewed_by := null;
  new.reviewed_at := null;
  new.created_at := now();
  return new;
end $$;
drop trigger if exists content_reports_before_insert on public.content_reports;
create trigger content_reports_before_insert before insert on public.content_reports
  for each row execute function public.content_reports_before_insert();

alter table public.content_reports enable row level security;
drop policy if exists "content_reports: reporter or admin reads" on public.content_reports;
create policy "content_reports: reporter or admin reads" on public.content_reports for select to authenticated
  using (reporter_id = (select auth.uid()) or (select public.is_lotus_admin()));
drop policy if exists "content_reports: report as self" on public.content_reports;
create policy "content_reports: report as self" on public.content_reports for insert to authenticated
  with check (reporter_id = (select auth.uid()));
revoke update, delete on public.content_reports from authenticated;

-- Admin moderation: hide, unhide or delete one item. Always audited.
create or replace function public.moderate_content(p_type text, p_id text, p_action text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_table text;
  v_n     int;
begin
  if not public.is_lotus_admin(v_uid) then
    raise exception 'Only LOTUS administrators can moderate content.' using errcode = '42501';
  end if;
  v_table := case p_type
    when 'post' then 'posts' when 'comment' then 'post_comments' when 'story' then 'stories'
    when 'reel' then 'reels' when 'listing' then 'market_listings' when 'community_post' then 'community_posts'
    when 'community' then 'communities' when 'message' then 'messages' end;
  if v_table is null then raise exception 'This kind of item cannot be moderated here.' using errcode = '22023'; end if;
  if p_action = 'delete' then
    execute format('delete from public.%I where id::text = $1', v_table) using p_id;
  elsif p_action in ('hide', 'unhide') then
    if p_type = 'listing' then
      execute 'update public.market_listings set status = case when $2 then ''hidden'' else ''active'' end,
               moderated_at = case when $2 then now() end where id::text = $1' using p_id, p_action = 'hide';
    elsif p_type in ('post', 'comment', 'reel', 'community_post') then
      execute format('update public.%I set hidden_at = case when $2 then now() end, hidden_by = case when $2 then $3 end where id::text = $1', v_table)
        using p_id, p_action = 'hide', v_uid;
    else
      raise exception 'This kind of item can only be deleted.' using errcode = '22023';
    end if;
  else
    raise exception 'Unknown moderation action.' using errcode = '22023';
  end if;
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'That item is no longer available.' using errcode = 'P0002'; end if;
  perform public.lotus_audit('moderation.' || p_action, p_type, p_id, jsonb_build_object('note', p_note));
end $$;

create or replace function public.resolve_report(p_report uuid, p_status text, p_action text default 'none', p_note text default null)
returns public.content_reports language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_row public.content_reports;
begin
  if not public.is_lotus_admin(v_uid) then
    raise exception 'Only LOTUS administrators can review reports.' using errcode = '42501';
  end if;
  if p_status not in ('open', 'reviewing', 'actioned', 'dismissed') then
    raise exception 'Unknown report status.' using errcode = '22023';
  end if;
  select * into v_row from public.content_reports where id = p_report for update;
  if not found then raise exception 'Report not found.' using errcode = 'P0002'; end if;
  if coalesce(p_action, 'none') <> 'none' then
    perform public.moderate_content(v_row.target_type, v_row.target_id, p_action, p_note);
  end if;
  update public.content_reports
     set status = p_status,
         resolution = nullif(left(btrim(coalesce(p_note, '')), 1000), ''),
         reviewed_by = case when p_status = 'open' then null else v_uid end,
         reviewed_at = case when p_status = 'open' then null else now() end
   where id = p_report
  returning * into v_row;
  perform public.lotus_audit('report.' || p_status, 'report', p_report::text,
    jsonb_build_object('action', coalesce(p_action, 'none'), 'note', p_note, 'target_type', v_row.target_type, 'target_id', v_row.target_id));
  if p_status in ('actioned', 'dismissed') then
    perform public.lotus_notify(v_row.reporter_id, null, 'moderation',
      case when p_status = 'actioned' then 'reviewed your report and took action. Thank you for keeping LOTUS safe. 🙏'
           else 'reviewed your report and found no rule was broken. Thank you for letting us know.' end);
  end if;
  return v_row;
end $$;

-- ---------------------------------------------------------------------
-- 16. Storage: buckets, limits, folder ownership, private attachments
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars',             'avatars',             true,  5242880,  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
  ('covers',              'covers',              true,  8388608,  array['image/jpeg', 'image/png', 'image/webp']),
  ('post-images',         'post-images',         true,  8388608,  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
  ('stories',             'stories',             true,  8388608,  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
  ('certificates',        'certificates',        true,  8388608,  array['image/jpeg', 'image/png', 'image/webp']),
  ('market-images',       'market-images',       true,  8388608,  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
  ('reels',               'reels',               true,  52428800, array['video/mp4', 'video/webm', 'video/quicktime']),
  ('message-attachments', 'message-attachments', false, 8388608,  array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update
  set file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
-- message-attachments must be private even if it existed before.
update storage.buckets set public = false where id = 'message-attachments';

-- Uploads: members write only inside their own folder, with an allowed extension.
-- (The bucket settings above enforce the size and the real content type.)
drop policy if exists "lotus storage: members upload" on storage.objects;
create policy "lotus storage: members upload" on storage.objects for insert to authenticated
  with check (bucket_id in ('avatars', 'covers', 'post-images', 'stories', 'certificates', 'market-images', 'reels', 'message-attachments'));
drop policy if exists "lotus storage: own folder and type" on storage.objects;
create policy "lotus storage: own folder and type" on storage.objects as restrictive for insert to authenticated
  with check (
    bucket_id not in ('avatars', 'covers', 'post-images', 'stories', 'certificates', 'market-images', 'reels', 'message-attachments')
    or (
      case
        when bucket_id = 'message-attachments' then
          (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
          and (storage.foldername(name))[2] = (select auth.uid())::text
          and public.is_conversation_member(((storage.foldername(name))[1])::uuid)
        else (storage.foldername(name))[1] = (select auth.uid())::text
      end
      and name !~ '(^|/)\.\.(/|$)'
      and lower(storage.extension(name)) = any (
        case when bucket_id = 'reels' then array['mp4', 'webm', 'mov']
             else array['jpg', 'jpeg', 'png', 'webp', 'gif'] end)
    )
  );
drop policy if exists "lotus storage: own files change" on storage.objects;
create policy "lotus storage: own files change" on storage.objects as restrictive for update to authenticated
  using (
    bucket_id not in ('avatars', 'covers', 'post-images', 'stories', 'certificates', 'market-images', 'reels', 'message-attachments')
    or (case when bucket_id = 'message-attachments' then (storage.foldername(name))[2] else (storage.foldername(name))[1] end) = (select auth.uid())::text
  );
drop policy if exists "lotus storage: delete own files" on storage.objects;
create policy "lotus storage: delete own files" on storage.objects for delete to authenticated
  using (
    bucket_id in ('avatars', 'covers', 'post-images', 'stories', 'certificates', 'market-images', 'reels')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
drop policy if exists "lotus storage: own files delete" on storage.objects;
create policy "lotus storage: own files delete" on storage.objects as restrictive for delete to authenticated
  using (
    bucket_id not in ('avatars', 'covers', 'post-images', 'stories', 'certificates', 'market-images', 'reels', 'message-attachments')
    or (case when bucket_id = 'message-attachments' then (storage.foldername(name))[2] else (storage.foldername(name))[1] end) = (select auth.uid())::text
  );
-- Private attachments: only the people in the conversation can read them (signed URLs).
drop policy if exists "lotus storage: conversation members read attachments" on storage.objects;
create policy "lotus storage: conversation members read attachments" on storage.objects for select to authenticated
  using (
    bucket_id = 'message-attachments'
    and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    and public.is_conversation_member(((storage.foldername(name))[1])::uuid)
  );
drop policy if exists "lotus storage: attachments stay private" on storage.objects;
create policy "lotus storage: attachments stay private" on storage.objects as restrictive for select to authenticated
  using (
    bucket_id <> 'message-attachments'
    or ((storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
        and public.is_conversation_member(((storage.foldername(name))[1])::uuid))
  );
drop policy if exists "lotus storage: public buckets list" on storage.objects;
create policy "lotus storage: public buckets list" on storage.objects for select to authenticated
  using (bucket_id in ('avatars', 'covers', 'post-images', 'stories', 'certificates', 'market-images', 'reels')
         and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------------------------------------------------------------------
-- 17. Cleanup jobs (run by the server cron route with the service role)
-- ---------------------------------------------------------------------
-- Deletes stories that expired more than p_grace ago; returns their storage paths
-- so the caller can remove the files through the Storage API.
create or replace function public.purge_expired_stories(p_grace interval default '1 hour', p_limit int default 500)
returns table (bucket text, path text) language plpgsql security definer set search_path = '' as $$
begin
  return query
  with gone as (
    delete from public.stories s
    where s.id in (select s2.id from public.stories s2 where s2.expires_at < now() - p_grace order by s2.expires_at limit greatest(p_limit, 1))
    returning s.image_url
  )
  select 'stories'::text, substring(g.image_url from '/storage/v1/object/public/stories/([^?#]+)$')
  from gone g
  where g.image_url ~ '/storage/v1/object/public/stories/';
end $$;

-- Files older than p_older_than that no row points to any more.
create or replace function public.list_orphaned_media(p_bucket text, p_older_than interval default '1 day', p_limit int default 200)
returns table (path text) language plpgsql stable security definer set search_path = '' as $$
begin
  if p_bucket not in ('avatars', 'covers', 'post-images', 'stories', 'certificates', 'market-images', 'reels', 'message-attachments') then
    raise exception 'Unknown bucket.' using errcode = '22023';
  end if;
  return query
  with refs as (
    select u as url from public.posts, unnest(image_urls) u where p_bucket = 'post-images'
    union all select m.image_url from public.messages m where p_bucket in ('post-images', 'message-attachments') and m.image_url is not null
    union all select p.avatar_url from public.profiles p where p_bucket = 'avatars' and p.avatar_url is not null
    union all select p.cover_url from public.profiles p where p_bucket = 'covers' and p.cover_url is not null
    union all select s.image_url from public.stories s where p_bucket = 'stories'
    union all select c.image_url from public.certificates c where p_bucket = 'certificates' and c.image_url is not null
    union all select u from public.market_listings, unnest(image_urls) u where p_bucket = 'market-images'
    union all select r.video_url from public.reels r where p_bucket = 'reels'
    union all select c.image_url from public.communities c where p_bucket = 'post-images'
    union all select e.image_url from public.events e where p_bucket = 'post-images'
    union all select a.image_url from public.announcements a where p_bucket = 'post-images'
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

revoke all on function public.purge_expired_stories(interval, int) from public, anon, authenticated;
revoke all on function public.list_orphaned_media(text, interval, int) from public, anon, authenticated;
grant execute on function public.purge_expired_stories(interval, int) to service_role;
grant execute on function public.list_orphaned_media(text, interval, int) to service_role;

-- ---------------------------------------------------------------------
-- 18. Privileges
-- ---------------------------------------------------------------------
-- Every LOTUS page needs a signed-in member: visitors (anon) get no table access.
do $$
declare t text;
begin
  foreach t in array array[
    'profiles', 'profile_private', 'posts', 'post_reactions', 'post_comments', 'post_shares', 'post_feed',
    'stories', 'story_views', 'friendships', 'user_blocks', 'user_settings', 'events', 'event_rsvps',
    'communities', 'community_members', 'community_posts', 'community_list', 'market_categories',
    'market_listings', 'market_saved', 'announcements', 'reels', 'reel_likes', 'conversations',
    'conversation_members', 'messages', 'notifications', 'daily_activity', 'skills', 'certificates',
    'user_courses', 'user_badges', 'feedback', 'content_reports', 'admin_audit_log', 'app_settings',
    'admin_users', 'creator_applications'
  ] loop
    if to_regclass('public.' || t) is not null then
      execute format('revoke all on public.%I from anon', t);
    end if;
  end loop;
end $$;

grant select, insert, update, delete on public.user_blocks, public.user_settings, public.event_rsvps to authenticated;
grant select, insert on public.story_views, public.content_reports to authenticated;
grant select on public.admin_audit_log, public.app_settings to authenticated;

-- Functions used inside policies must be callable by members.
grant execute on function public.is_blocked_between(uuid, uuid), public.are_friends(uuid, uuid),
  public.lotus_safe_url(text) to authenticated;
revoke all on function public.lotus_media_ok(text, text, uuid), public.lotus_media_list_ok(text[], text, uuid),
  public.lotus_wants(uuid, text), public.lotus_add_check(regclass, text, text), public.lotus_col_type(regclass, text)
  from public, anon, authenticated;
revoke all on function public.set_post_reaction(uuid, text), public.record_post_share(uuid),
  public.current_announcement(text), public.set_profile_verified(uuid, boolean),
  public.moderate_content(text, text, text, text), public.resolve_report(uuid, text, text, text)
  from public, anon;
grant execute on function public.set_post_reaction(uuid, text), public.record_post_share(uuid),
  public.current_announcement(text), public.set_profile_verified(uuid, boolean),
  public.moderate_content(text, text, text, text), public.resolve_report(uuid, text, text, text)
  to authenticated;
do $$
declare v_type text := public.lotus_col_type('public.communities', 'id');
begin
  execute format('revoke all on function public.set_community_role(%s, uuid, text) from public, anon', v_type);
  execute format('grant execute on function public.set_community_role(%s, uuid, text) to authenticated', v_type);
end $$;

-- Profiles: if your original table keeps contact or birth-date columns, copy
-- them to profile_private (owner-only) and stop members reading them on others'
-- profiles. Present Address (profiles.location) stays public on purpose.
do $$
declare
  v_private text[] := array['email', 'mobile', 'phone', 'phone_number', 'birth_date', 'date_of_birth', 'dob'];
  v_found   text[];
  v_public  text;
  c         text;
begin
  select array_agg(a.attname::text) into v_found
  from pg_attribute a
  where a.attrelid = 'public.profiles'::regclass and a.attnum > 0 and not a.attisdropped and a.attname = any (v_private);
  if v_found is null then return; end if;

  foreach c in array v_found loop
    execute format('alter table public.profile_private add column if not exists %I %s', c,
      public.lotus_col_type('public.profiles', c));
    execute format('update public.profile_private pp set %1$I = p.%1$I from public.profiles p
                    where p.id = pp.id and p.%1$I is not null and (pp.%1$I is null or pp.%1$I::text = '''')', c);
  end loop;

  select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into v_public
  from pg_attribute a
  where a.attrelid = 'public.profiles'::regclass and a.attnum > 0 and not a.attisdropped
    and not (a.attname = any (v_private));
  execute 'revoke select on public.profiles from authenticated';
  execute format('grant select (%s) on public.profiles to authenticated', v_public);
  raise warning 'profiles has private columns (%); members can no longer read them on profiles (they are copied to profile_private).', v_found;
end $$;

commit;
