-- =====================================================================
-- LOTUS: final integration (Admin > Members)
--
-- Run AFTER 20261203000000_backend_core.sql. Safe to re-run; additive only
-- (it adds one function and changes no table or row).
--
-- admin_list_members: the Members section of the Admin Dashboard. It shows
-- an administrator each member's login email (otherwise owner-only), role,
-- verification and creator status. It is SECURITY DEFINER and checks
-- is_lotus_admin() itself, so an ordinary member calling it directly gets
-- "permission denied" (42501), whatever the browser does.
-- Making someone an administrator stays SQL-editor only (admin_users has no
-- member write policy), so no one can grant themselves admin from the app.
-- =====================================================================
begin;
set local client_min_messages = warning;

create or replace function public.admin_list_members(p_search text default '', p_limit int default 50, p_offset int default 0)
returns table (
  id             uuid,
  username       text,
  full_name      text,
  avatar_url     text,
  email          text,
  location       text,
  is_verified    boolean,
  is_admin       boolean,
  creator_status text,
  joined_at      timestamptz,
  post_count     bigint
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_q text := btrim(coalesce(p_search, ''));
begin
  if not public.is_lotus_admin(auth.uid()) then
    raise exception 'Only LOTUS administrators can list members.' using errcode = '42501';
  end if;
  -- Search text is matched literally (no LIKE wildcards from the caller).
  v_q := replace(replace(replace(left(v_q, 80), '\', '\\'), '%', '\%'), '_', '\_');
  return query
    select p.id, p.username, p.full_name, p.avatar_url,
           coalesce(pp.email, '')::text,
           p.location, p.is_verified,
           exists (select 1 from public.admin_users a where a.user_id = p.id),
           (select ca.status::text from public.creator_applications ca where ca.user_id = p.id order by ca.created_at desc limit 1),
           p.created_at,
           (select count(*) from public.posts po where po.author_id = p.id)
    from public.profiles p
    left join public.profile_private pp on pp.id = p.id
    where v_q = ''
       or p.full_name ilike '%' || v_q || '%'
       or p.username ilike '%' || v_q || '%'
       or pp.email ilike '%' || v_q || '%'
    order by p.created_at desc, p.id
    limit least(greatest(coalesce(p_limit, 50), 1), 100)
    offset greatest(coalesce(p_offset, 0), 0);
end $$;
revoke all on function public.admin_list_members(text, int, int) from public, anon;
grant execute on function public.admin_list_members(text, int, int) to authenticated;

commit;
