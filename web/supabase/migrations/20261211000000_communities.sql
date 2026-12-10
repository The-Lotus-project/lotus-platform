-- =====================================================================
-- LOTUS: Community feeds and Super Communities (master spec, stage 2)
--
-- Run AFTER 20261210000000_admin_sections.sql (kit file 9). This is kit
-- file 10. Additive and safe to re-run: it adds columns, five tables, a view
-- and functions, and replaces four existing functions with versions that keep
-- every earlier rule. It deletes, truncates or rewrites no member, community,
-- post or file. The only change to existing rows: communities that already
-- have communities under them are marked as Super Communities.
--
-- What it adds
--  1. Communities: cover photo, rules, category, public/private, who may post
--     (all members or moderators only), and Super Community (is_super).
--  2. Community feeds: posts with text, up to 6 photos or one video, edit and
--     delete own posts, likes, comments, shares, pinned posts (max 3), hidden
--     posts. Every community keeps its own feed (community_post_feed).
--  3. Private communities: only members see their posts, comments and likes.
--     Joining needs a request that a community moderator approves.
--  4. Super Communities: one community belongs to at most one Super
--     Community; a Super Community cannot sit inside another. Grouping and
--     detaching never deletes or moves posts, members or settings.
--     Central feed rule (super_community_feed): the Super Community's own
--     posts plus posts of its PUBLIC sub-communities. Posts of private
--     sub-communities stay only inside them. Every post belongs to exactly one
--     community, so it appears once. Moderation stays separate: Super
--     Community moderators moderate the Super Community's own posts; each
--     sub-community's moderators moderate their own feed.
--  5. Community requests: a member asks for a new community; a LOTUS admin
--     approves it, the community is created and the member becomes its
--     Community Creator (community admin).
--  6. Community moderators see and act on reports about their own
--     community's posts.
--  7. Daily storage cleanup: post videos, community post photos and videos
--     and community covers are counted as "in use" (they were missing).
--  Every admin action is written to admin_audit_log.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Communities: new settings
-- ---------------------------------------------------------------------
alter table public.communities add column if not exists cover_url  text not null default '';
alter table public.communities add column if not exists rules      text not null default '';
alter table public.communities add column if not exists category   text not null default '';
alter table public.communities add column if not exists visibility text not null default 'public';
alter table public.communities add column if not exists posting    text not null default 'members';
alter table public.communities add column if not exists is_super   boolean not null default false;
select public.lotus_add_check('public.communities', 'communities_visibility_allowed', $c$visibility in ('public', 'private')$c$);
select public.lotus_add_check('public.communities', 'communities_posting_allowed', $c$posting in ('members', 'moderators')$c$);
create index if not exists communities_parent on public.communities (parent_id) where parent_id is not null;

-- Community admins (and LOTUS admins) only: who may change what is checked here.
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
      new.is_super := old.is_super;              -- only LOTUS admins make Super Communities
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

-- Existing parents become Super Communities (nothing else changes).
update public.communities c set is_super = true
where not c.is_super and exists (select 1 from public.communities k where k.parent_id = c.id);

-- ---------------------------------------------------------------------
-- 2. Helpers (with the real communities.id type: uuid or bigint)
-- ---------------------------------------------------------------------
do $$
declare v_type text := public.lotus_col_type('public.communities', 'id');
begin
  -- Can this person see the community's posts? Public: every signed-in member. Private: members.
  execute format($f$
    create or replace function public.can_view_community(p_community %1$s, p_user uuid default auth.uid())
    returns boolean language sql stable security definer set search_path = '' as $b$
      select p_user is not null and (
        public.is_lotus_admin(p_user)
        or exists (select 1 from public.communities c where c.id = p_community and c.visibility = 'public')
        or exists (select 1 from public.community_members m where m.community_id = p_community and m.user_id = p_user));
    $b$ $f$, v_type);
  execute format('revoke all on function public.can_view_community(%s, uuid) from public, anon', v_type);
  execute format('grant execute on function public.can_view_community(%s, uuid) to authenticated', v_type);

  -- Community moderator or admin of this community (LOTUS admins included).
  execute format($f$
    create or replace function public.is_community_mod(p_community %1$s, p_user uuid default auth.uid())
    returns boolean language sql stable security definer set search_path = '' as $b$
      select p_user is not null and (public.is_lotus_admin(p_user)
        or coalesce(public.community_role(p_community, p_user) in ('moderator', 'admin'), false));
    $b$ $f$, v_type);
  execute format('revoke all on function public.is_community_mod(%s, uuid) from public, anon', v_type);
  execute format('grant execute on function public.is_community_mod(%s, uuid) to authenticated', v_type);
end $$;

-- ---------------------------------------------------------------------
-- 3. Community posts: photos, video, pins, edits, privacy
-- ---------------------------------------------------------------------
alter table public.community_posts add column if not exists image_urls text[] not null default '{}';
alter table public.community_posts add column if not exists video_url  text not null default '';
alter table public.community_posts add column if not exists pinned_at  timestamptz;
alter table public.community_posts add column if not exists pinned_by  uuid references auth.users (id) on delete set null;
alter table public.community_posts add column if not exists edited_at  timestamptz;
alter table public.community_posts add column if not exists updated_at timestamptz not null default now();
create index if not exists community_posts_pinned on public.community_posts (community_id, pinned_at desc) where pinned_at is not null;

-- The first version required text (1 to 2,000 characters). A post may now be only photos or a video.
-- Existing rows already pass the old rule, so they pass the new one.
do $$
declare r record;
begin
  for r in
    select conname from pg_constraint
    where conrelid = 'public.community_posts'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%btrim(content)%'
  loop
    execute format('alter table public.community_posts drop constraint %I', r.conname);
  end loop;
end $$;
select public.lotus_add_check('public.community_posts', 'community_posts_not_empty',
  $c$char_length(content) <= 5000 and (char_length(btrim(content)) > 0 or cardinality(image_urls) > 0 or video_url <> '')$c$);

create or replace function public.community_posts_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_uid     uuid := auth.uid();
  v_lotus   boolean := public.is_lotus_admin(v_uid);
  v_mod     boolean;
  v_posting text;
  v_pins    int;
begin
  new.content := coalesce(new.content, '');
  new.image_urls := coalesce(new.image_urls, '{}');
  new.video_url := coalesce(new.video_url, '');
  v_mod := public.is_community_mod(new.community_id, v_uid);
  if tg_op = 'INSERT' then
    if v_uid is not null and not v_lotus then
      if new.author_id <> v_uid then raise exception 'You can only post as yourself.' using errcode = '42501'; end if;
      perform public.lotus_rate_limit(
        (select count(*) from public.community_posts p where p.author_id = v_uid and p.created_at > now() - interval '10 minutes'),
        20, 'discussion posts per 10 minutes');
      select c.posting into v_posting from public.communities c where c.id = new.community_id;
      if v_posting = 'moderators' and not v_mod then
        raise exception 'In this community only moderators can post.' using errcode = '42501';
      end if;
      new.hidden_at := null; new.hidden_by := null;
    end if;
    new.pinned_at := null; new.pinned_by := null;
    new.created_at := now();
    new.updated_at := now();
    new.edited_at := null;
  else
    if new.author_id is distinct from old.author_id or new.community_id is distinct from old.community_id then
      raise exception 'Only the text of a discussion can be edited.' using errcode = '42501';
    end if;
    new.created_at := old.created_at;
    if v_uid is not null and not v_mod then
      -- Authors edit what they wrote; hiding and pinning belong to moderators.
      new.hidden_at := old.hidden_at; new.hidden_by := old.hidden_by;
      new.pinned_at := old.pinned_at; new.pinned_by := old.pinned_by;
    end if;
    if v_uid is not null and v_uid <> old.author_id then
      -- Moderators (and LOTUS admins) hide, pin or delete; they never rewrite a member's words.
      new.content := old.content; new.image_urls := old.image_urls; new.video_url := old.video_url;
    end if;
    if new.pinned_at is distinct from old.pinned_at then
      if new.pinned_at is not null then
        select count(*) into v_pins from public.community_posts p
        where p.community_id = new.community_id and p.pinned_at is not null and p.id <> new.id;
        if v_pins >= 3 then
          raise exception 'A community can pin up to 3 posts. Unpin one first.' using errcode = '23514';
        end if;
        new.pinned_at := now(); new.pinned_by := v_uid;
      else
        new.pinned_by := null;
      end if;
    end if;
    if new.hidden_at is distinct from old.hidden_at then
      new.hidden_by := case when new.hidden_at is null then null else v_uid end;
    end if;
    if new.content is distinct from old.content or new.image_urls is distinct from old.image_urls
       or new.video_url is distinct from old.video_url then
      new.edited_at := now();
    end if;
    new.updated_at := now();
  end if;

  if char_length(new.content) > 5000 then
    raise exception 'Posts can be at most 5,000 characters.' using errcode = '23514';
  end if;
  if cardinality(new.image_urls) > 6 then
    raise exception 'A post can have at most 6 photos.' using errcode = '23514';
  end if;
  if new.video_url <> '' and cardinality(new.image_urls) > 0 then
    raise exception 'A post can have photos or one video, not both.' using errcode = '23514';
  end if;
  if btrim(new.content) = '' and cardinality(new.image_urls) = 0 and new.video_url = '' then
    raise exception 'A post needs some text, a photo or a video.' using errcode = '23514';
  end if;
  if v_uid is not null and (tg_op = 'INSERT' or new.image_urls is distinct from old.image_urls)
     and not public.lotus_media_list_ok(new.image_urls, 'post-images', new.author_id) then
    raise exception 'Photos must be uploaded through LOTUS.' using errcode = '23514';
  end if;
  if v_uid is not null and (tg_op = 'INSERT' or new.video_url is distinct from old.video_url)
     and not public.lotus_media_ok(new.video_url, 'reels', new.author_id) then
    raise exception 'Videos must be uploaded through LOTUS.' using errcode = '23514';
  end if;
  return new;
end $$;

-- Authors edit their own posts (the guard keeps moderation fields out of their reach).
drop policy if exists "community_posts: author edits" on public.community_posts;
create policy "community_posts: author edits" on public.community_posts for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
-- Private communities: only members (and LOTUS admins) see posts. Authors always see their own.
drop policy if exists "community_posts: community privacy" on public.community_posts;
create policy "community_posts: community privacy" on public.community_posts as restrictive for select to authenticated
  using (author_id = (select auth.uid()) or public.can_view_community(community_id));
grant select, insert, update, delete on public.community_posts to authenticated;

-- ---------------------------------------------------------------------
-- 4. Likes, comments and shares on community posts
--    A post that you cannot see cannot be liked, commented or shared
--    (the sub-selects below run with your own row rules).
-- ---------------------------------------------------------------------
create table if not exists public.community_post_likes (
  post_id    uuid not null references public.community_posts (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index if not exists community_post_likes_user on public.community_post_likes (user_id);
alter table public.community_post_likes enable row level security;
drop policy if exists "community_post_likes: read visible" on public.community_post_likes;
create policy "community_post_likes: read visible" on public.community_post_likes for select to authenticated
  using (exists (select 1 from public.community_posts p where p.id = community_post_likes.post_id));
drop policy if exists "community_post_likes: like as self" on public.community_post_likes;
create policy "community_post_likes: like as self" on public.community_post_likes for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.community_posts p where p.id = community_post_likes.post_id));
drop policy if exists "community_post_likes: unlike own" on public.community_post_likes;
create policy "community_post_likes: unlike own" on public.community_post_likes for delete to authenticated
  using (user_id = (select auth.uid()));

create table if not exists public.community_post_comments (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references public.community_posts (id) on delete cascade,
  author_id  uuid not null references public.profiles (id) on delete cascade,
  content    text not null check (char_length(btrim(content)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists community_post_comments_post on public.community_post_comments (post_id, created_at);
create index if not exists community_post_comments_author on public.community_post_comments (author_id, created_at desc);

create or replace function public.community_post_comments_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  new.content := btrim(new.content);
  if v_uid is not null and not public.is_lotus_admin(v_uid) then
    if new.author_id <> v_uid then raise exception 'You can only comment as yourself.' using errcode = '42501'; end if;
    perform public.lotus_rate_limit(
      (select count(*) from public.community_post_comments c where c.author_id = v_uid and c.created_at > now() - interval '10 minutes'),
      30, 'comments per 10 minutes');
  end if;
  new.created_at := now();
  return new;
end $$;
drop trigger if exists community_post_comments_guard on public.community_post_comments;
create trigger community_post_comments_guard before insert on public.community_post_comments
  for each row execute function public.community_post_comments_guard();

-- Is the signed-in person a moderator of the community this post belongs to?
create or replace function public.community_post_mod(p_post text, p_user uuid default auth.uid())
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare v_ok boolean;
begin
  select public.is_community_mod(p.community_id, p_user) into v_ok from public.community_posts p where p.id::text = p_post;
  return coalesce(v_ok, false);
end $$;
revoke all on function public.community_post_mod(text, uuid) from public, anon;
grant execute on function public.community_post_mod(text, uuid) to authenticated;

-- Members of the post's community may comment (LOTUS admins too).
create or replace function public.community_post_member(p_post uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select p_user is not null and (public.is_lotus_admin(p_user) or exists (
    select 1 from public.community_posts p
    join public.community_members m on m.community_id = p.community_id and m.user_id = p_user
    where p.id = p_post));
$$;
revoke all on function public.community_post_member(uuid, uuid) from public, anon;
grant execute on function public.community_post_member(uuid, uuid) to authenticated;

alter table public.community_post_comments enable row level security;
drop policy if exists "community_post_comments: read visible" on public.community_post_comments;
create policy "community_post_comments: read visible" on public.community_post_comments for select to authenticated
  using (
    exists (select 1 from public.community_posts p where p.id = community_post_comments.post_id)
    and (author_id = (select auth.uid()) or not public.is_blocked_between(author_id, (select auth.uid())))
  );
drop policy if exists "community_post_comments: members comment" on public.community_post_comments;
create policy "community_post_comments: members comment" on public.community_post_comments for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (select 1 from public.community_posts p where p.id = community_post_comments.post_id)
    and public.community_post_member(post_id)
  );
drop policy if exists "community_post_comments: author or moderators delete" on public.community_post_comments;
create policy "community_post_comments: author or moderators delete" on public.community_post_comments for delete to authenticated
  using (author_id = (select auth.uid()) or public.community_post_mod(post_id::text));

create table if not exists public.community_post_shares (
  post_id    uuid not null references public.community_posts (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
alter table public.community_post_shares enable row level security;
drop policy if exists "community_post_shares: read visible" on public.community_post_shares;
create policy "community_post_shares: read visible" on public.community_post_shares for select to authenticated
  using (exists (select 1 from public.community_posts p where p.id = community_post_shares.post_id));
drop policy if exists "community_post_shares: share as self" on public.community_post_shares;
create policy "community_post_shares: share as self" on public.community_post_shares for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.community_posts p where p.id = community_post_shares.post_id));

grant select, insert, delete on public.community_post_likes, public.community_post_comments to authenticated;
grant select, insert on public.community_post_shares to authenticated;

-- One feed row per post, with counts. Runs with the reader's own row rules.
create or replace view public.community_post_feed with (security_invoker = true) as
select p.id,
       p.community_id::text as community_id,
       c.name as community_name,
       p.author_id,
       p.content,
       p.image_urls,
       p.video_url,
       p.created_at,
       p.edited_at,
       p.pinned_at,
       (p.hidden_at is not null) as is_hidden,
       pr.username,
       pr.full_name,
       pr.avatar_url,
       (select count(*) from public.community_post_likes l where l.post_id = p.id)::int as like_count,
       (select count(*) from public.community_post_comments k where k.post_id = p.id)::int as comment_count,
       (select count(*) from public.community_post_shares s where s.post_id = p.id)::int as share_count,
       exists (select 1 from public.community_post_likes l where l.post_id = p.id and l.user_id = (select auth.uid())) as liked_by_me,
       exists (select 1 from public.community_members m where m.community_id = p.community_id and m.user_id = (select auth.uid())) as viewer_is_member,
       public.is_community_mod(p.community_id) as viewer_is_mod
from public.community_posts p
join public.communities c on c.id = p.community_id
join public.profiles pr on pr.id = p.author_id;
revoke all on public.community_post_feed from anon;
grant select on public.community_post_feed to authenticated;

-- ---------------------------------------------------------------------
-- 5. Private communities: join requests
-- ---------------------------------------------------------------------
do $$
declare v_type text := public.lotus_col_type('public.communities', 'id');
begin
  execute format($f$
    create table if not exists public.community_join_requests (
      id           uuid primary key default gen_random_uuid(),
      community_id %s not null references public.communities (id) on delete cascade,
      user_id      uuid not null references public.profiles (id) on delete cascade,
      message      text not null default '' check (char_length(message) <= 300),
      status       text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
      decided_by   uuid references auth.users (id) on delete set null,
      decided_at   timestamptz,
      created_at   timestamptz not null default now()
    )$f$, v_type);
end $$;
create unique index if not exists community_join_requests_one_pending
  on public.community_join_requests (community_id, user_id) where status = 'pending';
create index if not exists community_join_requests_community on public.community_join_requests (community_id, status, created_at desc);

create or replace function public.community_join_requests_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is not null then
    if new.user_id <> v_uid then raise exception 'You can only ask to join as yourself.' using errcode = '42501'; end if;
    perform public.lotus_rate_limit(
      (select count(*) from public.community_join_requests r where r.user_id = v_uid and r.created_at > now() - interval '1 day'),
      20, 'join requests per day');
  end if;
  if not exists (select 1 from public.communities c where c.id = new.community_id and c.visibility = 'private') then
    raise exception 'This community is public: join it directly.' using errcode = '22023';
  end if;
  if exists (select 1 from public.community_members m where m.community_id = new.community_id and m.user_id = new.user_id) then
    raise exception 'You are already a member of this community.' using errcode = '23505';
  end if;
  new.message := btrim(coalesce(new.message, ''));
  new.status := 'pending';
  new.decided_by := null;
  new.decided_at := null;
  new.created_at := now();
  return new;
end $$;
drop trigger if exists community_join_requests_guard on public.community_join_requests;
create trigger community_join_requests_guard before insert on public.community_join_requests
  for each row execute function public.community_join_requests_guard();

-- Tell the community's moderators that someone asked to join.
create or replace function public.community_join_requests_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r record; v_name text;
begin
  select c.name into v_name from public.communities c where c.id = new.community_id;
  for r in select m.user_id from public.community_members m
           where m.community_id = new.community_id and m.role in ('moderator', 'admin') limit 20 loop
    perform public.lotus_notify(r.user_id, new.user_id, 'system',
      'asked to join ' || coalesce(v_name, 'your community') || '.', null, '/groups/' || new.community_id::text || '?tab=manage');
  end loop;
  return null;
end $$;
drop trigger if exists community_join_requests_notify on public.community_join_requests;
create trigger community_join_requests_notify after insert on public.community_join_requests
  for each row execute function public.community_join_requests_notify();

alter table public.community_join_requests enable row level security;
drop policy if exists "community_join_requests: own or moderators read" on public.community_join_requests;
create policy "community_join_requests: own or moderators read" on public.community_join_requests for select to authenticated
  using (user_id = (select auth.uid()) or public.is_community_mod(community_id));
drop policy if exists "community_join_requests: ask as self" on public.community_join_requests;
create policy "community_join_requests: ask as self" on public.community_join_requests for insert to authenticated
  with check (user_id = (select auth.uid()));
drop policy if exists "community_join_requests: cancel own pending" on public.community_join_requests;
create policy "community_join_requests: cancel own pending" on public.community_join_requests for delete to authenticated
  using (user_id = (select auth.uid()) and status = 'pending');
grant select, insert, delete on public.community_join_requests to authenticated;

-- Members join public communities themselves; private ones only through an approved request.
create or replace function public.community_members_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_uid  uuid := auth.uid();
  v_flow text := coalesce(current_setting('lotus.community_flow', true), '');
begin
  if tg_op = 'INSERT' then
    if v_flow = 'join' then
      new.role := 'member';
    elsif v_uid is not null and not public.is_lotus_admin(v_uid) then
      if new.user_id <> v_uid then raise exception 'You can only join as yourself.' using errcode = '42501'; end if;
      new.role := 'member';
      if exists (select 1 from public.communities c where c.id = new.community_id and c.visibility = 'private') then
        raise exception 'This community is private. Ask to join and a moderator will review your request.' using errcode = '42501';
      end if;
    end if;
    new.joined_at := now();
  end if;
  return new;
end $$;

create or replace function public.decide_join_request(p_request uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_req public.community_join_requests;
  v_name text;
begin
  select * into v_req from public.community_join_requests where id = p_request for update;
  if not found then raise exception 'Request not found.' using errcode = 'P0002'; end if;
  if not public.is_community_mod(v_req.community_id, v_uid) then
    raise exception 'Only this community''s moderators can answer join requests.' using errcode = '42501';
  end if;
  if v_req.status <> 'pending' then raise exception 'This request was already answered.' using errcode = '22023'; end if;
  if p_approve then
    perform set_config('lotus.community_flow', 'join', true);
    insert into public.community_members (community_id, user_id, role) values (v_req.community_id, v_req.user_id, 'member')
    on conflict do nothing;
    perform set_config('lotus.community_flow', '', true);
  end if;
  update public.community_join_requests
     set status = case when p_approve then 'approved' else 'declined' end, decided_by = v_uid, decided_at = now()
   where id = p_request;
  select c.name into v_name from public.communities c where c.id = v_req.community_id;
  perform public.lotus_notify(v_req.user_id, v_uid, 'system',
    case when p_approve then 'You are now a member of ' || coalesce(v_name, 'the community') || '.'
         else 'Your request to join ' || coalesce(v_name, 'the community') || ' was not accepted.' end,
    null, '/groups/' || v_req.community_id::text);
  perform public.lotus_audit(case when p_approve then 'community.join_approved' else 'community.join_declined' end,
    'community', v_req.community_id::text, jsonb_build_object('user_id', v_req.user_id));
end $$;
revoke all on function public.decide_join_request(uuid, boolean) from public, anon;
grant execute on function public.decide_join_request(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Community requests: members ask, LOTUS admins approve
-- ---------------------------------------------------------------------
create table if not exists public.community_requests (
  id           uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles (id) on delete cascade,
  name         text not null,
  description  text not null default '',
  category     text not null default '',
  visibility   text not null default 'public' check (visibility in ('public', 'private')),
  reason       text not null default '',
  status       text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  admin_note   text,
  community_id text,
  decided_by   uuid references auth.users (id) on delete set null,
  decided_at   timestamptz,
  created_at   timestamptz not null default now()
);
create index if not exists community_requests_status on public.community_requests (status, created_at desc);
create index if not exists community_requests_requester on public.community_requests (requester_id, created_at desc);

create or replace function public.community_requests_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is not null then
    if new.requester_id <> v_uid then raise exception 'You can only send requests as yourself.' using errcode = '42501'; end if;
    perform public.lotus_rate_limit(
      (select count(*) from public.community_requests r where r.requester_id = v_uid and r.status = 'pending'),
      3, 'open community requests');
  end if;
  new.name := btrim(new.name);
  new.description := btrim(coalesce(new.description, ''));
  new.category := btrim(coalesce(new.category, ''));
  new.reason := btrim(coalesce(new.reason, ''));
  if char_length(new.name) not between 3 and 80 then
    raise exception 'Community names are 3 to 80 characters.' using errcode = '23514';
  end if;
  if char_length(new.description) > 2000 or char_length(new.reason) > 1000 or char_length(new.category) > 40 then
    raise exception 'Please shorten the description (2,000), reason (1,000) or category (40 characters).' using errcode = '23514';
  end if;
  new.status := 'pending';
  new.admin_note := null;
  new.community_id := null;
  new.decided_by := null;
  new.decided_at := null;
  new.created_at := now();
  return new;
end $$;
drop trigger if exists community_requests_guard on public.community_requests;
create trigger community_requests_guard before insert on public.community_requests
  for each row execute function public.community_requests_guard();

alter table public.community_requests enable row level security;
drop policy if exists "community_requests: own or admins read" on public.community_requests;
create policy "community_requests: own or admins read" on public.community_requests for select to authenticated
  using (requester_id = (select auth.uid()) or (select public.is_lotus_admin()));
drop policy if exists "community_requests: ask as self" on public.community_requests;
create policy "community_requests: ask as self" on public.community_requests for insert to authenticated
  with check (requester_id = (select auth.uid()));
drop policy if exists "community_requests: withdraw own pending" on public.community_requests;
create policy "community_requests: withdraw own pending" on public.community_requests for delete to authenticated
  using (requester_id = (select auth.uid()) and status = 'pending');
grant select, insert, delete on public.community_requests to authenticated;

create or replace function public.decide_community_request(p_request uuid, p_approve boolean, p_note text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_req public.community_requests;
  v_id  text;
begin
  if not public.is_lotus_admin(v_uid) then
    raise exception 'Only LOTUS administrators can approve communities.' using errcode = '42501';
  end if;
  select * into v_req from public.community_requests where id = p_request for update;
  if not found then raise exception 'Request not found.' using errcode = 'P0002'; end if;
  if v_req.status <> 'pending' then raise exception 'This request was already answered.' using errcode = '22023'; end if;
  if p_approve then
    perform set_config('lotus.community_owner', v_req.requester_id::text, true);
    insert into public.communities (name, description, category, visibility)
    values (v_req.name, v_req.description, v_req.category, v_req.visibility)
    returning id::text into v_id;
    perform set_config('lotus.community_owner', '', true);
  end if;
  update public.community_requests
     set status = case when p_approve then 'approved' else 'declined' end,
         admin_note = nullif(left(btrim(coalesce(p_note, '')), 1000), ''),
         community_id = v_id, decided_by = v_uid, decided_at = now()
   where id = p_request;
  perform public.lotus_notify(v_req.requester_id, v_uid, 'system',
    case when p_approve then 'Your community "' || v_req.name || '" was approved. You are its Community Creator.'
         else 'Your request for the community "' || v_req.name || '" was not approved.'
              || coalesce(' ' || nullif(left(btrim(coalesce(p_note, '')), 300), ''), '') end,
    null, case when p_approve then '/groups/' || v_id else '/groups' end);
  perform public.lotus_audit(case when p_approve then 'community_request.approved' else 'community_request.declined' end,
    'community_request', p_request::text,
    jsonb_build_object('name', v_req.name, 'requester_id', v_req.requester_id, 'community_id', v_id, 'note', p_note));
  return v_id;
end $$;
revoke all on function public.decide_community_request(uuid, boolean, text) from public, anon;
grant execute on function public.decide_community_request(uuid, boolean, text) to authenticated;

-- ---------------------------------------------------------------------
-- 7. Super Communities: group, detach, creator
-- ---------------------------------------------------------------------
do $$
declare v_type text := public.lotus_col_type('public.communities', 'id');
begin
  -- p_parent null = detach. Attach: LOTUS admin, or an admin of both communities.
  -- Detach: LOTUS admin, or an admin of either. Posts, members and settings never move.
  execute format($f$
    create or replace function public.set_community_parent(p_child %1$s, p_parent %1$s)
    returns void language plpgsql security definer set search_path = '' as $b$
    declare
      v_uid uuid := auth.uid();
      v_old %1$s;
      v_lotus boolean := public.is_lotus_admin(v_uid);
    begin
      select c.parent_id into v_old from public.communities c where c.id = p_child;
      if not found then raise exception 'Community not found.' using errcode = 'P0002'; end if;
      if p_parent is null then
        if v_old is null then return; end if;
        if not (v_lotus or public.community_role(p_child, v_uid) = 'admin' or public.community_role(v_old, v_uid) = 'admin') then
          raise exception 'Only an admin of either community can detach it.' using errcode = '42501';
        end if;
      else
        if not (v_lotus or (public.community_role(p_child, v_uid) = 'admin' and public.community_role(p_parent, v_uid) = 'admin')) then
          raise exception 'To add a community to a Super Community you must be an admin of both.' using errcode = '42501';
        end if;
        if v_old is not null and v_old <> p_parent then
          raise exception 'This community already belongs to a Super Community. Detach it first.' using errcode = '23514';
        end if;
      end if;
      perform set_config('lotus.community_flow', 'parent', true);
      update public.communities set parent_id = p_parent where id = p_child;
      perform set_config('lotus.community_flow', '', true);
      perform public.lotus_audit(case when p_parent is null then 'community.detached' else 'community.grouped' end,
        'community', p_child::text, jsonb_build_object('from', v_old, 'to', p_parent));
    end $b$ $f$, v_type);
  execute format('revoke all on function public.set_community_parent(%1$s, %1$s) from public, anon', v_type);
  execute format('grant execute on function public.set_community_parent(%1$s, %1$s) to authenticated', v_type);

  -- LOTUS admins name (or change) a community's creator; the creator is its community admin.
  execute format($f$
    create or replace function public.set_community_creator(p_community %1$s, p_user uuid)
    returns void language plpgsql security definer set search_path = '' as $b$
    declare v_uid uuid := auth.uid();
    begin
      if not public.is_lotus_admin(v_uid) then
        raise exception 'Only LOTUS administrators can change a community''s creator.' using errcode = '42501';
      end if;
      if not exists (select 1 from public.profiles p where p.id = p_user) then
        raise exception 'Member not found.' using errcode = 'P0002';
      end if;
      update public.communities set created_by = p_user where id = p_community;
      if not found then raise exception 'Community not found.' using errcode = 'P0002'; end if;
      insert into public.community_members (community_id, user_id, role) values (p_community, p_user, 'admin')
      on conflict (community_id, user_id) do update set role = 'admin';
      perform public.lotus_audit('community.set_creator', 'community', p_community::text, jsonb_build_object('user_id', p_user));
    end $b$ $f$, v_type);
  execute format('revoke all on function public.set_community_creator(%s, uuid) from public, anon', v_type);
  execute format('grant execute on function public.set_community_creator(%s, uuid) to authenticated', v_type);

  -- Central Super Community feed (rule in the header). Runs with the reader's row rules.
  execute format($f$
    create or replace function public.super_community_feed(p_super %1$s, p_before timestamptz default null, p_limit int default 30)
    returns setof public.community_post_feed language sql stable security invoker set search_path = '' as $b$
      select f.* from public.community_post_feed f
      where f.community_id in (
          select c.id::text from public.communities c
          where c.id = p_super or (c.parent_id = p_super and c.visibility = 'public'))
        and (p_before is null or f.created_at < p_before)
      order by f.created_at desc
      limit least(greatest(coalesce(p_limit, 30), 1), 100);
    $b$ $f$, v_type);
  execute format('revoke all on function public.super_community_feed(%s, timestamptz, int) from public, anon', v_type);
  execute format('grant execute on function public.super_community_feed(%s, timestamptz, int) to authenticated', v_type);

  -- Figures for a community (and, for a Super Community, everything grouped under it).
  execute format($f$
    create or replace function public.community_stats(p_community %1$s)
    returns jsonb language plpgsql stable security definer set search_path = '' as $b$
    declare
      v_uid uuid := auth.uid();
      v_c   public.communities;
      v_ids %1$s[];
      v_out jsonb;
    begin
      if v_uid is null then raise exception 'Please sign in.' using errcode = '42501'; end if;
      select * into v_c from public.communities where id = p_community;
      if not found then raise exception 'Community not found.' using errcode = 'P0002'; end if;
      select array_agg(c.id) into v_ids from public.communities c where c.id = p_community or c.parent_id = p_community;
      v_out := jsonb_build_object(
        'members', (select count(*) from public.community_members m where m.community_id = p_community),
        'moderators', (select count(*) from public.community_members m where m.community_id = p_community and m.role in ('moderator', 'admin')),
        'subCommunities', (select count(*) from public.communities c where c.parent_id = p_community),
        'posts', (select count(*) from public.community_posts p where p.community_id = p_community and p.hidden_at is null),
        'postsLast7Days', (select count(*) from public.community_posts p where p.community_id = p_community and p.hidden_at is null and p.created_at > now() - interval '7 days'),
        'comments', (select count(*) from public.community_post_comments k join public.community_posts p on p.id = k.post_id where p.community_id = p_community),
        'likes', (select count(*) from public.community_post_likes l join public.community_posts p on p.id = l.post_id where p.community_id = p_community),
        'pinned', (select count(*) from public.community_posts p where p.community_id = p_community and p.pinned_at is not null));
      if v_c.is_super then
        v_out := v_out || jsonb_build_object(
          'networkMembers', (select count(distinct m.user_id) from public.community_members m where m.community_id = any (v_ids)),
          'networkPosts', (select count(*) from public.community_posts p where p.community_id = any (v_ids) and p.hidden_at is null));
      end if;
      if public.is_community_mod(p_community, v_uid) then
        v_out := v_out || jsonb_build_object(
          'pendingJoinRequests', (select count(*) from public.community_join_requests r where r.community_id = p_community and r.status = 'pending'),
          'openReports', (select count(*) from public.content_reports r join public.community_posts p on p.id::text = r.target_id
                          where r.target_type = 'community_post' and r.status in ('open', 'reviewing') and p.community_id = p_community));
      end if;
      return v_out;
    end $b$ $f$, v_type);
  execute format('revoke all on function public.community_stats(%s) from public, anon', v_type);
  execute format('grant execute on function public.community_stats(%s) to authenticated', v_type);
end $$;

-- Community Management (Admin Panel): every community with its figures.
create or replace function public.admin_community_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_lotus_admin(auth.uid()) then
    raise exception 'Only LOTUS administrators can see this.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'pendingCommunityRequests', (select count(*) from public.community_requests r where r.status = 'pending'),
    'communities', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id::text, 'name', c.name, 'parentId', c.parent_id::text, 'isSuper', c.is_super,
        'visibility', c.visibility, 'category', c.category, 'createdAt', c.created_at,
        'creator', (select jsonb_build_object('id', p.id, 'username', p.username, 'fullName', p.full_name) from public.profiles p where p.id = c.created_by),
        'members', (select count(*) from public.community_members m where m.community_id = c.id),
        'moderators', (select count(*) from public.community_members m where m.community_id = c.id and m.role in ('moderator', 'admin')),
        'posts', (select count(*) from public.community_posts p where p.community_id = c.id),
        'postsLast7Days', (select count(*) from public.community_posts p where p.community_id = c.id and p.created_at > now() - interval '7 days'),
        'hiddenPosts', (select count(*) from public.community_posts p where p.community_id = c.id and p.hidden_at is not null),
        'openReports', (select count(*) from public.content_reports r join public.community_posts p on p.id::text = r.target_id
                        where r.target_type = 'community_post' and r.status in ('open', 'reviewing') and p.community_id = c.id),
        'pendingJoinRequests', (select count(*) from public.community_join_requests r where r.community_id = c.id and r.status = 'pending'))
        order by c.name)
      from public.communities c), '[]'::jsonb));
end $$;
revoke all on function public.admin_community_overview() from public, anon;
grant execute on function public.admin_community_overview() to authenticated;

-- ---------------------------------------------------------------------
-- 8. Community moderators handle reports about their community's posts
-- ---------------------------------------------------------------------
drop policy if exists "content_reports: community moderators read" on public.content_reports;
create policy "content_reports: community moderators read" on public.content_reports for select to authenticated
  using (target_type = 'community_post' and public.community_post_mod(target_id));

create or replace function public.resolve_community_report(p_report uuid, p_status text, p_action text default 'none', p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_row public.content_reports;
begin
  select * into v_row from public.content_reports where id = p_report for update;
  if not found then raise exception 'Report not found.' using errcode = 'P0002'; end if;
  if v_row.target_type <> 'community_post' or not public.community_post_mod(v_row.target_id, v_uid) then
    raise exception 'Only this community''s moderators can review this report.' using errcode = '42501';
  end if;
  if p_status not in ('reviewing', 'actioned', 'dismissed') then
    raise exception 'Unknown report status.' using errcode = '22023';
  end if;
  if coalesce(p_action, 'none') = 'hide' then
    update public.community_posts set hidden_at = now() where id::text = v_row.target_id;
  elsif p_action = 'delete' then
    delete from public.community_posts where id::text = v_row.target_id;
  elsif coalesce(p_action, 'none') <> 'none' then
    raise exception 'Unknown moderation action.' using errcode = '22023';
  end if;
  update public.content_reports
     set status = p_status, resolution = nullif(left(btrim(coalesce(p_note, '')), 1000), ''),
         reviewed_by = v_uid, reviewed_at = now()
   where id = p_report;
  perform public.lotus_audit('community.report_' || p_status, 'community_post', v_row.target_id,
    jsonb_build_object('report_id', p_report, 'action', coalesce(p_action, 'none'), 'note', p_note));
end $$;
revoke all on function public.resolve_community_report(uuid, text, text, text) from public, anon;
grant execute on function public.resolve_community_report(uuid, text, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 9. Daily storage cleanup: files that are still in use
--    (adds post videos, community post photos and videos, community covers)
-- ---------------------------------------------------------------------
create or replace function public.list_orphaned_media(p_bucket text, p_older_than interval default '1 day', p_limit int default 200)
returns table (path text) language plpgsql stable security definer set search_path = '' as $$
begin
  if p_bucket not in ('avatars', 'covers', 'post-images', 'stories', 'certificates', 'market-images', 'reels', 'message-attachments') then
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
-- 10. Audit, privileges, website switch for the new tables
-- ---------------------------------------------------------------------
drop trigger if exists lotus_audit on public.community_post_comments;
create trigger lotus_audit after delete on public.community_post_comments
  for each row execute function public.lotus_audit_trigger('community_comment', 'author_id');

do $$
declare t text;
begin
  foreach t in array array['community_post_likes', 'community_post_comments', 'community_post_shares',
                           'community_join_requests', 'community_requests', 'community_post_feed'] loop
    execute format('revoke all on public.%I from anon', t);
  end loop;
  if to_regprocedure('public.lotus_access_ok()') is null then return; end if;
  foreach t in array array['community_post_likes', 'community_post_comments', 'community_post_shares',
                           'community_join_requests', 'community_requests'] loop
    execute format('drop policy if exists "lotus: website on and account active" on public.%I', t);
    execute format(
      'create policy "lotus: website on and account active" on public.%I as restrictive for all to authenticated '
      'using ((select public.lotus_access_ok())) with check ((select public.lotus_access_ok()))', t);
  end loop;
end $$;

commit;
