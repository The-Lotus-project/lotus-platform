-- =====================================================================
-- LOTUS UI/UX update (7 Dec 2026). Additive and safe to run twice.
-- Deletes, truncates and overwrites nothing.
--
--  1. featured_items: administrators pin communities, events and
--     marketplace listings to the right sidebar (set_featured()).
--  2. Advertisements: at most three (announcements.kind = 'advertisement').
--  3. Video posts: posts.video_url (files in the existing 'reels' bucket),
--     and post_feed gains the column.
--  4. Profiles: links (up to 5) and roles chosen from the LOTUS role list
--     (up to 3, stored in profiles.role as "Devotee, Student").
--  5. activity_hidden: members remove items from their own Activity.
--  6. The website switch / suspension rule on the new tables.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1. Featured (pinned) items for the right sidebar
-- ---------------------------------------------------------------------
create table if not exists public.featured_items (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('community', 'event', 'listing')),
  item_id    text not null,  -- text: community/event/listing ids are uuid in some projects, bigint in others
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (kind, item_id)
);
alter table public.featured_items enable row level security;
revoke all on public.featured_items from anon, authenticated;
grant select, insert, delete on public.featured_items to authenticated;

drop policy if exists "featured_items: members read" on public.featured_items;
create policy "featured_items: members read" on public.featured_items
  for select to authenticated using (true);
drop policy if exists "featured_items: admins add" on public.featured_items;
create policy "featured_items: admins add" on public.featured_items
  for insert to authenticated with check ((select public.is_lotus_admin()));
drop policy if exists "featured_items: admins remove" on public.featured_items;
create policy "featured_items: admins remove" on public.featured_items
  for delete to authenticated using ((select public.is_lotus_admin()));

drop trigger if exists lotus_audit on public.featured_items;
create trigger lotus_audit after insert or delete on public.featured_items
  for each row execute function public.lotus_audit_trigger('featured');

drop function if exists public.set_featured(text, uuid, boolean);
create or replace function public.set_featured(p_kind text, p_item text, p_featured boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.is_lotus_admin(auth.uid()) then
    raise exception 'Only LOTUS administrators can pin items.' using errcode = '42501';
  end if;
  if p_kind not in ('community', 'event', 'listing') or coalesce(btrim(p_item), '') = '' then
    raise exception 'Choose a community, event or listing.' using errcode = '22023';
  end if;
  if p_featured then
    if (p_kind = 'community' and not exists (select 1 from public.communities where id::text = p_item))
       or (p_kind = 'event' and not exists (select 1 from public.events where id::text = p_item))
       or (p_kind = 'listing' and not exists (select 1 from public.market_listings where id::text = p_item)) then
      raise exception 'That item no longer exists.' using errcode = 'P0002';
    end if;
    insert into public.featured_items (kind, item_id) values (p_kind, p_item)
    on conflict (kind, item_id) do nothing;
  else
    delete from public.featured_items where kind = p_kind and item_id = p_item;
  end if;
end $$;
revoke all on function public.set_featured(text, text, boolean) from public, anon;
grant execute on function public.set_featured(text, text, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- 2. At most three advertisements
-- ---------------------------------------------------------------------
create or replace function public.announcements_ad_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.kind = 'advertisement' and (tg_op = 'INSERT' or old.kind is distinct from 'advertisement') then
    perform pg_advisory_xact_lock(hashtext('lotus.advertisements'));
    if (select count(*) from public.announcements a where a.kind = 'advertisement' and a.id <> new.id) >= 3 then
      raise exception 'LOTUS can have at most three advertisements. Remove one before adding another.' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists announcements_ad_limit on public.announcements;
create trigger announcements_ad_limit before insert or update of kind on public.announcements
  for each row execute function public.announcements_ad_limit();

-- ---------------------------------------------------------------------
-- 3. Video posts
-- ---------------------------------------------------------------------
alter table public.posts add column if not exists video_url text not null default '';

-- The original production check (posts_not_empty: text or photos) also accepts a video-only post now.
-- Existing rows already pass the old rule, so they pass the new one.
do $$
begin
  if exists (select 1 from pg_constraint where conname = 'posts_not_empty' and conrelid = 'public.posts'::regclass) then
    alter table public.posts drop constraint posts_not_empty;
    alter table public.posts add constraint posts_not_empty
      check (char_length(content) > 0 or cardinality(image_urls) > 0 or video_url <> '');
  end if;
end $$;

-- Same rules as before, plus: a post may be just a video; the video must be
-- uploaded through LOTUS into the author's own folder of the 'reels' bucket.
create or replace function public.posts_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_admin boolean := public.is_lotus_admin(v_uid);
begin
  new.content := coalesce(new.content, '');
  new.image_urls := coalesce(new.image_urls, '{}');
  new.video_url := coalesce(new.video_url, '');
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
    if new.content is distinct from old.content or new.image_urls is distinct from old.image_urls
       or new.video_url is distinct from old.video_url then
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

-- post_feed gains video_url as its last column (existing columns unchanged).
create or replace view public.post_feed with (security_invoker = true) as
SELECT p.id,
    p.author_id,
    p.content,
    p.image_urls,
    p.created_at,
    p.updated_at,
    p.edited_at,
    p.visibility,
    (p.hidden_at IS NOT NULL) AS is_hidden,
    pr.username,
    pr.full_name,
    pr.avatar_url,
    pr.is_verified,
    COALESCE(rc.counts, '{}'::jsonb) AS reaction_counts,
    (COALESCE(cc.n, (0)::bigint))::integer AS comment_count,
    (COALESCE(sc.n, (0)::bigint))::integer AS share_count,
    p.video_url
   FROM ((((public.posts p
     JOIN public.profiles pr ON ((pr.id = p.author_id)))
     LEFT JOIN LATERAL ( SELECT jsonb_object_agg(t.type, t.n) AS counts
           FROM ( SELECT r.type,
                    count(*) AS n
                   FROM public.post_reactions r
                  WHERE (r.post_id = p.id)
                  GROUP BY r.type) t) rc ON (true))
     LEFT JOIN LATERAL ( SELECT count(*) AS n
           FROM public.post_comments c
          WHERE ((c.post_id = p.id) AND (c.hidden_at IS NULL))) cc ON (true))
     LEFT JOIN LATERAL ( SELECT count(DISTINCT s.user_id) AS n
           FROM public.post_shares s
          WHERE (s.post_id = p.id)) sc ON (true));

-- ---------------------------------------------------------------------
-- 4. Profile links and roles
-- ---------------------------------------------------------------------
alter table public.profiles add column if not exists links text[] not null default '{}';

create or replace function public.lotus_profile_roles()
returns text[] language sql immutable set search_path = '' as $$
  select array['Devotee', 'Sannyasi', 'Vanaprasthi (Retired)', 'Bhaktisasthi', 'Philosopher', 'Guru',
               'President', 'King', 'Queen', 'Prince', 'Princess', 'Leader', 'Minister', 'Student',
               'Teacher', 'Government Official', 'Judge', 'MLA', 'Householder', 'Housewife',
               'Yogi (Meditator)', 'Brahmana', 'Defender', 'Worker', 'Artist & Creator']::text[];
$$;
grant execute on function public.lotus_profile_roles() to authenticated;

-- Members' own edits only (the sign-up trigger and the SQL editor are trusted),
-- and only for what changed, so older rows never block an unrelated edit.
create or replace function public.profiles_ui_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_roles text[];
  v_link  text;
begin
  new.links := coalesce(new.links, '{}');
  if auth.uid() is null then return new; end if;
  if tg_op = 'INSERT' or new.links is distinct from old.links then
    if cardinality(new.links) > 5 then
      raise exception 'A profile can have at most 5 links.' using errcode = '23514';
    end if;
    foreach v_link in array new.links loop
      if v_link !~* '^https?://[^\s]+$' or char_length(v_link) > 200 then
        raise exception 'Links must start with http:// or https:// (200 characters at most).' using errcode = '23514';
      end if;
    end loop;
  end if;
  if tg_op = 'UPDATE' and new.role is distinct from old.role and coalesce(new.role, '') <> '' then
    v_roles := array(select btrim(x) from unnest(string_to_array(new.role, ',')) x where btrim(x) <> '');
    if cardinality(v_roles) > 3 then
      raise exception 'Choose up to three roles.' using errcode = '23514';
    end if;
    if not (v_roles <@ public.lotus_profile_roles()) then
      raise exception 'Please choose your role from the LOTUS list.' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists profiles_ui_guard on public.profiles;
create trigger profiles_ui_guard before insert or update on public.profiles
  for each row execute function public.profiles_ui_guard();

-- ---------------------------------------------------------------------
-- 5. Activity items a member removed from their own Activity
-- ---------------------------------------------------------------------
create table if not exists public.activity_hidden (
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  item_key   text not null check (item_key ~ '^[a-z][0-9a-zA-Z-]{1,80}$'),
  created_at timestamptz not null default now(),
  primary key (user_id, item_key)
);
alter table public.activity_hidden enable row level security;
revoke all on public.activity_hidden from anon, authenticated;
grant select, insert, delete on public.activity_hidden to authenticated;

drop policy if exists "activity_hidden: members read" on public.activity_hidden;
create policy "activity_hidden: members read" on public.activity_hidden
  for select to authenticated using (true);
drop policy if exists "activity_hidden: own add" on public.activity_hidden;
create policy "activity_hidden: own add" on public.activity_hidden
  for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "activity_hidden: own remove" on public.activity_hidden;
create policy "activity_hidden: own remove" on public.activity_hidden
  for delete to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------
-- 6. Website switch and suspensions apply to the new tables too
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  if to_regprocedure('public.lotus_access_ok()') is null then return; end if;
  foreach t in array array['featured_items', 'activity_hidden'] loop
    execute format('drop policy if exists "lotus: website on and account active" on public.%I', t);
    execute format(
      'create policy "lotus: website on and account active" on public.%I as restrictive for all to authenticated '
      'using ((select public.lotus_access_ok())) with check ((select public.lotus_access_ok()))', t);
  end loop;
end $$;

commit;
