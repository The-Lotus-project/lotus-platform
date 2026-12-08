-- =====================================================================
-- LOTUS: create the missing profile for members who signed up before
-- the LOTUS tables existed.
--
-- Why: a profile row is made by the sign-up trigger in
-- 20261130000000_base_schema.sql. Anyone who signed up (Supabase Auth)
-- before that file ran has a login but no row in public.profiles, so
-- after signing in the app cannot load them and /feed cannot open.
--
-- Run AFTER files 1 to 5. Safe to re-run: it only inserts rows that are
-- missing and never changes or deletes an existing row.
-- The whole file runs in one transaction.
-- =====================================================================
begin;
set local client_min_messages = warning;

do $$
begin
  if to_regclass('public.profiles') is null or to_regclass('public.profile_private') is null then
    raise exception 'The LOTUS tables are not installed yet. Run 20261130000000_base_schema.sql and the other migrations first.'
      using errcode = 'P0001';
  end if;
end $$;

do $$
declare
  u      record;
  m      jsonb;
  v_base text;
  v_name text;
  i      int;
begin
  for u in
    select au.id, au.email, au.raw_user_meta_data
    from auth.users au
    where not exists (select 1 from public.profiles p where p.id = au.id)
  loop
    -- Same username rule as the sign-up trigger: from the email, made unique.
    m := coalesce(u.raw_user_meta_data, '{}'::jsonb);
    v_base := left(regexp_replace(lower(split_part(coalesce(u.email, ''), '@', 1)), '[^a-z0-9._]', '', 'g'), 24);
    if char_length(v_base) < 3 then v_base := v_base || 'member'; end if;
    v_name := v_base;
    i := 0;
    while exists (select 1 from public.profiles p where lower(p.username) = v_name) loop
      i := i + 1;
      v_name := v_base || (floor(random() * 9000) + 1000)::int::text;
      if i > 20 then v_name := v_base || replace(left(u.id::text, 8), '-', ''); exit; end if;
    end loop;

    insert into public.profiles (id, username, full_name, location)
    values (u.id, v_name, left(coalesce(nullif(m ->> 'full_name', ''), m ->> 'name', ''), 80), left(coalesce(m ->> 'address', ''), 160))
    on conflict (id) do nothing;
  end loop;
end $$;

-- Private email for every profile that has none yet (owner-only table).
insert into public.profile_private (id, email)
select p.id, coalesce(u.email, '')
from public.profiles p
join auth.users u on u.id = p.id
on conflict (id) do nothing;

commit;
