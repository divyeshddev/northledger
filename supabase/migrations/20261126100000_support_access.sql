-- Phase 7 / platform administration: time-limited, audited support access.
--
-- Rules (spec Part 22.8, prompt 07):
--   * Staff are identified by platform.platform_staff, not by any tenant role. A staff session reads no tenant table.
--   * Staff may LIST tenants (workspace name, status, plan, counts: platform metadata, no business data).
--   * Looking inside one tenant needs a grant: staff ask (with a reason), the workspace Owner approves for 5 minutes to 8 hours,
--     and may revoke at any time. Without an approved, unexpired, unrevoked grant the read is refused.
--   * Every request and every read is written to the audit log against the workspace, where the Owner and Admins can read it.
--   * Only the read_metadata scope can be requested today. read_financial exists in the table but nothing can use it yet, and the
--     request function says so rather than pretending.
grant create on schema workflow, public, private to nl_definer;
grant insert on platform.support_access_grants to nl_definer;

-- ── owner side: what has support asked for, and what did they do ─────────────────────────────
create function public.workspace_support_access(p_workspace_id uuid)
returns table (id uuid, scope text, reason text, requested_at timestamptz, approved_at timestamptz, expires_at timestamptz,
               revoked_at timestamptz, state text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_workspace_cap(p_workspace_id, 'audit.read_workspace');
  return query
    select g.id, g.scope, g.reason, g.requested_at, g.approved_at, g.expires_at, g.revoked_at,
           case when g.revoked_at is not null then 'revoked'
                when g.approved_at is null then 'pending'
                when g.expires_at <= now() then 'expired'
                else 'active' end
      from platform.support_access_grants g
     where g.workspace_id = p_workspace_id
     order by g.requested_at desc
     limit 100;
end $$;
grant execute on function public.workspace_support_access(uuid) to authenticated;

-- ── staff side (server only: secret key, actor passed and re-verified) ───────────────────────
-- One definition of "is this user active platform staff". nl_definer cannot call into schema workflow, so the other staff
-- functions use this private helper rather than workflow.staff_identity.
create function private.require_staff(p_user_id uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare v_role text;
begin
  select s.role into v_role from platform.platform_staff s where s.user_id = p_user_id and s.active;
  if v_role is null then raise exception 'Not found.' using errcode = 'P0002'; end if;
  return v_role;
end $$;

create function workflow.staff_identity(p_user_id uuid) returns text
language sql stable security definer set search_path = '' as $$ select private.require_staff(p_user_id) $$;

create function workflow.admin_tenants(p_staff_user_id uuid, p_limit integer, p_offset integer)
returns table (workspace_id uuid, name text, status text, created_at timestamptz, mode text, plan_key text,
               corporations bigint, members bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff(p_staff_user_id);
  if p_limit is null or p_limit not between 1 and 100 or p_offset is null or p_offset < 0 then
    raise exception 'Choose a page of 1 to 100 rows.' using errcode = '22023';
  end if;
  return query
    select w.id, w.name, w.status, w.created_at, e.mode, e.plan_key,
           (select count(*) from public.corporations c where c.workspace_id = w.id),
           (select count(*) from public.workspace_members m where m.workspace_id = w.id and m.status = 'active')
      from public.workspaces w left join public.workspace_entitlements e on e.workspace_id = w.id
     order by w.created_at desc, w.id
     limit p_limit offset p_offset;
end $$;

create function workflow.staff_request_support_access(p_staff_user_id uuid, p_workspace_id uuid, p_scope text, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform private.require_staff(p_staff_user_id);
  if p_scope is distinct from 'read_metadata' then
    raise exception 'Only read_metadata access can be requested at present.' using errcode = '22023';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 5 and 500 then
    raise exception 'Give a reason of 5 to 500 characters.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.workspaces w where w.id = p_workspace_id) then
    raise exception 'Not found.' using errcode = 'P0002';
  end if;
  -- one open request per staff member and workspace
  select g.id into v_id from platform.support_access_grants g
   where g.staff_user_id = p_staff_user_id and g.workspace_id = p_workspace_id and g.approved_at is null and g.revoked_at is null
     and g.requested_at > now() - interval '24 hours';
  if v_id is not null then return v_id; end if;
  insert into platform.support_access_grants (staff_user_id, workspace_id, scope, reason)
    values (p_staff_user_id, p_workspace_id, p_scope, btrim(p_reason)) returning id into v_id;
  perform audit.write(p_staff_user_id, 'staff', p_workspace_id, null, 'support_access.requested', 'support_grant', v_id::text, null,
    pg_catalog.jsonb_build_object('scope', p_scope, 'reason', btrim(p_reason)));
  return v_id;
end $$;

-- The one read a support person can do inside a tenant: a metadata summary. Needs a live grant; every call is audited.
create function workflow.support_workspace_summary(p_staff_user_id uuid, p_workspace_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_grant uuid; v_out jsonb;
begin
  perform private.require_staff(p_staff_user_id);
  select g.id into v_grant from platform.support_access_grants g
   where g.staff_user_id = p_staff_user_id and g.workspace_id = p_workspace_id and g.approved_at is not null
     and g.revoked_at is null and g.starts_at <= now() and g.expires_at > now()
   order by g.expires_at desc limit 1;
  if v_grant is null then
    raise exception 'There is no active support access for this workspace. Ask the owner to approve a request.' using errcode = '42501';
  end if;
  select pg_catalog.jsonb_build_object(
      'workspace', (select pg_catalog.jsonb_build_object('id', w.id, 'name', w.name, 'status', w.status, 'created_at', w.created_at)
                      from public.workspaces w where w.id = p_workspace_id),
      'subscription', (select pg_catalog.jsonb_build_object('mode', e.mode, 'plan', e.plan_key) from public.workspace_entitlements e where e.workspace_id = p_workspace_id),
      'corporations', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', c.id, 'legal_name', c.legal_name, 'province', c.province)
                                  order by c.legal_name) from public.corporations c where c.workspace_id = p_workspace_id), '[]'::jsonb),
      'members_by_role', coalesce((select pg_catalog.jsonb_object_agg(r.role, r.n) from
                                  (select m.role::text as role, count(*) as n from public.workspace_members m
                                    where m.workspace_id = p_workspace_id and m.status = 'active' group by m.role) r), '{}'::jsonb))
    into v_out;
  perform audit.write(p_staff_user_id, 'staff', p_workspace_id, null, 'support_access.read', 'support_grant', v_grant::text, null,
    pg_catalog.jsonb_build_object('what', 'workspace_summary'));
  return v_out;
end $$;

grant execute on function workflow.staff_identity(uuid), workflow.admin_tenants(uuid, integer, integer),
  workflow.staff_request_support_access(uuid, uuid, text, text), workflow.support_workspace_summary(uuid, uuid) to service_role;
do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where pg_get_userbyid(p.proowner) = 'postgres' and ((n.nspname = 'workflow' and p.proname in ('staff_identity','admin_tenants','staff_request_support_access','support_workspace_summary'))
      or (n.nspname = 'public' and p.proname = 'workspace_support_access') or (n.nspname = 'private' and p.proname = 'require_staff'))
  loop execute format('alter function %s owner to nl_definer', r.sig); end loop;
end $$;
revoke create on schema workflow, public, private from nl_definer;
