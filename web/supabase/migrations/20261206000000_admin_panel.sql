-- =====================================================================
-- LOTUS: Admin Panel, Main Website Switch, member suspension, admin roles
--
-- Run AFTER 20261205000000_backfill_member_profiles.sql.
-- Additive and safe to re-run: it adds one column, one table, one settings
-- row and some functions/policies. It deletes, truncates or rewrites no
-- member data, post, file or existing row.
--
-- What it adds
--  1. Admin roles. admin_users.role is 'admin' (default, every existing
--     administrator keeps this) or 'super_admin'. Nobody is promoted by this
--     file: the first Super Admin is set once in the SQL editor
--     (see MAKE_SUPER_ADMIN.sql). After that, only a Super Admin can grant,
--     change or remove admin roles, through set_admin_role().
--  2. Member suspension. member_suspensions holds suspended accounts.
--     Only administrators can read it; changes go through
--     set_member_suspended(). Nothing is deleted when a member is suspended.
--  3. Main Website Switch. app_settings key 'website_online' ('true'/'false').
--     Only a Super Admin can change it, through set_website_online().
--  4. Enforcement in the database itself. One RESTRICTIVE policy on every
--     LOTUS table and on storage.objects lets a signed-in member read or
--     write only while the website is ON and their account is not suspended.
--     Administrators are never locked out. The website's server checks the
--     same state on every page and API request (lotus_site_gate()).
--  5. Admin Dashboard figures (admin_dashboard_stats) and account status /
--     admin role / last sign-in for Admin > Members (admin_member_status).
--  6. Every role change, suspension and switch change is written to
--     admin_audit_log (creator reviews and moderation already are).
-- =====================================================================
begin;
set local client_min_messages = warning;

-- ---------------------------------------------------------------------
-- 1. Admin roles
-- ---------------------------------------------------------------------
alter table public.admin_users add column if not exists role text not null default 'admin';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'admin_users_role_check') then
    alter table public.admin_users add constraint admin_users_role_check check (role in ('admin', 'super_admin'));
  end if;
end $$;

create or replace function public.is_lotus_super_admin(uid uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admin_users a where a.user_id = uid and a.role = 'super_admin');
$$;
revoke all on function public.is_lotus_super_admin(uuid) from public, anon;
grant execute on function public.is_lotus_super_admin(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 2. Member suspension
-- ---------------------------------------------------------------------
create table if not exists public.member_suspensions (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  reason       text not null default '' check (char_length(reason) <= 500),
  suspended_by uuid references auth.users (id) on delete set null,
  suspended_at timestamptz not null default now()
);
alter table public.member_suspensions enable row level security;
revoke all on public.member_suspensions from anon;
revoke insert, update, delete, truncate on public.member_suspensions from authenticated;
grant select on public.member_suspensions to authenticated;
drop policy if exists "member_suspensions: admins read" on public.member_suspensions;
create policy "member_suspensions: admins read" on public.member_suspensions
  for select to authenticated using ((select public.is_lotus_admin()));

create or replace function public.is_member_suspended(uid uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.member_suspensions s where s.user_id = uid);
$$;
revoke all on function public.is_member_suspended(uuid) from public, anon;
grant execute on function public.is_member_suspended(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 3. Main Website Switch (stored in the existing app_settings table)
-- ---------------------------------------------------------------------
insert into public.app_settings (key, value) values ('website_online', 'true')
on conflict (key) do nothing;

-- ON unless an administrator has explicitly switched it OFF.
create or replace function public.lotus_website_online()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select s.value <> 'false' from public.app_settings s where s.key = 'website_online'), true);
$$;
revoke all on function public.lotus_website_online() from public;
grant execute on function public.lotus_website_online() to anon, authenticated;

-- May the current session use LOTUS data right now?
-- Administrators: always. Everyone else: only while the website is ON and
-- their account is not suspended.
create or replace function public.lotus_access_ok()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_lotus_admin(auth.uid())
      or (public.lotus_website_online() and not public.is_member_suspended(auth.uid()));
$$;
revoke all on function public.lotus_access_ok() from public;
grant execute on function public.lotus_access_ok() to anon, authenticated;

-- What the website's server asks on every request (middleware).
-- Reveals nothing about anyone except the caller.
create or replace function public.lotus_site_gate()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'online',    public.lotus_website_online(),
    'signedIn',  auth.uid() is not null,
    'isAdmin',   public.is_lotus_admin(auth.uid()),
    'role',      (select a.role from public.admin_users a where a.user_id = auth.uid()),
    'suspended', public.is_member_suspended(auth.uid())
  );
$$;
revoke all on function public.lotus_site_gate() from public;
grant execute on function public.lotus_site_gate() to anon, authenticated;

create or replace function public.set_website_online(p_online boolean)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_was boolean;
begin
  if v_uid is null or not public.is_lotus_super_admin(v_uid) then
    raise exception 'Only a LOTUS Super Admin can turn the website on or off.' using errcode = '42501';
  end if;
  if p_online is null then raise exception 'Choose ON or OFF.' using errcode = '22023'; end if;
  v_was := public.lotus_website_online();
  insert into public.app_settings (key, value, updated_at)
  values ('website_online', case when p_online then 'true' else 'false' end, now())
  on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
  if v_was is distinct from p_online then
    perform public.lotus_audit(case when p_online then 'website.online' else 'website.offline' end,
      'website', 'main_switch', jsonb_build_object('online', p_online));
  end if;
  return public.admin_website_status();
end $$;

-- Switch state for the Admin Panel (who changed it last and when).
create or replace function public.admin_website_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_last record;
begin
  if not public.is_lotus_admin(auth.uid()) then
    raise exception 'Only LOTUS administrators can see website settings.' using errcode = '42501';
  end if;
  select l.actor_id, l.created_at into v_last
  from public.admin_audit_log l
  where l.target_type = 'website' and l.action in ('website.online', 'website.offline')
  order by l.created_at desc, l.id desc limit 1;
  return jsonb_build_object(
    'online', public.lotus_website_online(),
    'changedAt', v_last.created_at,
    'changedBy', (select jsonb_build_object('id', p.id, 'username', p.username, 'fullName', p.full_name)
                  from public.profiles p where p.id = v_last.actor_id),
    'canChange', public.is_lotus_super_admin(auth.uid())
  );
end $$;

revoke all on function public.set_website_online(boolean) from public, anon;
grant execute on function public.set_website_online(boolean) to authenticated;
revoke all on function public.admin_website_status() from public, anon;
grant execute on function public.admin_website_status() to authenticated;

-- ---------------------------------------------------------------------
-- 4. Enforce the switch and suspensions in the database (RESTRICTIVE:
--    combined with AND with every existing rule, so nothing is loosened).
-- ---------------------------------------------------------------------
do $$
declare t record;
begin
  for t in
    select c.relname
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
  loop
    execute format('drop policy if exists "lotus: website on and account active" on public.%I', t.relname);
    execute format(
      'create policy "lotus: website on and account active" on public.%I as restrictive for all to authenticated '
      'using ((select public.lotus_access_ok())) with check ((select public.lotus_access_ok()))', t.relname);
  end loop;
end $$;

drop policy if exists "lotus: website on and account active" on storage.objects;
create policy "lotus: website on and account active" on storage.objects as restrictive for all to authenticated
  using ((select public.lotus_access_ok())) with check ((select public.lotus_access_ok()));

-- The two member functions that write while bypassing RLS get the same check.
create or replace function public.start_direct_conversation(other uuid)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  me   uuid := auth.uid();
  conv uuid;
  v_allow text;
begin
  if me is null then raise exception 'Please log in again.' using errcode = '42501'; end if;
  if not public.lotus_access_ok() then
    raise exception 'LOTUS is not available right now.' using errcode = '42501';
  end if;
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

create or replace function public.mark_conversation_read(conv uuid)
returns void language sql volatile security definer set search_path = '' as $$
  update public.conversation_members set last_read_at = now()
  where conversation_id = conv and user_id = auth.uid() and public.lotus_access_ok();
$$;

create or replace function public.messenger_unread_count()
returns integer language sql stable security definer set search_path = '' as $$
  select case when public.lotus_access_ok() then (
    select count(*)::int
    from public.messages msg
    join public.conversation_members m on m.conversation_id = msg.conversation_id and m.user_id = auth.uid()
    where msg.sender_id <> auth.uid() and msg.created_at > m.last_read_at
  ) else 0 end;
$$;

-- ---------------------------------------------------------------------
-- 5. Role changes and suspensions (server-side permission checks)
-- ---------------------------------------------------------------------
-- p_role: 'none' (remove admin), 'admin' or 'super_admin'. Super Admin only.
create or replace function public.set_admin_role(p_user uuid, p_role text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid  uuid := auth.uid();
  v_from text;
begin
  if v_uid is null or not public.is_lotus_super_admin(v_uid) then
    raise exception 'Only a LOTUS Super Admin can change admin roles.' using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('none', 'admin', 'super_admin') then
    raise exception 'Unknown admin role.' using errcode = '22023';
  end if;
  if p_user is null or p_user = v_uid then
    raise exception 'You cannot change your own admin role.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_user) then
    raise exception 'Member not found.' using errcode = 'P0002';
  end if;
  -- One role change at a time, so two Super Admins can never remove each other at once.
  perform pg_advisory_xact_lock(hashtextextended('lotus:admin_roles', 0));
  select a.role into v_from from public.admin_users a where a.user_id = p_user;
  if coalesce(v_from, 'none') = p_role then return; end if;
  if p_role <> 'none' and public.is_member_suspended(p_user) then
    raise exception 'Reactivate this account before giving it an admin role.' using errcode = '42501';
  end if;
  if v_from = 'super_admin' and (select count(*) from public.admin_users a where a.role = 'super_admin') <= 1 then
    raise exception 'LOTUS must always keep at least one Super Admin.' using errcode = '42501';
  end if;

  if p_role = 'none' then
    delete from public.admin_users where user_id = p_user;
  else
    insert into public.admin_users (user_id, role) values (p_user, p_role)
    on conflict (user_id) do update set role = excluded.role;
  end if;
  perform public.lotus_audit('admin.set_role', 'member', p_user::text,
    jsonb_build_object('from', coalesce(v_from, 'none'), 'to', p_role));
end $$;

-- Suspend (true) or reactivate (false) a member. Admins can suspend ordinary
-- members; administrators must first have their admin role removed by a
-- Super Admin. Nobody can suspend themselves. Nothing is deleted.
create or replace function public.set_member_suspended(p_user uuid, p_suspended boolean, p_reason text default null)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid    uuid := auth.uid();
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if v_uid is null or not public.is_lotus_admin(v_uid) then
    raise exception 'Only LOTUS administrators can suspend or reactivate accounts.' using errcode = '42501';
  end if;
  if p_user is null or p_user = v_uid then
    raise exception 'You cannot suspend or reactivate your own account.' using errcode = '42501';
  end if;
  if p_suspended is null then raise exception 'Choose suspend or reactivate.' using errcode = '22023'; end if;
  if not exists (select 1 from public.profiles p where p.id = p_user) then
    raise exception 'Member not found.' using errcode = 'P0002';
  end if;

  if p_suspended then
    if public.is_lotus_admin(p_user) then
      raise exception 'Administrators cannot be suspended. A Super Admin must remove their admin role first.' using errcode = '42501';
    end if;
    if v_reason = '' then raise exception 'Please give a reason for the suspension.' using errcode = '22023'; end if;
    if char_length(v_reason) > 500 then raise exception 'The reason can be at most 500 characters.' using errcode = '23514'; end if;
    if public.is_member_suspended(p_user) then return; end if;
    insert into public.member_suspensions (user_id, reason, suspended_by) values (p_user, v_reason, v_uid);
    perform public.lotus_audit('member.suspend', 'member', p_user::text, jsonb_build_object('reason', v_reason));
  else
    if not public.is_member_suspended(p_user) then return; end if;
    delete from public.member_suspensions where user_id = p_user;
    perform public.lotus_audit('member.reactivate', 'member', p_user::text,
      case when v_reason = '' then '{}'::jsonb else jsonb_build_object('note', left(v_reason, 500)) end);
  end if;
end $$;

revoke all on function public.set_admin_role(uuid, text) from public, anon;
grant execute on function public.set_admin_role(uuid, text) to authenticated;
revoke all on function public.set_member_suspended(uuid, boolean, text) from public, anon;
grant execute on function public.set_member_suspended(uuid, boolean, text) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Admin Dashboard and Admin > Members
-- ---------------------------------------------------------------------
-- "Active members": not suspended and signed in during the last 30 days.
create or replace function public.admin_dashboard_stats()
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
    'suspendedMembers',  (select count(*) from public.member_suspensions),
    'pendingApplications', (select count(*) from public.creator_applications c where c.status = 'pending'),
    'underReviewApplications', (select count(*) from public.creator_applications c where c.status = 'under_review'),
    'publishedPosts',    (select count(*) from public.posts p where p.hidden_at is null),
    'hiddenPosts',       (select count(*) from public.posts p where p.hidden_at is not null),
    'openReports',       (select count(*) from public.content_reports r where r.status in ('open', 'reviewing')),
    'websiteOnline',     public.lotus_website_online(),
    'generatedAt',       now()
  );
end $$;
revoke all on function public.admin_dashboard_stats() from public, anon;
grant execute on function public.admin_dashboard_stats() to authenticated;

-- Account status for the members shown in Admin > Members (admin_list_members
-- is left unchanged, so older migrations stay safe to re-run).
create or replace function public.admin_member_status(p_ids uuid[])
returns table (
  id               uuid,
  admin_role       text,
  suspended        boolean,
  suspended_reason text,
  suspended_at     timestamptz,
  last_sign_in_at  timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_lotus_admin(auth.uid()) then
    raise exception 'Only LOTUS administrators can see account status.' using errcode = '42501';
  end if;
  return query
    select p.id, a.role, s.user_id is not null, s.reason, s.suspended_at, u.last_sign_in_at
    from public.profiles p
    left join public.admin_users a on a.user_id = p.id
    left join public.member_suspensions s on s.user_id = p.id
    left join auth.users u on u.id = p.id
    where p.id = any ((coalesce(p_ids, '{}'::uuid[]))[1:200]);
end $$;
revoke all on function public.admin_member_status(uuid[]) from public, anon;
grant execute on function public.admin_member_status(uuid[]) to authenticated;

commit;
