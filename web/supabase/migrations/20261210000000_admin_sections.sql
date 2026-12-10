-- =====================================================================
-- LOTUS: Admin Panel sections (master spec, stage 1)
--
-- Run AFTER 20261207000000_ui_update.sql (kit file 8). This is kit file 9.
-- Additive and safe to re-run: it adds columns, two small tables, two
-- settings rows and functions. It deletes, truncates or rewrites no member
-- data, post, file or existing row, and changes no existing policy.
--
-- What it adds
--  1. Admin Profile: designation, phone, address and preferences on
--     admin_users. Each administrator edits only their own row, only through
--     update_my_admin_profile(), which never touches role. my_admin_account()
--     returns their own account, sessions and two-factor status.
--  2. Dashboard: admin_overview() (members, new registrations, posts, reels,
--     communities, super communities, approvals, reports, database and
--     storage size) and admin_growth() (daily figures for Reports).
--  3. Database & Backup: admin_database_status() (row counts, sizes) and
--     admin_backup_log, where a Super Admin records a backup made with the
--     LOTUS backup kit and whether its restore test passed. LOTUS itself
--     cannot see your computer, so nothing here claims a backup it did not
--     record.
--  4. Security & Access: admin_security_overview() (every administrator, role,
--     last sign-in, two-factor status, open sessions).
--  5. Support & Communication: feedback.status, admin_set_feedback_status()
--     and admin_broadcast() (an in-app notice to every member, max 3 a day).
--  6. Main Switch & Maintenance: a custom maintenance message and an
--     "expected back" time (Super Admin only), shown on the maintenance page
--     through lotus_maintenance_notice().
--  Every change is written to admin_audit_log.
-- =====================================================================
begin;
set local client_min_messages = warning;

-- ---------------------------------------------------------------------
-- 1. Admin Profile
-- ---------------------------------------------------------------------
alter table public.admin_users add column if not exists designation text not null default '';
alter table public.admin_users add column if not exists phone text not null default '';
alter table public.admin_users add column if not exists address text not null default '';
alter table public.admin_users add column if not exists prefs jsonb not null default '{}';
select public.lotus_add_check('public.admin_users', 'admin_users_designation_len', $c$char_length(designation) <= 80$c$);
select public.lotus_add_check('public.admin_users', 'admin_users_phone_len', $c$char_length(phone) <= 30$c$);
select public.lotus_add_check('public.admin_users', 'admin_users_address_len', $c$char_length(address) <= 300$c$);
select public.lotus_add_check('public.admin_users', 'admin_users_prefs_object', $c$jsonb_typeof(prefs) = 'object'$c$);

-- Own account: role (read-only), profile fields, two-factor status and open sessions.
create or replace function public.my_admin_account()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v jsonb;
begin
  if v_uid is null or not public.is_lotus_admin(v_uid) then
    raise exception 'Only LOTUS administrators have an admin account.' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'userId', a.user_id,
    'role', a.role,
    'designation', a.designation,
    'phone', a.phone,
    'address', a.address,
    'prefs', a.prefs,
    'adminSince', a.created_at,
    'email', u.email,
    'lastSignInAt', u.last_sign_in_at,
    'mfaEnabled', exists (select 1 from auth.mfa_factors f where f.user_id = v_uid and f.status::text = 'verified'),
    'sessions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'createdAt', s.created_at, 'lastActiveAt', coalesce(s.refreshed_at::timestamptz, s.updated_at, s.created_at),
        'userAgent', coalesce(s.user_agent, ''), 'ip', coalesce(host(s.ip), '')) order by s.created_at desc)
      from (select * from auth.sessions s0 where s0.user_id = v_uid order by s0.created_at desc limit 20) s), '[]'::jsonb)
  ) into v
  from public.admin_users a join auth.users u on u.id = a.user_id
  where a.user_id = v_uid;
  return v;
end $$;
revoke all on function public.my_admin_account() from public, anon;
grant execute on function public.my_admin_account() to authenticated;

-- An administrator edits only their own designation, phone, address and preferences.
-- Role and permissions are never changed here (set_admin_role is Super Admin only).
create or replace function public.update_my_admin_profile(p_designation text, p_phone text, p_address text, p_prefs jsonb)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_prefs jsonb;
begin
  if v_uid is null or not public.is_lotus_admin(v_uid) then
    raise exception 'Only LOTUS administrators have an admin profile.' using errcode = '42501';
  end if;
  if p_phone is not null and btrim(p_phone) <> '' and btrim(p_phone) !~ '^[+0-9 ()-]{6,30}$' then
    raise exception 'Enter a phone number with digits, spaces, + ( ) or - only.' using errcode = '22023';
  end if;
  -- Only known preference keys, as true/false or a short word.
  select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) into v_prefs
  from jsonb_each(coalesce(p_prefs, '{}'::jsonb)) e(k, v)
  where k in ('emailNotifications', 'securityAlerts', 'adminNotifications', 'dashboardStart', 'compactTables')
    and (jsonb_typeof(v) = 'boolean' or (jsonb_typeof(v) = 'string' and char_length(v #>> '{}') <= 40));
  update public.admin_users set
    designation = left(btrim(coalesce(p_designation, designation)), 80),
    phone       = left(btrim(coalesce(p_phone, phone)), 30),
    address     = left(btrim(coalesce(p_address, address)), 300),
    prefs       = v_prefs
  where user_id = v_uid;
  perform public.lotus_audit('admin.profile_update', 'admin', v_uid::text, '{}'::jsonb);
end $$;
revoke all on function public.update_my_admin_profile(text, text, text, jsonb) from public, anon;
grant execute on function public.update_my_admin_profile(text, text, text, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 2. Dashboard and Reports
-- ---------------------------------------------------------------------
create or replace function public.admin_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_lotus_admin(auth.uid()) then
    raise exception 'Only LOTUS administrators can see the dashboard.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'totalMembers',      (select count(*) from public.profiles),
    'activeMembers',     (select count(*) from public.profiles p join auth.users u on u.id = p.id
                          where u.last_sign_in_at > now() - interval '30 days'
                            and not exists (select 1 from public.member_suspensions s where s.user_id = p.id)),
    'activeToday',       (select count(*) from auth.users u where u.last_sign_in_at > now() - interval '24 hours'),
    'newMembers7d',      (select count(*) from public.profiles p where p.created_at > now() - interval '7 days'),
    'newMembers30d',     (select count(*) from public.profiles p where p.created_at > now() - interval '30 days'),
    'suspendedMembers',  (select count(*) from public.member_suspensions),
    'totalPosts',        (select count(*) from public.posts),
    'hiddenPosts',       (select count(*) from public.posts p where p.hidden_at is not null),
    'totalReels',        (select count(*) from public.reels),
    'totalCommunities',  (select count(*) from public.communities),
    -- A Super Community is a main community that has communities grouped under it.
    'superCommunities',  (select count(distinct c.parent_id) from public.communities c where c.parent_id is not null),
    'pendingApprovals',  (select count(*) from public.creator_applications c where c.status in ('pending', 'under_review')),
    'openReports',       (select count(*) from public.content_reports r where r.status in ('open', 'reviewing')),
    'newFeedback',       (select count(*) from public.feedback f where f.status = 'new'),
    'websiteOnline',     public.lotus_website_online(),
    'databaseBytes',     pg_database_size(current_database()),
    'storageBytes',      (select coalesce(sum((o.metadata ->> 'size')::bigint), 0) from storage.objects o),
    'generatedAt',       now()
  );
end $$;
revoke all on function public.admin_overview() from public, anon;

-- Daily counts from the created_at of each record (last p_days days, max 365).
create or replace function public.admin_growth(p_days int default 30)
returns table (day date, new_members bigint, posts bigint, reels bigint, comments bigint, reactions bigint, communities bigint)
language plpgsql stable security definer set search_path = '' as $$
declare v_days int := least(greatest(coalesce(p_days, 30), 1), 365);
begin
  if not public.is_lotus_admin(auth.uid()) then
    raise exception 'Only LOTUS administrators can see reports.' using errcode = '42501';
  end if;
  return query
    with d as (select generate_series(current_date - (v_days - 1), current_date, interval '1 day')::date as day)
    select d.day,
      (select count(*) from public.profiles x where x.created_at::date = d.day),
      (select count(*) from public.posts x where x.created_at::date = d.day),
      (select count(*) from public.reels x where x.created_at::date = d.day),
      (select count(*) from public.post_comments x where x.created_at::date = d.day),
      (select count(*) from public.post_reactions x where x.created_at::date = d.day),
      (select count(*) from public.communities x where x.created_at::date = d.day)
    from d order by d.day;
end $$;
revoke all on function public.admin_growth(int) from public, anon;

-- ---------------------------------------------------------------------
-- 3. Database & Backup
-- ---------------------------------------------------------------------
create or replace function public.admin_database_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_tables jsonb := '[]'::jsonb; r record; v_n bigint;
begin
  if not public.is_lotus_admin(auth.uid()) then
    raise exception 'Only LOTUS administrators can see the database status.' using errcode = '42501';
  end if;
  for r in
    select c.relname, pg_total_relation_size(c.oid) as bytes
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' order by c.relname
  loop
    execute format('select count(*) from public.%I', r.relname) into v_n;
    v_tables := v_tables || jsonb_build_object('name', r.relname, 'rows', v_n, 'bytes', r.bytes);
  end loop;
  return jsonb_build_object(
    'databaseBytes', pg_database_size(current_database()),
    'postgresVersion', current_setting('server_version'),
    'tables', v_tables,
    'buckets', coalesce((
      select jsonb_agg(jsonb_build_object('id', b.id, 'public', coalesce(b.public, false),
        'files', (select count(*) from storage.objects o where o.bucket_id = b.id),
        'bytes', (select coalesce(sum((o.metadata ->> 'size')::bigint), 0) from storage.objects o where o.bucket_id = b.id)) order by b.id)
      from storage.buckets b), '[]'::jsonb),
    'authUsers', (select count(*) from auth.users),
    'checkedAt', now()
  );
end $$;
revoke all on function public.admin_database_status() from public, anon;

create table if not exists public.admin_backup_log (
  id            bigint generated always as identity primary key,
  backup_name   text not null check (char_length(btrim(backup_name)) between 3 and 200),
  backup_at     timestamptz not null,
  -- Taken from the backup kit's report: 'complete' only when its restore test passed.
  result        text not null check (result in ('complete', 'partial', 'failed')),
  notes         text not null default '' check (char_length(notes) <= 1000),
  recorded_by   uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now()
);
create index if not exists admin_backup_log_backup_at on public.admin_backup_log (backup_at desc);
alter table public.admin_backup_log enable row level security;
revoke all on public.admin_backup_log from anon;
revoke insert, update, delete, truncate on public.admin_backup_log from authenticated;
grant select on public.admin_backup_log to authenticated;
drop policy if exists "admin_backup_log: admins read" on public.admin_backup_log;
create policy "admin_backup_log: admins read" on public.admin_backup_log
  for select to authenticated using ((select public.is_lotus_admin()));

create or replace function public.admin_record_backup(p_name text, p_backup_at timestamptz, p_result text, p_notes text)
returns bigint language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_id bigint;
begin
  if v_uid is null or not public.is_lotus_super_admin(v_uid) then
    raise exception 'Only a LOTUS Super Admin can record backups.' using errcode = '42501';
  end if;
  if p_backup_at is null or p_backup_at > now() + interval '10 minutes' then
    raise exception 'Enter when the backup was made (not in the future).' using errcode = '22023';
  end if;
  insert into public.admin_backup_log (backup_name, backup_at, result, notes, recorded_by)
  values (btrim(p_name), p_backup_at, p_result, coalesce(btrim(p_notes), ''), v_uid)
  returning id into v_id;
  perform public.lotus_audit('backup.record', 'backup', v_id::text,
    jsonb_build_object('name', btrim(p_name), 'result', p_result, 'backup_at', p_backup_at));
  return v_id;
end $$;
revoke all on function public.admin_record_backup(text, timestamptz, text, text) from public, anon;

-- ---------------------------------------------------------------------
-- 4. Security & Access
-- ---------------------------------------------------------------------
create or replace function public.admin_security_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_lotus_admin(auth.uid()) then
    raise exception 'Only LOTUS administrators can see security information.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'admins', coalesce((
      select jsonb_agg(jsonb_build_object(
        'userId', a.user_id, 'role', a.role, 'designation', a.designation,
        'fullName', coalesce(p.full_name, ''), 'username', coalesce(p.username, ''), 'avatarUrl', p.avatar_url,
        'adminSince', a.created_at, 'lastSignInAt', u.last_sign_in_at,
        'mfaEnabled', exists (select 1 from auth.mfa_factors f where f.user_id = a.user_id and f.status::text = 'verified'),
        'openSessions', (select count(*) from auth.sessions s where s.user_id = a.user_id and (s.not_after is null or s.not_after > now()))
      ) order by (a.role = 'super_admin') desc, a.created_at)
      from public.admin_users a
      left join public.profiles p on p.id = a.user_id
      left join auth.users u on u.id = a.user_id), '[]'::jsonb),
    'membersWithMfa', (select count(distinct f.user_id) from auth.mfa_factors f where f.status::text = 'verified'),
    'suspendedMembers', (select count(*) from public.member_suspensions),
    'securityEvents', coalesce((
      select jsonb_agg(e order by (e ->> 'at') desc) from (
        select jsonb_build_object('id', l.id, 'action', l.action, 'at', l.created_at, 'actorId', l.actor_id,
          'actorName', coalesce(p.full_name, ''), 'targetType', l.target_type, 'targetId', l.target_id, 'details', l.details) as e
        from public.admin_audit_log l left join public.profiles p on p.id = l.actor_id
        where l.action like 'admin.%' or l.action like 'member.%' or l.action like 'website.%'
        order by l.created_at desc limit 30) x), '[]'::jsonb),
    'checkedAt', now()
  );
end $$;
revoke all on function public.admin_security_overview() from public, anon;

-- ---------------------------------------------------------------------
-- 5. Support & Communication
-- ---------------------------------------------------------------------
alter table public.feedback add column if not exists status text not null default 'new';
select public.lotus_add_check('public.feedback', 'feedback_status_allowed', $c$status in ('new', 'in_progress', 'resolved')$c$);
create index if not exists feedback_status_created on public.feedback (status, created_at desc);

create or replace function public.admin_set_feedback_status(p_id uuid, p_status text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.is_lotus_admin(auth.uid()) then
    raise exception 'Only LOTUS administrators can manage support requests.' using errcode = '42501';
  end if;
  if p_status not in ('new', 'in_progress', 'resolved') then
    raise exception 'Unknown status.' using errcode = '22023';
  end if;
  update public.feedback set status = p_status where id = p_id;
  if not found then raise exception 'That message no longer exists.' using errcode = 'P0002'; end if;
  perform public.lotus_audit('support.status', 'feedback', p_id::text, jsonb_build_object('status', p_status));
end $$;
revoke all on function public.admin_set_feedback_status(uuid, text) from public, anon;

-- An in-app notice to every member who is not suspended. Max 3 a day for all admins together.
create or replace function public.admin_broadcast(p_text text, p_link text default null)
returns bigint language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_text text := btrim(coalesce(p_text, '')); v_link text := nullif(btrim(coalesce(p_link, '')), ''); v_n bigint;
begin
  if v_uid is null or not public.is_lotus_admin(v_uid) then
    raise exception 'Only LOTUS administrators can send notices.' using errcode = '42501';
  end if;
  if char_length(v_text) not between 3 and 300 then
    raise exception 'A notice is 3 to 300 characters.' using errcode = '22023';
  end if;
  if v_link is not null and v_link !~ '^/[^/\\]' then
    raise exception 'The link must be a LOTUS page, starting with /.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles p where p.id = v_uid) then
    raise exception 'Your account needs a LOTUS profile to send notices.' using errcode = '22023';
  end if;
  perform public.lotus_rate_limit(
    (select count(*) from public.admin_audit_log l where l.action = 'support.broadcast' and l.created_at > now() - interval '1 day'),
    3, 'member-wide notices per day');
  insert into public.notifications (user_id, actor_id, text, type, link)
  select p.id, v_uid, v_text, 'system', v_link from public.profiles p
  where not exists (select 1 from public.member_suspensions s where s.user_id = p.id);
  get diagnostics v_n = row_count;
  perform public.lotus_audit('support.broadcast', 'notification', null,
    jsonb_build_object('text', v_text, 'link', v_link, 'recipients', v_n));
  return v_n;
end $$;
revoke all on function public.admin_broadcast(text, text) from public, anon;

-- ---------------------------------------------------------------------
-- 6. Main Switch & Maintenance: custom message and expected return
-- ---------------------------------------------------------------------
-- Readable by everyone (the maintenance page is seen by visitors), and only
-- these two keys: nothing else from app_settings is exposed.
create or replace function public.lotus_maintenance_notice()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'message', coalesce((select s.value from public.app_settings s where s.key = 'maintenance_message'), ''),
    'expectedBack', coalesce((select s.value from public.app_settings s where s.key = 'maintenance_until'), '')
  );
$$;
revoke all on function public.lotus_maintenance_notice() from public;
grant execute on function public.lotus_maintenance_notice() to anon, authenticated;

create or replace function public.admin_set_maintenance_notice(p_message text, p_expected_back timestamptz)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_msg text := btrim(coalesce(p_message, ''));
begin
  if v_uid is null or not public.is_lotus_super_admin(v_uid) then
    raise exception 'Only a LOTUS Super Admin can change the maintenance message.' using errcode = '42501';
  end if;
  if char_length(v_msg) > 400 then
    raise exception 'The maintenance message can be at most 400 characters.' using errcode = '22023';
  end if;
  insert into public.app_settings (key, value, updated_at) values ('maintenance_message', v_msg, now())
  on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
  insert into public.app_settings (key, value, updated_at)
  values ('maintenance_until', coalesce(to_char(p_expected_back at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), ''), now())
  on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
  perform public.lotus_audit('website.maintenance_notice', 'website', 'maintenance',
    jsonb_build_object('message', v_msg, 'expected_back', p_expected_back));
  return public.lotus_maintenance_notice();
end $$;
revoke all on function public.admin_set_maintenance_notice(text, timestamptz) from public, anon;

-- ---------------------------------------------------------------------
-- Grants: every admin function checks the caller itself.
-- ---------------------------------------------------------------------
grant execute on function public.admin_overview() to authenticated;
grant execute on function public.admin_growth(int) to authenticated;
grant execute on function public.admin_database_status() to authenticated;
grant execute on function public.admin_record_backup(text, timestamptz, text, text) to authenticated;
grant execute on function public.admin_security_overview() to authenticated;
grant execute on function public.admin_set_feedback_status(uuid, text) to authenticated;
grant execute on function public.admin_broadcast(text, text) to authenticated;
grant execute on function public.admin_set_maintenance_notice(text, timestamptz) to authenticated;

-- The Main Website Switch rule on the new table, like every other LOTUS table.
do $$
begin
  if to_regprocedure('public.lotus_access_ok()') is null then return; end if;
  drop policy if exists "lotus: website on and account active" on public.admin_backup_log;
  create policy "lotus: website on and account active" on public.admin_backup_log as restrictive for all to authenticated
    using ((select public.lotus_access_ok())) with check ((select public.lotus_access_ok()));
end $$;

commit;
