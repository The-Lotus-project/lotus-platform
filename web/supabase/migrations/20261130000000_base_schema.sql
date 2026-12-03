-- =====================================================================
-- LOTUS: base schema (profiles, feed, stories, Soulmates, events,
-- communities, marketplace categories, announcements, profile extras,
-- notifications, feedback, daily activity).
--
-- FOR A NEW, EMPTY SUPABASE PROJECT ONLY.
--
-- Your existing LOTUS project already has these tables (they came from the
-- original feed_profile_schema.sql). There, SKIP this file and start at
-- 20261201000000_creator_applications.sql. If you run it by mistake, it
-- stops at the first statement with a clear message and changes nothing.
--
-- Execution order for a new project:
--   1. this file
--   2. 20261201000000_creator_applications.sql
--   3. 20261202000000_frontend_features.sql
--   4. 20261203000000_backend_core.sql
--   5. 20261204000000_final_integration.sql
--
-- Only the starting tables and simple owner policies live here. The later
-- files add the remaining columns, validation, rate limits, moderation,
-- storage buckets and the stricter (restrictive) row level security.
-- The whole file runs in one transaction.
-- =====================================================================
begin;
set local client_min_messages = warning;

do $$
begin
  if to_regclass('public.profiles') is not null then
    raise exception 'LOTUS base schema is already installed (public.profiles exists). Skip 20261130000000_base_schema.sql and run the next migration.'
      using errcode = 'P0001';
  end if;
end $$;

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- Profiles. Public fields live on profiles; contact details and sign-up
-- answers live in profile_private, which only the owner can read.
-- Present Address (profiles.location) is public by design.
-- ---------------------------------------------------------------------
create table public.profiles (
  id             uuid primary key references auth.users (id) on delete cascade,
  username       text unique,
  full_name      text not null default '',
  avatar_url     text,
  cover_url      text,
  bio            text not null default '',
  role           text not null default '',
  location       text not null default '',
  website        text not null default '',
  marital_status text,
  is_verified    boolean not null default false,
  created_at     timestamptz not null default now()
);

create table public.profile_private (
  id                uuid primary key references public.profiles (id) on delete cascade,
  email             text not null default '',
  mobile            text not null default '',
  birth_date        date,
  gender            text not null default '',
  country           text not null default '',
  hometown          text not null default '',
  accepted_rules_at timestamptz
);

-- Sign-up: makes the profile from the details the sign-up steps send as
-- user metadata. Usernames are derived from the email and made unique.
create or replace function public.handle_new_user_lotus()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  m      jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_base text := left(regexp_replace(lower(split_part(coalesce(new.email, ''), '@', 1)), '[^a-z0-9._]', '', 'g'), 24);
  v_name text;
  v_bday date;
  i      int := 0;
begin
  if char_length(v_base) < 3 then v_base := v_base || 'member'; end if;
  v_name := v_base;
  while exists (select 1 from public.profiles p where lower(p.username) = v_name) loop
    i := i + 1;
    v_name := v_base || (floor(random() * 9000) + 1000)::int::text;
    if i > 20 then v_name := v_base || replace(left(new.id::text, 8), '-', ''); exit; end if;
  end loop;

  begin
    v_bday := nullif(m ->> 'birth_date', '')::date;
  exception when others then
    v_bday := null;
  end;

  insert into public.profiles (id, username, full_name, location)
  values (new.id, v_name, left(coalesce(nullif(m ->> 'full_name', ''), m ->> 'name', ''), 80), left(coalesce(m ->> 'address', ''), 160))
  on conflict (id) do nothing;

  insert into public.profile_private (id, email, mobile, birth_date, gender, country, hometown, accepted_rules_at)
  values (new.id, coalesce(new.email, ''), left(coalesce(m ->> 'mobile', ''), 30), v_bday,
          left(coalesce(m ->> 'gender', ''), 30), left(coalesce(m ->> 'country', ''), 80),
          left(coalesce(m ->> 'hometown', ''), 120),
          case when coalesce(m ->> 'accepted_rules_at', '') <> '' then now() end)
  on conflict (id) do nothing;
  return new;
end $$;
revoke all on function public.handle_new_user_lotus() from public, anon, authenticated;

drop trigger if exists on_auth_user_created_lotus on auth.users;
create trigger on_auth_user_created_lotus after insert on auth.users
  for each row execute function public.handle_new_user_lotus();

-- ---------------------------------------------------------------------
-- Feed
-- ---------------------------------------------------------------------
create table public.posts (
  id         uuid primary key default gen_random_uuid(),
  author_id  uuid not null references public.profiles (id) on delete cascade,
  content    text not null default '',
  image_urls text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index posts_author_created on public.posts (author_id, created_at desc);
create index posts_created on public.posts (created_at desc, id desc);

create table public.post_reactions (
  post_id    uuid not null references public.posts (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  type       text not null,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index post_reactions_user on public.post_reactions (user_id);

create table public.post_comments (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references public.posts (id) on delete cascade,
  author_id  uuid not null references public.profiles (id) on delete cascade,
  content    text not null,
  created_at timestamptz not null default now()
);
create index post_comments_post on public.post_comments (post_id, created_at);
create index post_comments_author on public.post_comments (author_id);

create table public.post_shares (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references public.posts (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index post_shares_post on public.post_shares (post_id);

-- Replaced by 20261203000000_backend_core.sql with a security_invoker version.
create view public.post_feed with (security_invoker = true) as
  select p.id, p.author_id, p.content, p.image_urls, p.created_at,
         pr.username, pr.full_name, pr.avatar_url, pr.is_verified,
         coalesce((select jsonb_object_agg(t.type, t.n)
                   from (select type, count(*) n from public.post_reactions r where r.post_id = p.id group by type) t), '{}'::jsonb) as reaction_counts,
         (select count(*) from public.post_comments c where c.post_id = p.id) as comment_count,
         (select count(*) from public.post_shares s where s.post_id = p.id) as share_count
  from public.posts p join public.profiles pr on pr.id = p.author_id;

create table public.stories (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  image_url  text not null,
  caption    text not null default '',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours'
);
create index stories_user on public.stories (user_id, created_at desc);

-- Soulmates
create table public.friendships (
  requester_id uuid not null references public.profiles (id) on delete cascade,
  addressee_id uuid not null references public.profiles (id) on delete cascade,
  accepted     boolean not null default false,
  created_at   timestamptz not null default now(),
  primary key (requester_id, addressee_id)
);
create index friendships_addressee on public.friendships (addressee_id);

-- ---------------------------------------------------------------------
-- Right rail: events, communities, marketplace categories, announcements
-- ---------------------------------------------------------------------
create table public.events (
  id         uuid primary key default gen_random_uuid(),
  title      text not null,
  subtitle   text not null default '',
  starts_at  timestamptz not null,
  time_label text not null default '',
  image_url  text not null default ''
);
create index events_starts on public.events (starts_at);

create table public.communities (
  id        bigint generated by default as identity primary key,
  name      text not null,
  image_url text not null default ''
);
create table public.community_members (
  community_id bigint not null references public.communities (id) on delete cascade,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  primary key (community_id, user_id)
);
create index community_members_user on public.community_members (user_id);

create view public.community_list with (security_invoker = true) as
  select c.id, c.name, c.image_url,
         (select count(*) from public.community_members m where m.community_id = c.id) as member_count,
         exists (select 1 from public.community_members m where m.community_id = c.id and m.user_id = (select auth.uid())) as joined
  from public.communities c;

create table public.market_categories (
  id        bigint generated by default as identity primary key,
  name      text not null,
  image_url text not null default '',
  sort      int not null default 0
);

create table public.announcements (
  id         uuid primary key default gen_random_uuid(),
  title      text not null,
  image_url  text not null default '',
  link_url   text not null default '',
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Profile extras, daily activity, notifications, feedback
-- ---------------------------------------------------------------------
create table public.daily_activity (
  user_id       uuid not null references public.profiles (id) on delete cascade,
  day           date not null,
  chant_rounds  int not null default 0,
  read_chapters int not null default 0,
  seva_done     int not null default 0,
  primary key (user_id, day)
);
create table public.skills (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  name       text not null,
  level      text not null,
  icon       text not null,
  created_at timestamptz not null default now()
);
create table public.certificates (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  title      text not null,
  issuer     text not null default '',
  level      text not null,
  status     text not null,
  image_url  text,
  created_at timestamptz not null default now()
);
create table public.user_courses (
  id       uuid primary key default gen_random_uuid(),
  user_id  uuid not null references public.profiles (id) on delete cascade,
  title    text not null,
  provider text not null default '',
  progress int not null default 0
);
create table public.user_badges (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  name        text not null,
  description text not null default '',
  icon        text not null default '',
  earned_at   timestamptz not null default now()
);
create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  actor_id   uuid not null references public.profiles (id) on delete cascade,
  text       text not null,
  post_id    uuid references public.posts (id) on delete cascade,
  read       boolean not null default false,
  created_at timestamptz not null default now()
);
create index notifications_user_created on public.notifications (user_id, created_at desc);
create table public.feedback (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references public.profiles (id) on delete set null,
  category   text not null,
  rating     int,
  message    text not null,
  page       text not null default '',
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Row level security: signed-in members only, owners write their own rows.
-- Admin rules, privacy and moderation are layered on by the later files.
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['profiles', 'profile_private', 'posts', 'post_reactions', 'post_comments', 'post_shares',
    'stories', 'friendships', 'events', 'communities', 'community_members', 'market_categories', 'announcements',
    'daily_activity', 'skills', 'certificates', 'user_courses', 'user_badges', 'notifications', 'feedback'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
  -- Readable by every signed-in member.
  foreach t in array array['profiles', 'posts', 'post_reactions', 'post_comments', 'post_shares', 'stories',
    'events', 'communities', 'community_members', 'market_categories', 'announcements', 'skills', 'certificates',
    'user_courses', 'user_badges'] loop
    execute format('create policy "base: members read" on public.%I for select to authenticated using (true)', t);
  end loop;
end $$;

create policy "base: own private read" on public.profile_private for select to authenticated using (id = (select auth.uid()));
create policy "base: own profile update" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "base: own posts insert" on public.posts for insert to authenticated with check (author_id = (select auth.uid()));
create policy "base: own posts update" on public.posts for update to authenticated using (author_id = (select auth.uid()));
create policy "base: own posts delete" on public.posts for delete to authenticated using (author_id = (select auth.uid()));
create policy "base: own reactions" on public.post_reactions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "base: own comments insert" on public.post_comments for insert to authenticated with check (author_id = (select auth.uid()));
create policy "base: own comments delete" on public.post_comments for delete to authenticated using (author_id = (select auth.uid()));
create policy "base: own shares insert" on public.post_shares for insert to authenticated with check (user_id = (select auth.uid()));
create policy "base: own stories insert" on public.stories for insert to authenticated with check (user_id = (select auth.uid()));
create policy "base: own stories delete" on public.stories for delete to authenticated using (user_id = (select auth.uid()));
create policy "base: friendships of mine" on public.friendships for all to authenticated
  using ((select auth.uid()) in (requester_id, addressee_id)) with check ((select auth.uid()) in (requester_id, addressee_id));
create policy "base: own community membership" on public.community_members for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "base: own daily activity" on public.daily_activity for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "base: own skills" on public.skills for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "base: own certificates" on public.certificates for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "base: own notifications read" on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy "base: own notifications update" on public.notifications for update to authenticated using (user_id = (select auth.uid()));
create policy "base: own feedback" on public.feedback for insert to authenticated with check (user_id = (select auth.uid()));

grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant select on public.post_feed, public.community_list to authenticated;
revoke all on all tables in schema public from anon;

commit;
