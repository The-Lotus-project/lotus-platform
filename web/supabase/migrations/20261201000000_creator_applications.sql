-- =====================================================================
-- LOTUS: Content Creator Application & Approval System
-- Run once in the Supabase SQL editor (or `supabase db push`).
-- Safe to re-run: every object is created with IF NOT EXISTS / OR REPLACE.
--
-- Adds:
--   * public.admin_users            – who may review applications
--   * public.creator_applications   – one row per application
--   * is_lotus_admin(), can_publish_content()   – helper functions
--   * review_creator_application()  – admin-only status change + in-app notification
--   * RLS on both tables, and a RESTRICTIVE insert policy on public.posts
--     so only approved creators (and admins) can publish posts.
--
-- Reuses the existing tables: auth.users, public.profiles, public.posts,
-- public.notifications (user_id, actor_id, text, post_id, read, created_at).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Administrators
--    Kept in its own table (not a profiles column) so members can never
--    grant themselves admin through the normal "update my profile" policy.
--    Add an admin from the SQL editor:
--      insert into public.admin_users (user_id)
--      select id from auth.users where email = 'admin@example.com';
-- ---------------------------------------------------------------------
create table if not exists public.admin_users (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.admin_users enable row level security;

drop policy if exists "admin_users: read own row" on public.admin_users;
create policy "admin_users: read own row"
  on public.admin_users for select
  to authenticated
  using (user_id = (select auth.uid()));
-- No insert/update/delete policies: only the SQL editor / service role can manage admins.

create or replace function public.is_lotus_admin(uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admin_users a where a.user_id = uid);
$$;

-- ---------------------------------------------------------------------
-- 2. Applications
-- ---------------------------------------------------------------------
create table if not exists public.creator_applications (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references public.profiles (id) on delete cascade,

  -- Section 1: personal information (name/username/email are copied from
  -- the account by a trigger, so they cannot be spoofed by the client)
  full_name           text not null default '',
  username            text not null default '',
  email               text not null default '',
  country             text not null check (char_length(btrim(country)) between 2 and 80),
  state_city          text not null check (char_length(btrim(state_city)) between 2 and 120),

  -- Sections 2–4: multi-select answers
  spiritual_interests text[] not null check (
    cardinality(spiritual_interests) >= 1 and spiritual_interests <@ array[
      'Vedic Knowledge','Bhagavad Gita','Srimad Bhagavatam','Bhakti Yoga',
      'Vedic Culture','Meditation & Yoga','Spiritual Education','Kirtan & Bhajan'
    ]::text[]),
  content_categories  text[] not null check (
    cardinality(content_categories) >= 1 and content_categories <@ array[
      'Articles','Educational Content','Spiritual Videos','Devotional Music',
      'Scriptural Discussions','Personal Experiences','Community Activities',
      'Government & Public Awareness'
    ]::text[]),
  content_sources     text[] not null check (
    cardinality(content_sources) >= 1 and content_sources <@ array[
      'Vedic Scriptures','Authentic Books','Official Government Websites',
      'Academic Research','Verified Educational Sources','Personal Experience',
      'Original Content'
    ]::text[]),

  -- Section 5 + submission: all must be true
  declarations_accepted boolean not null check (declarations_accepted),
  accuracy_confirmed    boolean not null check (accuracy_confirmed),

  -- Additional information (optional, max 500 chars)
  motivation          text not null default '' check (char_length(motivation) <= 500),

  -- Review
  status              text not null default 'pending'
                      check (status in ('pending','under_review','approved','rejected')),
  rejection_reason    text check (rejection_reason is null or char_length(rejection_reason) <= 1000),
  reviewed_by         uuid references auth.users (id) on delete set null,
  reviewed_at         timestamptz,

  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),

  constraint creator_applications_reason_when_rejected
    check (status <> 'rejected' or char_length(btrim(coalesce(rejection_reason, ''))) > 0)
);

-- One open (pending / under review) or approved application per member.
-- A rejected member may apply again.
create unique index if not exists creator_applications_one_active
  on public.creator_applications (user_id)
  where status in ('pending','under_review','approved');

create index if not exists creator_applications_user_created
  on public.creator_applications (user_id, created_at desc);
create index if not exists creator_applications_status_created
  on public.creator_applications (status, created_at desc);
create index if not exists creator_applications_reviewed_by
  on public.creator_applications (reviewed_by);

-- Fill identity fields from the account and force a fresh "pending" state.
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
  new.status           := 'pending';
  new.rejection_reason := null;
  new.reviewed_by      := null;
  new.reviewed_at      := null;
  new.created_at       := now();
  new.updated_at       := now();
  new.country          := btrim(new.country);
  new.state_city       := btrim(new.state_city);
  new.motivation       := btrim(coalesce(new.motivation, ''));
  return new;
end;
$$;

drop trigger if exists creator_applications_before_insert on public.creator_applications;
create trigger creator_applications_before_insert
  before insert on public.creator_applications
  for each row execute function public.creator_applications_before_insert();

-- ---------------------------------------------------------------------
-- 3. RLS: members see and create only their own; admins see all.
--    Nobody updates rows directly – status changes go through
--    review_creator_application(), which checks for admin.
-- ---------------------------------------------------------------------
alter table public.creator_applications enable row level security;

drop policy if exists "creator_applications: read own or admin" on public.creator_applications;
create policy "creator_applications: read own or admin"
  on public.creator_applications for select
  to authenticated
  using (user_id = (select auth.uid()) or (select public.is_lotus_admin()));

drop policy if exists "creator_applications: insert own pending" on public.creator_applications;
create policy "creator_applications: insert own pending"
  on public.creator_applications for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'pending'
    and reviewed_by is null
    and reviewed_at is null
  );

revoke update, delete on public.creator_applications from anon, authenticated;
grant select, insert on public.creator_applications to authenticated;

-- ---------------------------------------------------------------------
-- 4. Who may publish
-- ---------------------------------------------------------------------
create or replace function public.can_publish_content(uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select uid is not null and (
    exists (select 1 from public.admin_users a where a.user_id = uid)
    or exists (
      select 1 from public.creator_applications c
      where c.user_id = uid and c.status = 'approved'
    )
  );
$$;

-- RESTRICTIVE policies are AND-ed with the existing permissive insert policy
-- on posts, so this only adds the creator requirement and keeps every other rule.
drop policy if exists "posts: only approved creators publish" on public.posts;
create policy "posts: only approved creators publish"
  on public.posts
  as restrictive
  for insert
  to authenticated
  with check ((select public.can_publish_content()));

-- ---------------------------------------------------------------------
-- 5. Admin review (approve / reject / under review / back to pending)
--    Sends an in-app notification on approval or rejection.
-- ---------------------------------------------------------------------

-- System notifications have no member as the actor ("LOTUS" is shown instead).
alter table public.notifications alter column actor_id drop not null;

create or replace function public.review_creator_application(
  p_application_id uuid,
  p_status         text,
  p_reason         text default null
)
returns public.creator_applications
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := auth.uid();
  v_row   public.creator_applications;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if v_admin is null or not public.is_lotus_admin(v_admin) then
    raise exception 'Only LOTUS administrators can review creator applications.'
      using errcode = '42501';
  end if;

  if p_status not in ('pending','under_review','approved','rejected') then
    raise exception 'Unknown status: %', p_status using errcode = '22023';
  end if;

  if p_status = 'rejected' and v_reason is null then
    raise exception 'Please give a reason for the rejection.' using errcode = '22023';
  end if;

  update public.creator_applications c
     set status           = p_status,
         rejection_reason = case when p_status = 'rejected' then left(v_reason, 1000) else null end,
         reviewed_by      = case when p_status = 'pending' then null else v_admin end,
         reviewed_at      = case when p_status = 'pending' then null else now() end,
         updated_at       = now()
   where c.id = p_application_id
  returning * into v_row;

  if not found then
    raise exception 'Application not found.' using errcode = 'P0002';
  end if;

  if p_status = 'approved' then
    insert into public.notifications (user_id, actor_id, text)
    values (v_row.user_id, null,
      'approved your Content Creator application. Hare Krishna! You can now publish posts on LOTUS. 🙏');
  elsif p_status = 'rejected' then
    insert into public.notifications (user_id, actor_id, text)
    values (v_row.user_id, null,
      'could not approve your Content Creator application. Reason: '
      || rtrim(left(v_reason, 400), '. ') || '. You may update your details and apply again from the + button.');
  end if;

  return v_row;
end;
$$;

revoke all on function public.review_creator_application(uuid, text, text) from public, anon;
grant execute on function public.review_creator_application(uuid, text, text) to authenticated;
grant execute on function public.is_lotus_admin(uuid) to authenticated;
grant execute on function public.can_publish_content(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 6. OPTIONAL – approve members who already published before this change,
--    so their posting is not interrupted. Uncomment to run.
-- ---------------------------------------------------------------------
-- insert into public.creator_applications
--   (user_id, country, state_city, spiritual_interests, content_categories,
--    content_sources, declarations_accepted, accuracy_confirmed, motivation)
-- select distinct p.author_id, 'Not provided', 'Not provided',
--        array['Bhakti Yoga'], array['Articles'], array['Original Content'],
--        true, true, 'Approved automatically: published before creator applications existed.'
-- from public.posts p
-- join auth.users u on u.id = p.author_id and u.email_confirmed_at is not null
-- where not exists (select 1 from public.creator_applications c
--                   where c.user_id = p.author_id and c.status in ('pending','under_review','approved'));
-- update public.creator_applications
--    set status = 'approved', reviewed_at = now()
--  where motivation like 'Approved automatically:%' and status = 'pending';
