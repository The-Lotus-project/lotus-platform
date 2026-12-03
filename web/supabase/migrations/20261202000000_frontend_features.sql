-- =====================================================================
-- LOTUS: data for the complete website frontend
-- Run once in the Supabase SQL editor (or `supabase db push`), AFTER
-- 20261201000000_creator_applications.sql (uses is_lotus_admin() and
-- can_publish_content()).
-- Safe to re-run. Additive only: no existing table, column or row is
-- dropped or changed in a destructive way.
--
-- Adds:
--   * communities: description / created_by columns, admin create & manage,
--     community_posts (discussions inside a community)
--   * events: description / location / category columns, admin manage
--   * market_listings, market_saved (Marketplace)
--   * reels, reel_likes (Reels)
--   * conversations, conversation_members, messages (Messenger) and RPCs
--   * notifications: members may mark one of their own notifications read
--   * storage buckets: reels (video), market-images
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Communities
-- ---------------------------------------------------------------------
alter table public.communities add column if not exists description text not null default '';
alter table public.communities add column if not exists created_by uuid references auth.users (id) on delete set null;
alter table public.communities add column if not exists created_at timestamptz not null default now();

alter table public.communities enable row level security;

drop policy if exists "communities: read" on public.communities;
create policy "communities: read" on public.communities
  for select to authenticated using (true);

drop policy if exists "communities: admins insert" on public.communities;
create policy "communities: admins insert" on public.communities
  for insert to authenticated with check ((select public.is_lotus_admin()));

drop policy if exists "communities: admins update" on public.communities;
create policy "communities: admins update" on public.communities
  for update to authenticated using ((select public.is_lotus_admin())) with check ((select public.is_lotus_admin()));

drop policy if exists "communities: admins delete" on public.communities;
create policy "communities: admins delete" on public.communities
  for delete to authenticated using ((select public.is_lotus_admin()));

-- Members list on the community page needs to read memberships.
alter table public.community_members enable row level security;
drop policy if exists "community_members: read" on public.community_members;
create policy "community_members: read" on public.community_members
  for select to authenticated using (true);
drop policy if exists "community_members: join self" on public.community_members;
create policy "community_members: join self" on public.community_members
  for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "community_members: leave self" on public.community_members;
create policy "community_members: leave self" on public.community_members
  for delete to authenticated using (user_id = (select auth.uid()) or (select public.is_lotus_admin()));

-- community_id uses the same type as the existing communities.id column.
do $$
declare typ text;
begin
  select format_type(a.atttypid, a.atttypmod) into typ
  from pg_attribute a
  where a.attrelid = 'public.communities'::regclass and a.attname = 'id' and not a.attisdropped;
  execute format($f$
    create table if not exists public.community_posts (
      id           uuid primary key default gen_random_uuid(),
      community_id %s not null references public.communities (id) on delete cascade,
      author_id    uuid not null references public.profiles (id) on delete cascade,
      content      text not null check (char_length(btrim(content)) between 1 and 2000),
      created_at   timestamptz not null default now()
    )$f$, typ);
end;
$$;
create index if not exists community_posts_community_created on public.community_posts (community_id, created_at desc);
create index if not exists community_posts_author on public.community_posts (author_id);

alter table public.community_posts enable row level security;

drop policy if exists "community_posts: read" on public.community_posts;
create policy "community_posts: read" on public.community_posts
  for select to authenticated using (true);

-- Only members of the community may start a discussion.
drop policy if exists "community_posts: members insert" on public.community_posts;
create policy "community_posts: members insert" on public.community_posts
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (
      select 1 from public.community_members m
      where m.community_id = community_posts.community_id and m.user_id = (select auth.uid())
    )
  );

drop policy if exists "community_posts: author or admin delete" on public.community_posts;
create policy "community_posts: author or admin delete" on public.community_posts
  for delete to authenticated using (author_id = (select auth.uid()) or (select public.is_lotus_admin()));

-- ---------------------------------------------------------------------
-- 2. Events (Vedic Calendar)
-- ---------------------------------------------------------------------
alter table public.events add column if not exists description text not null default '';
alter table public.events add column if not exists location text not null default '';
alter table public.events add column if not exists category text not null default 'Festival';

alter table public.events enable row level security;

drop policy if exists "events: read" on public.events;
create policy "events: read" on public.events for select to authenticated using (true);

drop policy if exists "events: admins insert" on public.events;
create policy "events: admins insert" on public.events
  for insert to authenticated with check ((select public.is_lotus_admin()));
drop policy if exists "events: admins update" on public.events;
create policy "events: admins update" on public.events
  for update to authenticated using ((select public.is_lotus_admin())) with check ((select public.is_lotus_admin()));
drop policy if exists "events: admins delete" on public.events;
create policy "events: admins delete" on public.events
  for delete to authenticated using ((select public.is_lotus_admin()));

create index if not exists events_starts_at on public.events (starts_at);

-- ---------------------------------------------------------------------
-- 3. Marketplace
-- ---------------------------------------------------------------------
create table if not exists public.market_listings (
  id           uuid primary key default gen_random_uuid(),
  seller_id    uuid not null references public.profiles (id) on delete cascade,
  -- market_categories.id as text (works whatever type the existing id column uses)
  category_id  text,
  title        text not null check (char_length(btrim(title)) between 3 and 120),
  description  text not null default '' check (char_length(description) <= 3000),
  price        numeric(12, 2) not null check (price >= 0),
  currency     text not null default 'INR' check (currency in ('INR', 'USD', 'EUR', 'GBP')),
  condition    text not null default 'New' check (condition in ('New', 'Like new', 'Used', 'Handmade')),
  location     text not null default '' check (char_length(location) <= 120),
  image_urls   text[] not null default '{}' check (cardinality(image_urls) <= 6),
  status       text not null default 'active' check (status in ('active', 'sold', 'hidden')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists market_listings_status_created on public.market_listings (status, created_at desc);
create index if not exists market_listings_category on public.market_listings (category_id);
create index if not exists market_listings_seller on public.market_listings (seller_id);

alter table public.market_listings enable row level security;

drop policy if exists "market_listings: read" on public.market_listings;
create policy "market_listings: read" on public.market_listings
  for select to authenticated
  using (status <> 'hidden' or seller_id = (select auth.uid()) or (select public.is_lotus_admin()));

drop policy if exists "market_listings: seller insert" on public.market_listings;
create policy "market_listings: seller insert" on public.market_listings
  for insert to authenticated with check (seller_id = (select auth.uid()));

drop policy if exists "market_listings: seller update" on public.market_listings;
create policy "market_listings: seller update" on public.market_listings
  for update to authenticated
  using (seller_id = (select auth.uid()) or (select public.is_lotus_admin()))
  with check (seller_id = (select auth.uid()) or (select public.is_lotus_admin()));

drop policy if exists "market_listings: seller delete" on public.market_listings;
create policy "market_listings: seller delete" on public.market_listings
  for delete to authenticated using (seller_id = (select auth.uid()) or (select public.is_lotus_admin()));

create table if not exists public.market_saved (
  user_id    uuid not null references auth.users (id) on delete cascade,
  listing_id uuid not null references public.market_listings (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, listing_id)
);
create index if not exists market_saved_listing on public.market_saved (listing_id);
alter table public.market_saved enable row level security;
drop policy if exists "market_saved: own" on public.market_saved;
create policy "market_saved: own" on public.market_saved
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------
-- 4. Reels (short videos). Publishing follows the same rule as posts.
-- ---------------------------------------------------------------------
create table if not exists public.reels (
  id          uuid primary key default gen_random_uuid(),
  author_id   uuid not null references public.profiles (id) on delete cascade,
  video_url   text not null,
  caption     text not null default '' check (char_length(caption) <= 300),
  created_at  timestamptz not null default now()
);
create index if not exists reels_created on public.reels (created_at desc);
create index if not exists reels_author on public.reels (author_id);

alter table public.reels enable row level security;
drop policy if exists "reels: read" on public.reels;
create policy "reels: read" on public.reels for select to authenticated using (true);
drop policy if exists "reels: creators insert" on public.reels;
create policy "reels: creators insert" on public.reels
  for insert to authenticated
  with check (author_id = (select auth.uid()) and (select public.can_publish_content()));
drop policy if exists "reels: author or admin delete" on public.reels;
create policy "reels: author or admin delete" on public.reels
  for delete to authenticated using (author_id = (select auth.uid()) or (select public.is_lotus_admin()));

create table if not exists public.reel_likes (
  reel_id    uuid not null references public.reels (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (reel_id, user_id)
);
create index if not exists reel_likes_user on public.reel_likes (user_id);
alter table public.reel_likes enable row level security;
drop policy if exists "reel_likes: read" on public.reel_likes;
create policy "reel_likes: read" on public.reel_likes for select to authenticated using (true);
drop policy if exists "reel_likes: own insert" on public.reel_likes;
create policy "reel_likes: own insert" on public.reel_likes
  for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "reel_likes: own delete" on public.reel_likes;
create policy "reel_likes: own delete" on public.reel_likes
  for delete to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------
-- 5. Messenger
-- ---------------------------------------------------------------------
create table if not exists public.conversations (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id         uuid not null references public.profiles (id) on delete cascade,
  last_read_at    timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
create index if not exists conversation_members_user on public.conversation_members (user_id);

create table if not exists public.messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id       uuid not null references public.profiles (id) on delete cascade,
  body            text not null default '' check (char_length(body) <= 4000),
  image_url       text,
  created_at      timestamptz not null default now(),
  check (char_length(btrim(body)) > 0 or image_url is not null)
);
create index if not exists messages_conversation_created on public.messages (conversation_id, created_at desc);
create index if not exists messages_sender on public.messages (sender_id);

create or replace function public.is_conversation_member(conv uuid, uid uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.conversation_members m where m.conversation_id = conv and m.user_id = uid);
$$;

alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;

drop policy if exists "conversations: members read" on public.conversations;
create policy "conversations: members read" on public.conversations
  for select to authenticated using ((select public.is_conversation_member(id)));

drop policy if exists "conversation_members: members read" on public.conversation_members;
create policy "conversation_members: members read" on public.conversation_members
  for select to authenticated using ((select public.is_conversation_member(conversation_id)));
-- Membership rows are created only by start_direct_conversation(); read markers by mark_conversation_read().

drop policy if exists "messages: members read" on public.messages;
create policy "messages: members read" on public.messages
  for select to authenticated using ((select public.is_conversation_member(conversation_id)));
drop policy if exists "messages: members send" on public.messages;
create policy "messages: members send" on public.messages
  for insert to authenticated
  with check (sender_id = (select auth.uid()) and (select public.is_conversation_member(conversation_id)));
drop policy if exists "messages: sender delete" on public.messages;
create policy "messages: sender delete" on public.messages
  for delete to authenticated using (sender_id = (select auth.uid()));

-- Keep conversations ordered by latest message.
create or replace function public.messages_touch_conversation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.conversations set updated_at = new.created_at where id = new.conversation_id;
  update public.conversation_members set last_read_at = new.created_at
    where conversation_id = new.conversation_id and user_id = new.sender_id;
  return new;
end;
$$;
drop trigger if exists messages_touch_conversation on public.messages;
create trigger messages_touch_conversation after insert on public.messages
  for each row execute function public.messages_touch_conversation();

-- Returns the 1:1 conversation with `other`, creating it if needed.
create or replace function public.start_direct_conversation(other uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  conv uuid;
begin
  if me is null then raise exception 'Please log in again.'; end if;
  if other is null or other = me then raise exception 'Choose someone else to message.'; end if;
  if not exists (select 1 from public.profiles p where p.id = other) then raise exception 'That member does not exist.'; end if;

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
  return conv;
end;
$$;

create or replace function public.mark_conversation_read(conv uuid)
returns void language sql security definer set search_path = '' as $$
  update public.conversation_members set last_read_at = now()
  where conversation_id = conv and user_id = auth.uid();
$$;

create or replace function public.messenger_unread_count()
returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::int
  from public.messages msg
  join public.conversation_members m on m.conversation_id = msg.conversation_id and m.user_id = auth.uid()
  where msg.sender_id <> auth.uid() and msg.created_at > m.last_read_at;
$$;

revoke all on function public.start_direct_conversation(uuid) from public, anon;
revoke all on function public.mark_conversation_read(uuid) from public, anon;
revoke all on function public.messenger_unread_count() from public, anon;
grant execute on function public.start_direct_conversation(uuid) to authenticated;
grant execute on function public.mark_conversation_read(uuid) to authenticated;
grant execute on function public.messenger_unread_count() to authenticated;
grant execute on function public.is_conversation_member(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Notifications: mark one as read (the list already marks all read)
-- ---------------------------------------------------------------------
drop policy if exists "notifications: update own read flag" on public.notifications;
create policy "notifications: update own read flag" on public.notifications
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------
-- 7. Storage buckets (public read, members upload into their own folder)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('reels', 'reels', true, 52428800, array['video/mp4', 'video/webm', 'video/quicktime']),
  ('market-images', 'market-images', true, 8388608, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

drop policy if exists "lotus media: upload own folder" on storage.objects;
create policy "lotus media: upload own folder" on storage.objects
  for insert to authenticated
  with check (
    bucket_id in ('reels', 'market-images')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
drop policy if exists "lotus media: delete own" on storage.objects;
create policy "lotus media: delete own" on storage.objects
  for delete to authenticated
  using (bucket_id in ('reels', 'market-images') and (storage.foldername(name))[1] = (select auth.uid())::text);
