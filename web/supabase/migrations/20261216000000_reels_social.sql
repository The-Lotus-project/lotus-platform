-- =====================================================================
-- LOTUS: Reels reactions, comments and Saved reels (16 Dec 2026 update from SPS)
--
-- Kit file 14. Run AFTER 20261214000000_privacy_creators_marketplace.sql
-- (kit file 13). Safe to re-run. It deletes no member, reel, like or file.
-- Changes to existing rows: every existing reel like becomes the reaction
-- "like" (nothing is lost).
--
-- 1. Reactions: reels use the same six reactions as posts
--    (namaste, like, love, wow, om, lotus). One reaction per member per reel,
--    kept in the existing reel_likes table (new column "type").
-- 2. Comments on reels (reel_comments): members comment on reels they can see.
--    The commenter, the reel's author and LOTUS admins can delete a comment.
--    Up to 200 reel comments per member per day.
-- 3. Saved reels (reel_saves): each member's own list (Settings > Reels settings).
--    Nobody else can see what a member saved.
-- 4. reels.audio_mixed: true when the added audio is already mixed into the
--    video file (reels made after this update, with the two volume sliders).
--    Then the app plays the video's sound only.
-- Both new tables follow the Main Website Switch like every other table.
-- =====================================================================

begin;

-- 1. Reactions ---------------------------------------------------------
alter table public.reel_likes add column if not exists type text not null default 'like';
select public.lotus_add_check('public.reel_likes', 'reel_likes_type_allowed',
  $c$type in ('namaste', 'like', 'love', 'wow', 'om', 'lotus')$c$);

-- Changing your reaction (for example Like -> Om) is an update of your own row.
drop policy if exists "reel_likes: own update" on public.reel_likes;
create policy "reel_likes: own update" on public.reel_likes for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "reel_likes: visible reels only (update)" on public.reel_likes;
create policy "reel_likes: visible reels only (update)" on public.reel_likes as restrictive for update to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.reels r where r.id = reel_likes.reel_id));
grant select, insert, update, delete on public.reel_likes to authenticated;

-- 2. Comments ----------------------------------------------------------
create table if not exists public.reel_comments (
  id         uuid primary key default gen_random_uuid(),
  reel_id    uuid not null references public.reels (id) on delete cascade,
  author_id  uuid not null references public.profiles (id) on delete cascade,
  body       text not null,
  created_at timestamptz not null default now()
);
create index if not exists reel_comments_reel on public.reel_comments (reel_id, created_at);
create index if not exists reel_comments_author on public.reel_comments (author_id, created_at desc);

create or replace function public.reel_comments_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  new.body := btrim(coalesce(new.body, ''));
  if char_length(new.body) not between 1 and 1000 then
    raise exception 'A comment is 1 to 1000 characters.' using errcode = '23514';
  end if;
  if tg_op = 'INSERT' then
    if v_uid is not null and not public.is_lotus_admin(v_uid) then
      if new.author_id <> v_uid then raise exception 'You can only comment as yourself.' using errcode = '42501'; end if;
      perform public.lotus_rate_limit(
        (select count(*) from public.reel_comments c where c.author_id = v_uid and c.created_at > now() - interval '1 day'),
        200, 'reel comments per day');
    end if;
    new.created_at := now();
  end if;
  return new;
end $$;
drop trigger if exists reel_comments_guard on public.reel_comments;
create trigger reel_comments_guard before insert on public.reel_comments
  for each row execute function public.reel_comments_guard();

alter table public.reel_comments enable row level security;
-- Comments are seen where the reel is seen (the reels rules decide: hidden reels, blocked members).
drop policy if exists "reel_comments: read with the reel" on public.reel_comments;
create policy "reel_comments: read with the reel" on public.reel_comments for select to authenticated
  using (exists (select 1 from public.reels r where r.id = reel_comments.reel_id)
         and not public.is_blocked_between(author_id, (select auth.uid())));
drop policy if exists "reel_comments: own insert on visible reels" on public.reel_comments;
create policy "reel_comments: own insert on visible reels" on public.reel_comments for insert to authenticated
  with check (author_id = (select auth.uid()) and exists (select 1 from public.reels r where r.id = reel_comments.reel_id));
drop policy if exists "reel_comments: author, reel author or admin delete" on public.reel_comments;
create policy "reel_comments: author, reel author or admin delete" on public.reel_comments for delete to authenticated
  using (
    author_id = (select auth.uid()) or (select public.is_lotus_admin())
    or exists (select 1 from public.reels r where r.id = reel_comments.reel_id and r.author_id = (select auth.uid()))
  );
grant select, insert, delete on public.reel_comments to authenticated;

-- 3. Saved reels -------------------------------------------------------
create table if not exists public.reel_saves (
  reel_id    uuid not null references public.reels (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (reel_id, user_id)
);
create index if not exists reel_saves_user on public.reel_saves (user_id, created_at desc);
alter table public.reel_saves enable row level security;
drop policy if exists "reel_saves: own" on public.reel_saves;
create policy "reel_saves: own" on public.reel_saves for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "reel_saves: visible reels only" on public.reel_saves;
create policy "reel_saves: visible reels only" on public.reel_saves as restrictive for insert to authenticated
  with check (exists (select 1 from public.reels r where r.id = reel_saves.reel_id));
grant select, insert, delete on public.reel_saves to authenticated;

-- 4. Mixed audio -------------------------------------------------------
alter table public.reels add column if not exists audio_mixed boolean not null default false;

-- Main Website Switch + no anonymous access, as for every LOTUS table -------
do $$
declare t text;
begin
  foreach t in array array['reel_comments', 'reel_saves'] loop
    execute format('revoke all on public.%I from anon', t);
  end loop;
  if to_regprocedure('public.lotus_access_ok()') is null then return; end if;
  foreach t in array array['reel_comments', 'reel_saves'] loop
    execute format('drop policy if exists "lotus: website on and account active" on public.%I', t);
    execute format(
      'create policy "lotus: website on and account active" on public.%I as restrictive for all to authenticated '
      'using ((select public.lotus_access_ok())) with check ((select public.lotus_access_ok()))', t);
  end loop;
end $$;

commit;
