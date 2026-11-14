-- Phase 2a / 6 of 8: platform staff and support grants, rate limits, and the first workflow.* functions
-- (server-called, service_role only, actor passed as a parameter; docs/database/SCHEMA.md §1.1, §7).
--
-- Staff are NOT workspace members and no tenant policy mentions them: a staff JWT reads zero tenant rows.
-- Support access is a time-limited grant that the workspace Owner approves and can revoke at any time.
-- (The staff request path and the support.* read RPCs arrive with the admin panel in Phase 7; only the
-- tables and the owner's approve / revoke functions exist now.)

grant create on schema public, workflow to nl_definer;

create table platform.platform_staff (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  role       text not null default 'support' check (role in ('support', 'admin')),
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

create table platform.support_access_grants (
  id                        uuid primary key default gen_random_uuid(),
  staff_user_id             uuid not null references platform.platform_staff (user_id),
  workspace_id              uuid not null references public.workspaces (id) on delete cascade,
  scope                     text not null check (scope in ('read_metadata', 'read_financial')),
  reason                    text not null check (char_length(reason) between 5 and 500),
  requested_at              timestamptz not null default now(),
  granted_by_owner_user_id  uuid references auth.users (id),
  approved_at               timestamptz,
  starts_at                 timestamptz,
  expires_at                timestamptz,
  revoked_at                timestamptz,
  check ((approved_at is null) = (starts_at is null and expires_at is null and granted_by_owner_user_id is null)),
  check (expires_at is null or (expires_at > starts_at and expires_at <= starts_at + interval '8 hours'))
);
create index support_access_grants_workspace_idx on platform.support_access_grants (workspace_id, requested_at desc);

create table ops.rate_limits (
  key          text not null check (char_length(key) between 1 and 200),
  window_start timestamptz not null,
  hits         integer not null default 0,
  primary key (key, window_start)
);

alter table platform.platform_staff        enable row level security;
alter table platform.support_access_grants enable row level security;
alter table ops.rate_limits                enable row level security;
alter table platform.platform_staff        force row level security;
alter table platform.support_access_grants force row level security;
alter table ops.rate_limits                force row level security;

revoke all on platform.platform_staff, platform.support_access_grants, ops.rate_limits
  from public, anon, authenticated, service_role;
grant select on platform.platform_staff to nl_definer;
grant select, update on platform.support_access_grants to nl_definer;
grant select, insert, update, delete on ops.rate_limits to nl_definer;
create policy platform_staff_definer on platform.platform_staff for select to nl_definer using (true);
create policy support_access_grants_definer on platform.support_access_grants for all to nl_definer using (true) with check (true);
create policy rate_limits_definer on ops.rate_limits for all to nl_definer using (true) with check (true);
-- No policy for authenticated / anon / service_role on any of the three tables: they read nothing.

insert into ref.table_classes (table_name, class) values
  ('platform.platform_staff', 'platform'), ('platform.support_access_grants', 'platform'), ('ops.rate_limits', 'ops');

-- ── Owner approves or revokes a support grant (visible to and controlled by the workspace Owner) ──
create function public.approve_support_access(p_grant_id uuid, p_duration_minutes integer default 60) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_grant platform.support_access_grants;
begin
  select * into v_grant from platform.support_access_grants where id = p_grant_id for update;
  if not found or not (v_grant.workspace_id = any (private.my_workspaces())) then
    raise exception 'Not found.' using errcode = 'P0002';
  end if;
  perform private.require_workspace_cap(v_grant.workspace_id, 'security.manage');
  if p_duration_minutes not between 5 and 480 then
    raise exception 'Choose between 5 minutes and 8 hours.' using errcode = '22023';
  end if;
  if v_grant.approved_at is not null or v_grant.revoked_at is not null then
    raise exception 'This request has already been handled.' using errcode = '23505';
  end if;
  update platform.support_access_grants
     set approved_at = now(), starts_at = now(), expires_at = now() + make_interval(mins => p_duration_minutes),
         granted_by_owner_user_id = v_uid
   where id = p_grant_id;
  perform audit.write(v_uid, 'user', v_grant.workspace_id, null, 'support_access.approved', 'support_grant',
    p_grant_id::text, null, jsonb_build_object('scope', v_grant.scope, 'minutes', p_duration_minutes));
end $$;

create function public.revoke_support_access(p_grant_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_grant platform.support_access_grants;
begin
  select * into v_grant from platform.support_access_grants where id = p_grant_id for update;
  if not found or not (v_grant.workspace_id = any (private.my_workspaces())) then
    raise exception 'Not found.' using errcode = 'P0002';
  end if;
  perform private.require_workspace_cap(v_grant.workspace_id, 'security.revoke');   -- never blocked by a read-only state
  update platform.support_access_grants set revoked_at = coalesce(revoked_at, now()) where id = p_grant_id;
  perform audit.write(v_uid, 'user', v_grant.workspace_id, null, 'support_access.revoked', 'support_grant', p_grant_id::text);
end $$;

grant execute on function public.approve_support_access(uuid, integer), public.revoke_support_access(uuid) to authenticated;

-- ── workflow.*: callable only with the secret key. The actor is a parameter and is re-verified in SQL. ──
-- Fixed-window rate limiter shared by every serverless instance. Returns true when the call is allowed.
create function workflow.rate_limit_hit(p_key text, p_limit integer, p_window_seconds integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_start timestamptz;
  v_hits integer;
begin
  if p_key is null or char_length(p_key) not between 1 and 200 or p_limit not between 1 and 10000
     or p_window_seconds not between 1 and 86400 then
    raise exception 'invalid rate limit call' using errcode = '22023';
  end if;
  v_start := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  insert into ops.rate_limits as rl (key, window_start, hits) values (p_key, v_start, 1)
  on conflict (key, window_start) do update set hits = rl.hits + 1
  returning rl.hits into v_hits;
  if random() < 0.02 then
    delete from ops.rate_limits where window_start < now() - interval '1 day';
  end if;
  return v_hits <= p_limit;
end $$;

-- Sign-in and security events for the audit log, recorded by the server after Supabase Auth succeeds.
create function workflow.log_auth_event(p_actor_user_id uuid, p_event text, p_metadata jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_event not in ('sign_in', 'sign_out', 'sign_in_failed', 'password_reset_requested', 'password_changed',
                     'mfa_enrolled', 'mfa_removed') then
    raise exception 'unknown event' using errcode = '22023';
  end if;
  if p_actor_user_id is null or not exists (select 1 from public.profiles p where p.id = p_actor_user_id) then
    raise exception 'unknown user' using errcode = 'P0002';
  end if;
  perform audit.write(p_actor_user_id, 'user', null, null, 'auth.' || p_event, 'session', p_actor_user_id::text,
                      null, null, coalesce(p_metadata, '{}'::jsonb) - 'password' - 'token' - 'access_token' - 'refresh_token');
end $$;

-- The server has verified the uploaded object (size, magic bytes, hash) and now records the outcome.
-- The actor is re-checked: they must hold document.write in this corporation, and the document must be theirs
-- to finalize (same corporation, still pending).
create function workflow.finalize_document(
  p_actor_user_id uuid, p_corporation_id uuid, p_document_id uuid,
  p_accepted boolean, p_sha256 text default null, p_file_size bigint default null
) returns void language plpgsql security definer set search_path = '' as $$
declare v_doc public.documents;
begin
  if p_actor_user_id is null
     or not (p_corporation_id = any (private.user_corporations_with(p_actor_user_id, 'document.write'))) then
    raise exception 'Not found.' using errcode = 'P0002';
  end if;
  select * into v_doc from public.documents
   where id = p_document_id and corporation_id = p_corporation_id and status = 'pending' for update;
  if not found then
    raise exception 'Not found.' using errcode = 'P0002';
  end if;
  update public.documents
     set status = case when p_accepted then 'available' else 'rejected' end,
         sha256 = case when p_accepted then p_sha256 else sha256 end,
         file_size = coalesce(p_file_size, file_size)
   where id = p_document_id;
  perform audit.write(p_actor_user_id, 'user', v_doc.workspace_id, p_corporation_id,
    case when p_accepted then 'document.uploaded' else 'document.rejected' end,
    'document', p_document_id::text, null, jsonb_build_object('file_name', v_doc.file_name));
end $$;

grant execute on function workflow.rate_limit_hit(text, integer, integer),
  workflow.log_auth_event(uuid, text, jsonb),
  workflow.finalize_document(uuid, uuid, uuid, boolean, text, bigint)
  to service_role;
grant select on public.profiles to nl_definer;

do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private', 'workflow') and p.prosecdef
      and pg_get_userbyid(p.proowner) = 'postgres' and p.proname <> 'verified_email_of'
  loop
    execute format('alter function %s owner to nl_definer', r.sig);
  end loop;
end $$;
revoke create on schema public, workflow from nl_definer;
