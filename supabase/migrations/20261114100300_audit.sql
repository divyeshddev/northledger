-- Phase 2a / 4 of 8: append-only audit log (docs/database/SCHEMA.md §7, TENANT-ISOLATION §4 #25).
--
--  * Monthly range partitions plus a DEFAULT partition, so a missing month never blocks a write (Fable M7).
--  * Append-only: UPDATE, DELETE and TRUNCATE are blocked by triggers (also on every partition), and no API
--    role has any grant on the table except SELECT on the parent. Partitions have RLS enabled and no grants,
--    so a query against a partition directly returns nothing (RLS on a partition is checked on direct access).
--  * Tenant read (Fable H5): rows with a corporation_id need `audit.read` in THAT corporation; rows with no
--    corporation (invitations, role changes) need `audit.read_workspace` (all-scope Owner/Admin); a user's own
--    session/security events (no workspace) are visible to that user.
--  * Writers: audit.write() only, owned by nl_definer, executable by nobody else.

grant create on schema audit to nl_definer;

create sequence audit.audit_logs_id_seq as bigint;

create table audit.audit_logs (
  id             bigint not null default nextval('audit.audit_logs_id_seq'),
  workspace_id   uuid,
  corporation_id uuid,
  actor_user_id  uuid,
  actor_kind     text not null check (actor_kind in ('user', 'system', 'staff')),
  action         text not null check (char_length(action) between 1 and 100),
  entity_type    text not null check (char_length(entity_type) between 1 and 60),
  entity_id      text check (char_length(entity_id) <= 100),
  before         jsonb,
  after          jsonb,
  metadata       jsonb not null default '{}'::jsonb,
  request_id     text check (char_length(request_id) <= 100),
  created_at     timestamptz not null default now(),
  primary key (id, created_at)
) partition by range (created_at);
alter sequence audit.audit_logs_id_seq owned by audit.audit_logs.id;

create index audit_logs_workspace_idx   on audit.audit_logs (workspace_id, created_at desc);
create index audit_logs_corporation_idx on audit.audit_logs (corporation_id, created_at desc);
create index audit_logs_actor_idx       on audit.audit_logs (actor_user_id, created_at desc);

create function audit.block_mutation() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'the audit log is append-only' using errcode = '42501';
end $$;

create trigger audit_logs_no_change before update or delete on audit.audit_logs
  for each row execute function audit.block_mutation();
create trigger audit_logs_no_truncate before truncate on audit.audit_logs
  for each statement execute function audit.block_mutation();

-- Creates the monthly partitions through `now() + p_months_ahead`, hardened as above. Idempotent. Run
-- here for the launch window and by the scheduler (Phase 7) afterwards. Owned by postgres (it creates
-- tables) and executable by nobody else; it is on the catalog allowlist with that reason.
create function audit.ensure_partitions(p_months_ahead integer default 3) returns integer
language plpgsql set search_path = '' as $$
declare
  v_month date := date '2026-11-01';
  v_end   date := (date_trunc('month', now() at time zone 'utc') + make_interval(months => p_months_ahead))::date;
  v_name  text;
  v_made  integer := 0;
begin
  while v_month <= v_end loop
    v_name := 'audit_logs_' || to_char(v_month, 'YYYY_MM');
    if to_regclass('audit.' || v_name) is null then
      execute format(
        'create table audit.%I partition of audit.audit_logs for values from (%L) to (%L)',
        v_name,
        to_char(v_month, 'YYYY-MM-DD') || ' 00:00:00+00',
        to_char(v_month + interval '1 month', 'YYYY-MM-DD') || ' 00:00:00+00');
      execute format('alter table audit.%I enable row level security', v_name);
      execute format('alter table audit.%I force row level security', v_name);
      execute format('revoke all on audit.%I from public, anon, authenticated, service_role', v_name);
      execute format('create trigger no_truncate before truncate on audit.%I for each statement execute function audit.block_mutation()', v_name);
      v_made := v_made + 1;
    end if;
    v_month := (v_month + interval '1 month')::date;
  end loop;
  return v_made;
end $$;

create table audit.audit_logs_default partition of audit.audit_logs default;
alter table audit.audit_logs_default enable row level security;
alter table audit.audit_logs_default force row level security;
revoke all on audit.audit_logs_default from public, anon, authenticated, service_role;
create trigger no_truncate before truncate on audit.audit_logs_default
  for each statement execute function audit.block_mutation();

select audit.ensure_partitions(14);

alter table audit.audit_logs enable row level security;
alter table audit.audit_logs force row level security;

revoke all on audit.audit_logs, audit.audit_logs_id_seq from public, anon, authenticated, service_role;
grant select on audit.audit_logs to authenticated;
grant insert on audit.audit_logs to nl_definer;
grant usage on sequence audit.audit_logs_id_seq to nl_definer;

create policy audit_logs_insert_definer on audit.audit_logs for insert to nl_definer with check (true);
create policy audit_logs_select on audit.audit_logs for select to authenticated
  using (
    (corporation_id is not null
       and corporation_id = any (((select private.corporations_with('audit.read')))::uuid[]))
    or (corporation_id is null and workspace_id is not null
       and workspace_id = any (((select private.workspaces_with('audit.read_workspace')))::uuid[]))
    or (workspace_id is null and entity_type = 'session'
       and actor_user_id = (select private.current_user_id()))
  );

-- The only writer. Callers: other nl_definer / nl_workflow functions. Never executable by an API role.
create function audit.write(
  p_actor_user_id uuid, p_actor_kind text, p_workspace_id uuid, p_corporation_id uuid,
  p_action text, p_entity_type text, p_entity_id text,
  p_before jsonb default null, p_after jsonb default null, p_metadata jsonb default '{}'::jsonb
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into audit.audit_logs
    (workspace_id, corporation_id, actor_user_id, actor_kind, action, entity_type, entity_id, before, after, metadata)
  values
    (p_workspace_id, p_corporation_id, p_actor_user_id, p_actor_kind, p_action, p_entity_type, p_entity_id,
     p_before, p_after, coalesce(p_metadata, '{}'::jsonb));
end $$;
grant execute on function audit.write(uuid, text, uuid, uuid, text, text, text, jsonb, jsonb, jsonb) to nl_workflow;
alter function audit.write(uuid, text, uuid, uuid, text, text, text, jsonb, jsonb, jsonb) owner to nl_definer;

-- Tenant read goes through this view (security_invoker: the caller's RLS applies).
create view public.audit_log_view with (security_invoker = true) as
  select id, workspace_id, corporation_id, actor_user_id, actor_kind, action, entity_type, entity_id,
         before, after, metadata, created_at
  from audit.audit_logs;
grant select on public.audit_log_view to authenticated;

insert into ref.table_classes (table_name, class) values ('audit.audit_logs', 'audit');
revoke create on schema audit from nl_definer;
