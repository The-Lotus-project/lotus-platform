-- =====================================================================
-- LOTUS: Revenue & Monetization (master spec stage 3, Parts 16 and 17)
--
-- Run AFTER 20261211000000_communities.sql (kit file 10). This is kit
-- file 11. Additive and safe to re-run: it adds columns, seven tables and
-- functions, widens two checks and replaces two functions with versions that
-- keep every earlier rule. It deletes or rewrites no existing row.
--
-- No payment is taken anywhere: LOTUS has no payment provider connected.
-- Money is only RECORDED here by authorised finance administrators, and every
-- amount stays "recorded" (unverified) until a finance manager verifies it
-- against a bank or provider statement. Reports keep the two apart.
--
-- What it adds
--  1. Finance access: admin_users.finance_role ('none', 'viewer', 'manager').
--     Super Admins always have full finance access and are the only ones who
--     grant it. Other admins see no financial data.
--  2. Advertising (approved model: advertisement-first, balanced):
--     advertisers, ad_campaigns (placement, dates, budget, pricing, payment
--     status, active/paused/ended), and per-day impression and click counts.
--     Counts are unique members per ad per day; no member identity is kept.
--     Feed advertisements: announcements.placement 'feed', shown in the main
--     feed at most once every N posts (admin setting, 6 to 30, default 10).
--     The right sidebar keeps its maximum of three advertisements.
--     Members can report an advertisement.
--  3. Financial records (finance_entries): revenue by source, refunds, taxes,
--     payment gateway fees, and expenses by category, with company operations,
--     infrastructure, development, marketing, founder compensation and reserve
--     kept separate. Entries are never deleted: they are voided, with reason.
--  4. Allocation rules (finance_allocation_rules): percentages are not
--     hard-coded. A finance manager proposes, a Super Admin approves.
--  5. revenue_summary(): gross, refunds, taxes, fees, net revenue, expenses by
--     category and the indicative allocation of net revenue, verified and
--     unverified shown separately.
--  Every change is written to admin_audit_log.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Finance access
-- ---------------------------------------------------------------------
alter table public.admin_users add column if not exists finance_role text not null default 'none';
select public.lotus_add_check('public.admin_users', 'admin_users_finance_role_allowed', $c$finance_role in ('none', 'viewer', 'manager')$c$);

-- p_manage = false: may see financial data; true: may record and change it.
create or replace function public.is_finance_admin(p_manage boolean default false, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select p_user is not null and (
    public.is_lotus_super_admin(p_user)
    or exists (select 1 from public.admin_users a
               where a.user_id = p_user
                 and (a.finance_role = 'manager' or (not p_manage and a.finance_role = 'viewer'))));
$$;
revoke all on function public.is_finance_admin(boolean, uuid) from public, anon;
grant execute on function public.is_finance_admin(boolean, uuid) to authenticated;

create or replace function public.set_finance_role(p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_old text;
begin
  if not public.is_lotus_super_admin(auth.uid()) then
    raise exception 'Only a Super Admin can give finance access.' using errcode = '42501';
  end if;
  if p_role not in ('none', 'viewer', 'manager') then
    raise exception 'Unknown finance role.' using errcode = '22023';
  end if;
  select finance_role into v_old from public.admin_users where user_id = p_user;
  if not found then raise exception 'Only LOTUS administrators can get finance access.' using errcode = 'P0002'; end if;
  update public.admin_users set finance_role = p_role where user_id = p_user;
  perform public.lotus_audit('finance.set_role', 'admin_user', p_user::text, jsonb_build_object('from', v_old, 'to', p_role));
end $$;
revoke all on function public.set_finance_role(uuid, text) from public, anon;
grant execute on function public.set_finance_role(uuid, text) to authenticated;

-- Who has finance access (Super Admins and finance admins only).
create or replace function public.finance_team()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_finance_admin(false) then
    raise exception 'Finance access is needed.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('userId', a.user_id, 'role', a.role, 'financeRole',
             case when a.role = 'super_admin' then 'manager' else a.finance_role end,
             'username', p.username, 'fullName', p.full_name) order by a.role desc, p.full_name)
    from public.admin_users a left join public.profiles p on p.id = a.user_id), '[]'::jsonb);
end $$;
revoke all on function public.finance_team() from public, anon;
grant execute on function public.finance_team() to authenticated;

-- ---------------------------------------------------------------------
-- 2. Advertisers and campaigns
-- ---------------------------------------------------------------------
create table if not exists public.advertisers (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (char_length(btrim(name)) between 2 and 120),
  kind         text not null default 'business' check (kind in ('business', 'brand', 'community', 'individual', 'nonprofit')),
  contact_name text not null default '' check (char_length(contact_name) <= 120),
  email        text not null default '' check (char_length(email) <= 200),
  phone        text not null default '' check (char_length(phone) <= 40),
  website      text not null default '' check (public.lotus_safe_url(website)),
  gst_number   text not null default '' check (char_length(gst_number) <= 20),
  notes        text not null default '' check (char_length(notes) <= 2000),
  status       text not null default 'active' check (status in ('active', 'inactive')),
  created_by   uuid references auth.users (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists public.ad_campaigns (
  id             uuid primary key default gen_random_uuid(),
  advertiser_id  uuid not null references public.advertisers (id) on delete restrict,
  name           text not null check (char_length(btrim(name)) between 2 and 120),
  kind           text not null default 'direct' check (kind in ('direct', 'sponsored_post', 'brand_partnership', 'community_campaign', 'business')),
  placement      text not null default 'right_rail' check (placement in ('right_rail', 'feed', 'both')),
  status         text not null default 'draft' check (status in ('draft', 'active', 'paused', 'ended')),
  starts_on      date,
  ends_on        date,
  pricing        text not null default 'fixed' check (pricing in ('fixed', 'cpm', 'cpc', 'free')),
  rate_inr       numeric(12, 2) not null default 0 check (rate_inr >= 0),
  budget_inr     numeric(14, 2) not null default 0 check (budget_inr >= 0),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'invoiced', 'paid', 'refunded', 'waived')),
  invoice_ref    text not null default '' check (char_length(invoice_ref) <= 60),
  notes          text not null default '' check (char_length(notes) <= 2000),
  created_by     uuid references auth.users (id) on delete set null default auth.uid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);
create index if not exists ad_campaigns_advertiser on public.ad_campaigns (advertiser_id);

create or replace function public.revenue_touch()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.created_at := old.created_at; new.created_by := old.created_by;
  else
    new.created_at := now(); new.created_by := coalesce(auth.uid(), new.created_by);
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists revenue_touch on public.advertisers;
create trigger revenue_touch before insert or update on public.advertisers for each row execute function public.revenue_touch();
drop trigger if exists revenue_touch on public.ad_campaigns;
create trigger revenue_touch before insert or update on public.ad_campaigns for each row execute function public.revenue_touch();

-- Advertisement creatives (announcements) can belong to a campaign.
alter table public.announcements add column if not exists campaign_id uuid references public.ad_campaigns (id) on delete set null;

-- Feed advertisements: placement 'feed'. The right sidebar keeps its maximum of three.
do $$
begin
  if exists (select 1 from pg_constraint where conname = 'announcements_placement_allowed' and conrelid = 'public.announcements'::regclass) then
    alter table public.announcements drop constraint announcements_placement_allowed;
  end if;
end $$;
select public.lotus_add_check('public.announcements', 'announcements_placement_allowed', $c$placement in ('right_rail', 'feed')$c$);
select public.lotus_add_check('public.announcements', 'announcements_feed_is_ad', $c$placement = 'right_rail' or kind = 'advertisement'$c$);

create or replace function public.announcements_ad_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.kind = 'advertisement' and coalesce(new.placement, 'right_rail') = 'right_rail'
     and (tg_op = 'INSERT' or old.kind is distinct from 'advertisement' or old.placement is distinct from new.placement) then
    perform pg_advisory_xact_lock(hashtext('lotus.advertisements'));
    if (select count(*) from public.announcements a
        where a.kind = 'advertisement' and a.placement = 'right_rail' and a.id <> new.id) >= 3 then
      raise exception 'The right sidebar can have at most three advertisements. Remove one before adding another.' using errcode = '23514';
    end if;
  end if;
  if new.kind = 'advertisement' and new.placement = 'feed'
     and (tg_op = 'INSERT' or old.placement is distinct from 'feed') then
    perform pg_advisory_xact_lock(hashtext('lotus.feed_advertisements'));
    if (select count(*) from public.announcements a where a.kind = 'advertisement' and a.placement = 'feed' and a.id <> new.id) >= 10 then
      raise exception 'LOTUS keeps at most ten feed advertisements. Remove one before adding another.' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists announcements_ad_limit on public.announcements;
create trigger announcements_ad_limit before insert or update of kind, placement on public.announcements
  for each row execute function public.announcements_ad_limit();

-- Balanced feed: at most one advertisement every N posts (admin setting).
insert into public.app_settings (key, value) values ('feed_ad_every', '10') on conflict (key) do nothing;

create or replace function public.feed_ad_every()
returns int language sql stable security definer set search_path = '' as $$
  select coalesce((select case when s.value ~ '^[0-9]+$' then s.value::int end from public.app_settings s where s.key = 'feed_ad_every'), 10);
$$;
revoke all on function public.feed_ad_every() from public, anon;
grant execute on function public.feed_ad_every() to authenticated;

create or replace function public.set_feed_ad_every(p_every int)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_lotus_admin(auth.uid()) then
    raise exception 'Only LOTUS administrators can change advertising settings.' using errcode = '42501';
  end if;
  if p_every is null or (p_every <> 0 and p_every not between 6 and 30) then
    raise exception 'Choose one advertisement every 6 to 30 posts, or 0 for none.' using errcode = '22023';
  end if;
  insert into public.app_settings (key, value, updated_at) values ('feed_ad_every', p_every::text, now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
  perform public.lotus_audit('ads.feed_frequency', 'setting', 'feed_ad_every', jsonb_build_object('every', p_every));
end $$;
revoke all on function public.set_feed_ad_every(int) from public, anon;
grant execute on function public.set_feed_ad_every(int) to authenticated;

-- ---------------------------------------------------------------------
-- 3. Impressions and clicks (unique members per ad per day, anonymous)
-- ---------------------------------------------------------------------
create table if not exists public.ad_daily_stats (
  ad_id       uuid not null references public.announcements (id) on delete cascade,
  day         date not null,
  impressions int not null default 0,
  clicks      int not null default 0,
  primary key (ad_id, day)
);
-- One row per (ad, day, kind, one-way hash of the member): counts each member once a day.
-- Rows older than two days are removed as new events arrive.
create table if not exists public.ad_event_seen (
  ad_id  uuid not null references public.announcements (id) on delete cascade,
  day    date not null,
  kind   text not null check (kind in ('impression', 'click')),
  viewer text not null,
  primary key (ad_id, day, kind, viewer)
);

create or replace function public.record_ad_event(p_ad uuid, p_kind text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_day date := (now() at time zone 'Asia/Kolkata')::date;
  v_n   int;
begin
  if v_uid is null or p_kind not in ('impression', 'click') then return; end if;
  if not exists (select 1 from public.announcements a where a.id = p_ad and a.kind = 'advertisement' and a.active) then return; end if;
  insert into public.ad_event_seen (ad_id, day, kind, viewer)
  values (p_ad, v_day, p_kind, md5(v_uid::text || ':' || v_day::text || ':lotus-ads'))
  on conflict do nothing;
  get diagnostics v_n = row_count;
  if v_n = 0 then return; end if;
  insert into public.ad_daily_stats (ad_id, day, impressions, clicks)
  values (p_ad, v_day, (p_kind = 'impression')::int, (p_kind = 'click')::int)
  on conflict (ad_id, day) do update
    set impressions = public.ad_daily_stats.impressions + excluded.impressions,
        clicks = public.ad_daily_stats.clicks + excluded.clicks;
  if random() < 0.02 then delete from public.ad_event_seen where day < v_day - 2; end if;
end $$;
revoke all on function public.record_ad_event(uuid, text) from public, anon;
grant execute on function public.record_ad_event(uuid, text) to authenticated;

-- Members can report an advertisement (moderation in the Admin Panel).
do $$
declare r record;
begin
  for r in select conname from pg_constraint
           where conrelid = 'public.content_reports'::regclass and contype = 'c'
             and pg_get_constraintdef(oid) ilike '%target_type%' and pg_get_constraintdef(oid) ilike '%community_post%' loop
    execute format('alter table public.content_reports drop constraint %I', r.conname);
  end loop;
end $$;
select public.lotus_add_check('public.content_reports', 'content_reports_target_allowed',
  $c$target_type in ('post', 'comment', 'story', 'reel', 'listing', 'community_post', 'community', 'message', 'profile', 'ad')$c$);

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
    when 'community' then 'communities' when 'message' then 'messages' when 'profile' then 'profiles'
    when 'ad' then 'announcements' end;
  execute format('select to_jsonb(t) from public.%I t where t.id::text = $1', v_table) into v_row using new.target_id;
  if v_row is null or (new.target_type = 'ad' and v_row ->> 'kind' <> 'advertisement') then
    raise exception 'That item is no longer available.' using errcode = 'P0002';
  end if;
  new.snapshot := jsonb_strip_nulls(jsonb_build_object(
    'author_id', coalesce(v_row ->> 'author_id', v_row ->> 'user_id', v_row ->> 'seller_id', v_row ->> 'sender_id', v_row ->> 'id'),
    'text', left(coalesce(v_row ->> 'content', v_row ->> 'body', v_row ->> 'caption', v_row ->> 'title', v_row ->> 'name', v_row ->> 'bio'), 2000),
    'media', coalesce(v_row -> 'image_urls', v_row -> 'image_url', v_row -> 'video_url', v_row -> 'avatar_url'),
    'username', v_row ->> 'username'));
  if new.target_type = 'ad' then
    new.snapshot := new.snapshot || jsonb_strip_nulls(jsonb_build_object('title', v_row ->> 'title', 'link', v_row ->> 'link_url'));
  end if;
  new.status := 'open';
  new.resolution := null;
  new.reviewed_by := null;
  new.reviewed_at := null;
  new.created_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------
-- 4. Financial records
-- ---------------------------------------------------------------------
create table if not exists public.finance_entries (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null check (kind in ('revenue', 'refund', 'tax', 'gateway_fee', 'expense')),
  category     text not null,
  amount_inr   numeric(14, 2) not null check (amount_inr > 0),
  entry_date   date not null,
  description  text not null check (char_length(btrim(description)) between 2 and 500),
  reference    text not null default '' check (char_length(reference) <= 80),
  counterparty text not null default '' check (char_length(counterparty) <= 120),
  campaign_id  uuid references public.ad_campaigns (id) on delete set null,
  status       text not null default 'recorded' check (status in ('recorded', 'verified', 'void')),
  verified_by  uuid references auth.users (id) on delete set null,
  verified_at  timestamptz,
  void_reason  text,
  created_by   uuid references auth.users (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  check (
    (kind = 'revenue' and category in ('advertising', 'sponsored_content', 'brand_partnership', 'membership', 'courses',
                                       'marketplace', 'events', 'creator_programme', 'donation_grant', 'other'))
    or (kind = 'expense' and category in ('operations', 'infrastructure', 'development', 'marketing',
                                          'founder_compensation', 'reserve_transfer', 'professional_fees', 'other'))
    or (kind in ('refund', 'tax', 'gateway_fee'))
  )
);
create index if not exists finance_entries_date on public.finance_entries (entry_date desc, created_at desc);

-- Entries are written as 'recorded'. Only verify_finance_entry() and void_finance_entry() change them.
create or replace function public.finance_entries_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null and not public.is_finance_admin(true) then
      raise exception 'Finance manager access is needed to record money.' using errcode = '42501';
    end if;
    if new.entry_date > (now() at time zone 'Asia/Kolkata')::date + 1 then
      raise exception 'Entries cannot be dated in the future.' using errcode = '23514';
    end if;
    new.category := btrim(new.category);
    new.description := btrim(new.description);
    new.status := 'recorded';
    new.verified_by := null; new.verified_at := null; new.void_reason := null;
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.created_at := now();
    return new;
  end if;
  if tg_op = 'DELETE' or coalesce(current_setting('lotus.finance_flow', true), '') <> 'on' then
    raise exception 'Financial records cannot be edited. Void the entry and record a corrected one.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists finance_entries_guard on public.finance_entries;
create trigger finance_entries_guard before insert or update or delete on public.finance_entries
  for each row execute function public.finance_entries_guard();

create or replace function public.verify_finance_entry(p_entry uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_row public.finance_entries;
begin
  if not public.is_finance_admin(true) then
    raise exception 'Finance manager access is needed.' using errcode = '42501';
  end if;
  select * into v_row from public.finance_entries where id = p_entry for update;
  if not found then raise exception 'Entry not found.' using errcode = 'P0002'; end if;
  if v_row.status <> 'recorded' then raise exception 'Only recorded entries can be verified.' using errcode = '22023'; end if;
  perform set_config('lotus.finance_flow', 'on', true);
  update public.finance_entries set status = 'verified', verified_by = auth.uid(), verified_at = now() where id = p_entry;
  perform set_config('lotus.finance_flow', '', true);
  perform public.lotus_audit('finance.verified', 'finance_entry', p_entry::text,
    jsonb_build_object('kind', v_row.kind, 'category', v_row.category, 'amount_inr', v_row.amount_inr));
end $$;

create or replace function public.void_finance_entry(p_entry uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_row public.finance_entries;
begin
  if not public.is_finance_admin(true) then
    raise exception 'Finance manager access is needed.' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Give a reason for voiding this entry.' using errcode = '22023';
  end if;
  select * into v_row from public.finance_entries where id = p_entry for update;
  if not found then raise exception 'Entry not found.' using errcode = 'P0002'; end if;
  if v_row.status = 'void' then raise exception 'This entry is already void.' using errcode = '22023'; end if;
  perform set_config('lotus.finance_flow', 'on', true);
  update public.finance_entries set status = 'void', void_reason = left(btrim(p_reason), 500) where id = p_entry;
  perform set_config('lotus.finance_flow', '', true);
  perform public.lotus_audit('finance.voided', 'finance_entry', p_entry::text,
    jsonb_build_object('kind', v_row.kind, 'category', v_row.category, 'amount_inr', v_row.amount_inr, 'reason', p_reason));
end $$;
revoke all on function public.verify_finance_entry(uuid), public.void_finance_entry(uuid, text) from public, anon;
grant execute on function public.verify_finance_entry(uuid), public.void_finance_entry(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Allocation rules (configurable, approved by a Super Admin)
-- ---------------------------------------------------------------------
create table if not exists public.finance_allocation_rules (
  id                 uuid primary key default gen_random_uuid(),
  effective_from     date not null,
  operations_pct     numeric(5, 2) not null default 0 check (operations_pct between 0 and 100),
  infrastructure_pct numeric(5, 2) not null default 0 check (infrastructure_pct between 0 and 100),
  development_pct    numeric(5, 2) not null default 0 check (development_pct between 0 and 100),
  marketing_pct      numeric(5, 2) not null default 0 check (marketing_pct between 0 and 100),
  founder_pct        numeric(5, 2) not null default 0 check (founder_pct between 0 and 100),
  reserve_pct        numeric(5, 2) not null default 0 check (reserve_pct between 0 and 100),
  notes              text not null default '' check (char_length(notes) <= 1000),
  status             text not null default 'proposed' check (status in ('proposed', 'approved', 'rejected', 'superseded')),
  proposed_by        uuid references auth.users (id) on delete set null default auth.uid(),
  decided_by         uuid references auth.users (id) on delete set null,
  decided_at         timestamptz,
  created_at         timestamptz not null default now(),
  check (operations_pct + infrastructure_pct + development_pct + marketing_pct + founder_pct + reserve_pct = 100)
);

create or replace function public.finance_rules_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null and not public.is_finance_admin(true) then
      raise exception 'Finance manager access is needed.' using errcode = '42501';
    end if;
    new.status := 'proposed';
    new.proposed_by := coalesce(auth.uid(), new.proposed_by);
    new.decided_by := null; new.decided_at := null;
    new.created_at := now();
    return new;
  end if;
  if tg_op = 'DELETE' or coalesce(current_setting('lotus.finance_flow', true), '') <> 'on' then
    raise exception 'Allocation rules cannot be edited. Propose a new rule instead.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists finance_rules_guard on public.finance_allocation_rules;
create trigger finance_rules_guard before insert or update or delete on public.finance_allocation_rules
  for each row execute function public.finance_rules_guard();

create or replace function public.decide_allocation_rule(p_rule uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_row public.finance_allocation_rules;
begin
  if not public.is_lotus_super_admin(auth.uid()) then
    raise exception 'Only a Super Admin can approve allocation rules.' using errcode = '42501';
  end if;
  select * into v_row from public.finance_allocation_rules where id = p_rule for update;
  if not found then raise exception 'Rule not found.' using errcode = 'P0002'; end if;
  if v_row.status <> 'proposed' then raise exception 'This rule was already decided.' using errcode = '22023'; end if;
  perform set_config('lotus.finance_flow', 'on', true);
  if p_approve then
    update public.finance_allocation_rules set status = 'superseded'
     where status = 'approved' and effective_from <= v_row.effective_from;
  end if;
  update public.finance_allocation_rules
     set status = case when p_approve then 'approved' else 'rejected' end, decided_by = auth.uid(), decided_at = now()
   where id = p_rule;
  perform set_config('lotus.finance_flow', '', true);
  perform public.lotus_audit(case when p_approve then 'finance.rule_approved' else 'finance.rule_rejected' end,
    'finance_rule', p_rule::text, to_jsonb(v_row) - 'id');
end $$;
revoke all on function public.decide_allocation_rule(uuid, boolean) from public, anon;
grant execute on function public.decide_allocation_rule(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Summary (finance admins only)
-- ---------------------------------------------------------------------
create or replace function public.revenue_summary(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_out jsonb;
  v_rule public.finance_allocation_rules;
  v_net_verified numeric;
begin
  if not public.is_finance_admin(false) then
    raise exception 'Finance access is needed.' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 3700 then
    raise exception 'Choose a valid period.' using errcode = '22023';
  end if;
  with e as (
    select * from public.finance_entries where status <> 'void' and entry_date between p_from and p_to
  ), t as (
    select
      coalesce(sum(amount_inr) filter (where kind = 'revenue' and status = 'verified'), 0) as gross_v,
      coalesce(sum(amount_inr) filter (where kind = 'revenue' and status = 'recorded'), 0) as gross_u,
      coalesce(sum(amount_inr) filter (where kind = 'refund' and status = 'verified'), 0) as refunds_v,
      coalesce(sum(amount_inr) filter (where kind = 'tax' and status = 'verified'), 0) as taxes_v,
      coalesce(sum(amount_inr) filter (where kind = 'gateway_fee' and status = 'verified'), 0) as fees_v,
      coalesce(sum(amount_inr) filter (where kind in ('refund', 'tax', 'gateway_fee') and status = 'recorded'), 0) as deductions_u,
      coalesce(sum(amount_inr) filter (where kind = 'expense' and status = 'verified'), 0) as expenses_v,
      coalesce(sum(amount_inr) filter (where kind = 'expense' and status = 'recorded'), 0) as expenses_u,
      count(*) filter (where status = 'recorded') as unverified_count
    from e
  )
  select jsonb_build_object(
    'from', p_from, 'to', p_to,
    'grossRevenue', t.gross_v, 'refunds', t.refunds_v, 'taxes', t.taxes_v, 'gatewayFees', t.fees_v,
    'netRevenue', t.gross_v - t.refunds_v - t.taxes_v - t.fees_v,
    'expenses', t.expenses_v,
    'resultAfterExpenses', t.gross_v - t.refunds_v - t.taxes_v - t.fees_v - t.expenses_v,
    'unverified', jsonb_build_object('revenue', t.gross_u, 'deductions', t.deductions_u, 'expenses', t.expenses_u, 'entries', t.unverified_count),
    'revenueBySource', coalesce((select jsonb_object_agg(category, n) from (
        select category, sum(amount_inr) as n from e where kind = 'revenue' and status = 'verified' group by category) x), '{}'::jsonb),
    'expensesByCategory', coalesce((select jsonb_object_agg(category, n) from (
        select category, sum(amount_inr) as n from e where kind = 'expense' and status = 'verified' group by category) x), '{}'::jsonb),
    'monthly', coalesce((select jsonb_agg(jsonb_build_object('month', m, 'revenue', r, 'deductions', d, 'expenses', x) order by m) from (
        select to_char(date_trunc('month', entry_date), 'YYYY-MM') as m,
               coalesce(sum(amount_inr) filter (where kind = 'revenue'), 0) as r,
               coalesce(sum(amount_inr) filter (where kind in ('refund', 'tax', 'gateway_fee')), 0) as d,
               coalesce(sum(amount_inr) filter (where kind = 'expense'), 0) as x
        from e where status = 'verified' group by 1) mm), '[]'::jsonb)
  ) into v_out from t;

  v_net_verified := (v_out ->> 'netRevenue')::numeric;
  select * into v_rule from public.finance_allocation_rules
   where status = 'approved' and effective_from <= p_to order by effective_from desc limit 1;
  if found then
    v_out := v_out || jsonb_build_object('allocation', jsonb_build_object(
      'ruleId', v_rule.id, 'effectiveFrom', v_rule.effective_from,
      'basis', greatest(v_net_verified, 0),
      'operations', round(greatest(v_net_verified, 0) * v_rule.operations_pct / 100, 2),
      'infrastructure', round(greatest(v_net_verified, 0) * v_rule.infrastructure_pct / 100, 2),
      'development', round(greatest(v_net_verified, 0) * v_rule.development_pct / 100, 2),
      'marketing', round(greatest(v_net_verified, 0) * v_rule.marketing_pct / 100, 2),
      'founder', round(greatest(v_net_verified, 0) * v_rule.founder_pct / 100, 2),
      'reserve', round(greatest(v_net_verified, 0) * v_rule.reserve_pct / 100, 2)));
  end if;
  return v_out;
end $$;
revoke all on function public.revenue_summary(date, date) from public, anon;
grant execute on function public.revenue_summary(date, date) to authenticated;

-- Advertising performance (LOTUS admins): per advertisement, with its campaign.
create or replace function public.ad_performance(p_days int default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_lotus_admin(auth.uid()) then
    raise exception 'Only LOTUS administrators can see advertising figures.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'adId', a.id, 'title', a.title, 'placement', a.placement, 'active', a.active,
      'startsAt', a.starts_at, 'endsAt', a.ends_at, 'campaignId', a.campaign_id,
      'campaignName', c.name, 'advertiserName', v.name,
      'impressions', coalesce(s.i, 0), 'clicks', coalesce(s.c, 0)) order by a.created_at desc)
    from public.announcements a
    left join public.ad_campaigns c on c.id = a.campaign_id
    left join public.advertisers v on v.id = c.advertiser_id
    left join lateral (
      select sum(d.impressions) as i, sum(d.clicks) as c from public.ad_daily_stats d
      where d.ad_id = a.id and d.day > (now() at time zone 'Asia/Kolkata')::date - least(greatest(coalesce(p_days, 30), 1), 366)
    ) s on true
    where a.kind = 'advertisement'), '[]'::jsonb);
end $$;
revoke all on function public.ad_performance(int) from public, anon;
grant execute on function public.ad_performance(int) to authenticated;

-- ---------------------------------------------------------------------
-- 7. Row rules, audit, website switch
-- ---------------------------------------------------------------------
alter table public.advertisers enable row level security;
alter table public.ad_campaigns enable row level security;
alter table public.ad_daily_stats enable row level security;
alter table public.ad_event_seen enable row level security;
alter table public.finance_entries enable row level security;
alter table public.finance_allocation_rules enable row level security;

-- Advertisers and campaigns: finance admins read; finance managers write.
drop policy if exists "advertisers: finance read" on public.advertisers;
create policy "advertisers: finance read" on public.advertisers for select to authenticated using ((select public.is_finance_admin(false)));
drop policy if exists "advertisers: finance managers write" on public.advertisers;
create policy "advertisers: finance managers write" on public.advertisers for all to authenticated
  using ((select public.is_finance_admin(true))) with check ((select public.is_finance_admin(true)));
drop policy if exists "ad_campaigns: finance read" on public.ad_campaigns;
create policy "ad_campaigns: finance read" on public.ad_campaigns for select to authenticated using ((select public.is_finance_admin(false)));
drop policy if exists "ad_campaigns: finance managers write" on public.ad_campaigns;
create policy "ad_campaigns: finance managers write" on public.ad_campaigns for all to authenticated
  using ((select public.is_finance_admin(true))) with check ((select public.is_finance_admin(true)));
drop policy if exists "ad_daily_stats: admins read" on public.ad_daily_stats;
create policy "ad_daily_stats: admins read" on public.ad_daily_stats for select to authenticated using ((select public.is_lotus_admin()));
-- ad_event_seen: no rule for members at all (written only by record_ad_event()).

-- Financial records: finance admins read; finance managers add; changes only through functions.
drop policy if exists "finance_entries: finance read" on public.finance_entries;
create policy "finance_entries: finance read" on public.finance_entries for select to authenticated using ((select public.is_finance_admin(false)));
drop policy if exists "finance_entries: managers record" on public.finance_entries;
create policy "finance_entries: managers record" on public.finance_entries for insert to authenticated with check ((select public.is_finance_admin(true)));
drop policy if exists "finance_rules: finance read" on public.finance_allocation_rules;
create policy "finance_rules: finance read" on public.finance_allocation_rules for select to authenticated using ((select public.is_finance_admin(false)));
drop policy if exists "finance_rules: managers propose" on public.finance_allocation_rules;
create policy "finance_rules: managers propose" on public.finance_allocation_rules for insert to authenticated with check ((select public.is_finance_admin(true)));

revoke all on public.advertisers, public.ad_campaigns, public.ad_daily_stats, public.ad_event_seen,
  public.finance_entries, public.finance_allocation_rules from anon;
revoke all on public.ad_event_seen from authenticated;
grant select, insert, update, delete on public.advertisers, public.ad_campaigns to authenticated;
grant select on public.ad_daily_stats to authenticated;
grant select, insert on public.finance_entries, public.finance_allocation_rules to authenticated;

do $$
declare r record;
begin
  for r in select * from (values
    ('advertisers', 'advertiser'), ('ad_campaigns', 'ad_campaign'),
    ('finance_entries', 'finance_entry'), ('finance_allocation_rules', 'finance_rule')
  ) as t(tbl, kind) loop
    execute format('drop trigger if exists lotus_audit on public.%I', r.tbl);
    execute format('create trigger lotus_audit after insert or update or delete on public.%I for each row execute function public.lotus_audit_trigger(%L)', r.tbl, r.kind);
  end loop;
end $$;

do $$
declare t text;
begin
  if to_regprocedure('public.lotus_access_ok()') is null then return; end if;
  foreach t in array array['advertisers', 'ad_campaigns', 'ad_daily_stats', 'ad_event_seen', 'finance_entries', 'finance_allocation_rules'] loop
    execute format('drop policy if exists "lotus: website on and account active" on public.%I', t);
    execute format(
      'create policy "lotus: website on and account active" on public.%I as restrictive for all to authenticated '
      'using ((select public.lotus_access_ok())) with check ((select public.lotus_access_ok()))', t);
  end loop;
end $$;

commit;
