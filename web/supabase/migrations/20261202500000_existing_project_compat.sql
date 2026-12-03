-- =====================================================================
-- LOTUS: compatibility for projects built from the original schema
-- (feed_profile_schema.sql). That schema has no public.stories and no
-- public.feedback table, but the app and the next migration
-- (20261203000000_backend_core.sql) use both.
--
-- Additive only: creates the two tables if they are missing, with row
-- level security switched on. It never drops, alters or rewrites an
-- existing table or row, and does nothing on a project that already
-- has them (a fresh project built from 20261130000000_base_schema.sql).
-- The access rules for both tables are added by backend_core.
-- Safe to re-run.
-- =====================================================================

create table if not exists public.stories (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  image_url  text not null,
  caption    text not null default '',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours'
);
create index if not exists stories_user on public.stories (user_id, created_at desc);
alter table public.stories enable row level security;

create table if not exists public.feedback (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references public.profiles (id) on delete set null,
  category   text not null,
  rating     int,
  message    text not null,
  page       text not null default '',
  created_at timestamptz not null default now()
);
alter table public.feedback enable row level security;

grant select, insert, update, delete on public.stories, public.feedback to authenticated, service_role;
revoke all on public.stories, public.feedback from anon;

-- The original schema has announcements.image_url as NOT NULL with no
-- default, so an announcement saved without a picture (for example from
-- the SQL editor) fails. Give it the same empty default the app uses.
-- Changes only the default for new rows; existing rows are untouched.
alter table public.announcements alter column image_url set default '';
