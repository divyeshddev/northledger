-- Phase 7 / privacy operations: owner-initiated deletion of a workspace (spec Part 22.8 "Retention versus deletion", Part 36).
--
-- The rule the whole design follows: closing an account is not destroying statutory records. A Canadian corporation must generally
-- keep its books and records for six years from the end of the tax year they relate to (CRA; the figure is a provisional owner
-- decision until a CPA confirms it, DECISIONS D-150). So a deletion request has a life cycle, not a delete button:
--
--   requested    owner confirmed (aal2, typed the workspace name, acknowledged the export prompt). The workspace is made read-only
--                (status 'closed') at once and a 30-day grace period starts. The owner can cancel; the old status is restored.
--   sealed       the grace period ended and the workspace holds ledger records. It stays read-only until retention_until
--                (the end of the latest fiscal year that has entries, plus six years). Nothing is deleted yet.
--   erasure_due  nothing is left to retain (no ledger entry ever posted), or retention_until has passed.
--   erased       every tenant row is gone; this tombstone, and the audit log, remain (they hold no business data).
--   cancelled    withdrawn during grace.
--
-- workflow.run_workspace_deletions() makes the time-based moves (pg_cron, daily, via private.register_cron_job). The destructive step
-- workflow.erase_workspace() is separate: the server first deletes the stored files and the Stripe subscriptions, records that with
-- workflow.mark_workspace_storage_purged(), and only then may the rows go (a row cannot be erased before its files).

grant create on schema private, public, workflow to nl_definer;
grant create on schema private to nl_workflow;

-- ── the deletion record ─────────────────────────────────────────────────────────────────────
-- No foreign key to workspaces on purpose: the tombstone must outlive the workspace.
create table platform.workspace_deletions (
  workspace_id           uuid primary key,
  requested_by           uuid,
  requested_at           timestamptz not null default now(),
  export_acknowledged_at timestamptz not null,
  grace_ends_at          timestamptz not null,
  previous_status        text not null check (previous_status in ('active', 'suspended', 'closed')),
  status                 text not null default 'requested'
                         check (status in ('requested', 'cancelled', 'sealed', 'erasure_due', 'erased')),
  sealed_at              timestamptz,
  retention_until        date,
  storage_purged_at      timestamptz,
  erased_at              timestamptz,
  updated_at             timestamptz not null default now()
);
alter table platform.workspace_deletions enable row level security;
alter table platform.workspace_deletions force row level security;
revoke all on platform.workspace_deletions from public, anon, authenticated, service_role;
grant select, insert, update on platform.workspace_deletions to nl_definer;
create policy workspace_deletions_definer on platform.workspace_deletions for all to nl_definer using (true) with check (true);
insert into ref.table_classes (table_name, class) values ('platform.workspace_deletions', 'platform');

-- ── policy values ───────────────────────────────────────────────────────────────────────────
create function private.deletion_grace() returns interval
language sql immutable set search_path = '' as $$ select interval '30 days' $$;

-- Six years from the end of the latest fiscal year in which a journal entry exists. Null when no entry was ever posted (nothing
-- statutory to keep). Owned by nl_workflow, the one identity that may read the ledger.
create function private.workspace_retention_until(p_workspace uuid) returns date
language sql stable security definer set search_path = '' as $$
  select (max(fy.end_date) + interval '6 years')::date
    from ledger.fiscal_years fy
   where fy.workspace_id = p_workspace
     and exists (select 1 from ledger.journal_entries je
                  where je.corporation_id = fy.corporation_id and je.entry_date between fy.start_date and fy.end_date)
$$;
grant execute on function private.workspace_retention_until(uuid) to nl_definer;
alter function private.workspace_retention_until(uuid) owner to nl_workflow;

-- ── owner-facing functions ──────────────────────────────────────────────────────────────────
create function public.request_workspace_deletion(p_workspace_id uuid, p_confirm_name text, p_export_acknowledged boolean)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_ws public.workspaces;
  v_until date;
  v_ends timestamptz := now() + private.deletion_grace();
begin
  perform private.require_workspace_cap(p_workspace_id, 'workspace.close');
  perform private.require_aal2();
  if p_export_acknowledged is not true then
    raise exception 'Confirm that you have exported your records, or that you accept deleting without an export.' using errcode = '22023';
  end if;
  select * into v_ws from public.workspaces where id = p_workspace_id;
  if not found or v_ws.status = 'suspended' then
    raise exception 'This workspace cannot be deleted right now.' using errcode = '42501';
  end if;
  if btrim(coalesce(p_confirm_name, '')) is distinct from v_ws.name then
    raise exception 'Type the workspace name exactly to confirm.' using errcode = '22023';
  end if;
  if exists (select 1 from platform.workspace_deletions d
              where d.workspace_id = p_workspace_id and d.status in ('requested', 'sealed', 'erasure_due', 'erased')) then
    raise exception 'Deletion is already under way for this workspace.' using errcode = '42501';
  end if;
  v_until := private.workspace_retention_until(p_workspace_id);
  insert into platform.workspace_deletions
    (workspace_id, requested_by, requested_at, export_acknowledged_at, grace_ends_at, previous_status, status,
     sealed_at, retention_until, storage_purged_at, erased_at, updated_at)
  values (p_workspace_id, v_uid, now(), now(), v_ends, v_ws.status, 'requested', null, null, null, null, now())
  on conflict (workspace_id) do update
    set requested_by = excluded.requested_by, requested_at = excluded.requested_at,
        export_acknowledged_at = excluded.export_acknowledged_at, grace_ends_at = excluded.grace_ends_at,
        previous_status = excluded.previous_status, status = 'requested', sealed_at = null, retention_until = null,
        storage_purged_at = null, erased_at = null, updated_at = now();
  update public.workspaces set status = 'closed' where id = p_workspace_id;
  perform audit.write(v_uid, 'user', p_workspace_id, null, 'workspace.deletion_requested', 'workspace', p_workspace_id::text,
    null, null, pg_catalog.jsonb_build_object('grace_ends_at', v_ends, 'retention_until_estimate', v_until));
  return pg_catalog.jsonb_build_object('status', 'requested', 'grace_ends_at', v_ends, 'retention_until', v_until,
                                       'has_statutory_records', v_until is not null);
end $$;

create function public.cancel_workspace_deletion(p_workspace_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.require_user(); v_d platform.workspace_deletions;
begin
  perform private.require_workspace_cap(p_workspace_id, 'workspace.close');
  select * into v_d from platform.workspace_deletions where workspace_id = p_workspace_id and status = 'requested' for update;
  if not found then
    raise exception 'There is no deletion request to cancel. After the grace period it can no longer be withdrawn.' using errcode = 'P0002';
  end if;
  update platform.workspace_deletions set status = 'cancelled', updated_at = now() where workspace_id = p_workspace_id;
  update public.workspaces set status = v_d.previous_status where id = p_workspace_id;
  perform audit.write(v_uid, 'user', p_workspace_id, null, 'workspace.deletion_cancelled', 'workspace', p_workspace_id::text);
end $$;

create function public.workspace_deletion_status(p_workspace_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_d platform.workspace_deletions;
begin
  perform private.require_workspace_cap(p_workspace_id, 'workspace.close');
  select * into v_d from platform.workspace_deletions where workspace_id = p_workspace_id;
  if not found then
    return pg_catalog.jsonb_build_object('status', 'none', 'retention_until', private.workspace_retention_until(p_workspace_id));
  end if;
  return pg_catalog.jsonb_build_object('status', v_d.status, 'grace_ends_at', v_d.grace_ends_at,
    'retention_until', coalesce(v_d.retention_until, case when v_d.status = 'requested' then private.workspace_retention_until(p_workspace_id) end),
    'can_cancel', v_d.status = 'requested');
end $$;

grant execute on function public.request_workspace_deletion(uuid, text, boolean), public.cancel_workspace_deletion(uuid),
  public.workspace_deletion_status(uuid) to authenticated;

-- ── the daily job: time-based moves only, nothing is deleted here ────────────────────────────
create function workflow.run_workspace_deletions() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r record; v_until date; v_sealed integer := 0; v_due integer := 0;
begin
  for r in select d.workspace_id from platform.workspace_deletions d
            where d.status = 'requested' and d.grace_ends_at <= now() order by d.workspace_id for update skip locked
  loop
    v_until := private.workspace_retention_until(r.workspace_id);
    update platform.workspace_deletions
       set status = case when v_until is null then 'erasure_due' else 'sealed' end, sealed_at = now(), retention_until = v_until,
           updated_at = now()
     where workspace_id = r.workspace_id;
    perform audit.write(null, 'system', r.workspace_id, null, 'workspace.deletion_sealed', 'workspace', r.workspace_id::text,
      null, null, pg_catalog.jsonb_build_object('retention_until', v_until, 'erasure_due', v_until is null));
    if v_until is null then v_due := v_due + 1; else v_sealed := v_sealed + 1; end if;
  end loop;
  for r in select d.workspace_id from platform.workspace_deletions d
            where d.status = 'sealed' and d.retention_until <= current_date order by d.workspace_id for update skip locked
  loop
    update platform.workspace_deletions set status = 'erasure_due', updated_at = now() where workspace_id = r.workspace_id;
    perform audit.write(null, 'system', r.workspace_id, null, 'workspace.erasure_due', 'workspace', r.workspace_id::text);
    v_due := v_due + 1;
  end loop;
  return pg_catalog.jsonb_build_object('sealed', v_sealed, 'erasure_due', v_due);
end $$;

-- ── what the server needs before it erases ──────────────────────────────────────────────────
create function workflow.workspace_erasure_due() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(pg_catalog.jsonb_agg(d.workspace_id order by d.workspace_id), '[]'::jsonb)
    from platform.workspace_deletions d where d.status = 'erasure_due'
$$;

-- Stripe subscriptions of a workspace that are not already cancelled (the server cancels them: at period end on request,
-- immediately before erasure).
create function workflow.workspace_subscription_ids(p_workspace_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(pg_catalog.jsonb_agg(s.stripe_subscription_id order by s.stripe_subscription_id), '[]'::jsonb)
    from public.subscriptions s
   where s.workspace_id = p_workspace_id and coalesce(s.stripe_status, 'incomplete') <> 'canceled'
$$;

-- Keyset page of the stored file paths of a workspace (the server deletes them from the bucket). Only for a workspace whose
-- deletion is due: a normal workspace's paths are never listed.
create function workflow.workspace_storage_paths(p_workspace_id uuid, p_after text, p_limit integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_limit is null or p_limit < 1 or p_limit > 500 then
    raise exception 'Choose a page of 1 to 500 paths.' using errcode = '22023';
  end if;
  if not exists (select 1 from platform.workspace_deletions d where d.workspace_id = p_workspace_id and d.status = 'erasure_due') then
    raise exception 'Not found.' using errcode = 'P0002';
  end if;
  return (select coalesce(pg_catalog.jsonb_agg(x.storage_path order by x.storage_path), '[]'::jsonb)
            from (select doc.storage_path from public.documents doc
                   where doc.workspace_id = p_workspace_id and (p_after is null or doc.storage_path > p_after)
                   order by doc.storage_path limit p_limit) x);
end $$;

create function workflow.mark_workspace_storage_purged(p_workspace_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update platform.workspace_deletions set storage_purged_at = now(), updated_at = now()
   where workspace_id = p_workspace_id and status = 'erasure_due';
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  perform audit.write(null, 'system', p_workspace_id, null, 'workspace.storage_purged', 'workspace', p_workspace_id::text);
end $$;

-- ── the destructive step ────────────────────────────────────────────────────────────────────
-- Owned by postgres, not nl_definer or nl_workflow. Erasing a corporation's records has to get past the append-only ledger and
-- freeze triggers, which no application identity can. It does NOT switch triggers or foreign keys off. Instead (migration
-- 20261220100100) every row-level trigger that fires on DELETE carries a WHEN clause that exempts a row only when
--     the transaction-local setting nl.erasure_workspace equals the ROW'S OWN workspace id   AND   current_user is postgres.
-- This function sets that setting (set_config(..., true): it dies with the transaction) and is the only code that does. Foreign
-- keys stay enforced, so the tables are deleted in whatever order the keys allow: a table whose rows are still referenced is
-- retried after the others (a savepoint per attempt). Which tables: every table of ref.table_classes that carries workspace_id
-- or corporation_id, so a later table is included automatically (a pgTAP test pins that nothing is left). It refuses unless the
-- deletion is erasure_due, the retention date has passed and the stored files are already gone. One audit row survives the
-- delete: workspace, who asked, when, row counts per table.
create function workflow.erase_workspace(p_workspace_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d platform.workspace_deletions; r record; v_corps uuid[]; v_n bigint; v_total bigint := 0;
  v_pending text[] := '{}'; v_next text[]; v_tn text; v_progress boolean; v_counts jsonb := '{}'::jsonb;
  v_cols jsonb := '{}'::jsonb;
begin
  select * into d from platform.workspace_deletions where workspace_id = p_workspace_id for update;
  if not found or d.status <> 'erasure_due' or d.storage_purged_at is null
     or (d.retention_until is not null and d.retention_until > current_date) then
    raise exception 'This workspace is not ready to be erased.' using errcode = '42501';
  end if;
  select coalesce(pg_catalog.array_agg(c.id), '{}') into v_corps from public.corporations c where c.workspace_id = p_workspace_id;
  for r in
    select t.table_name as tn,
           case when exists (select 1 from pg_catalog.pg_attribute a where a.attrelid = t.table_name::regclass
                              and a.attname = 'workspace_id' and not a.attisdropped) then 'workspace_id'
                when exists (select 1 from pg_catalog.pg_attribute a where a.attrelid = t.table_name::regclass
                              and a.attname = 'corporation_id' and not a.attisdropped) then 'corporation_id' end as col
      from ref.table_classes t
     where t.class not in ('global_reference', 'audit')
       and t.table_name not in ('platform.workspace_deletions', 'public.workspaces')
  loop
    if r.col is not null then
      v_pending := v_pending || r.tn;
      v_cols := v_cols || pg_catalog.jsonb_build_object(r.tn, r.col);
    end if;
  end loop;
  perform pg_catalog.set_config('nl.erasure_workspace', p_workspace_id::text, true);
  loop
    v_progress := false; v_next := '{}';
    foreach v_tn in array v_pending loop
      begin
        if v_cols ->> v_tn = 'workspace_id' then
          execute pg_catalog.format('delete from %s where workspace_id = $1', v_tn::regclass) using p_workspace_id;
        else
          execute pg_catalog.format('delete from %s where corporation_id = any ($1)', v_tn::regclass) using v_corps;
        end if;
        get diagnostics v_n = row_count;
        if v_n > 0 then v_counts := v_counts || pg_catalog.jsonb_build_object(v_tn, v_n); end if;
        v_total := v_total + v_n;
        v_progress := true;
      exception when foreign_key_violation then
        v_next := v_next || v_tn;
      end;
    end loop;
    exit when pg_catalog.cardinality(v_next) = 0;
    if not v_progress then
      raise exception 'Erasure could not order these tables: %', pg_catalog.array_to_string(v_next, ', ') using errcode = '23503';
    end if;
    v_pending := v_next;
  end loop;
  delete from public.workspaces where id = p_workspace_id;
  perform pg_catalog.set_config('nl.erasure_workspace', '', true);
  update platform.workspace_deletions set status = 'erased', erased_at = now(), updated_at = now() where workspace_id = p_workspace_id;
  insert into audit.audit_logs (workspace_id, corporation_id, actor_user_id, actor_kind, action, entity_type, entity_id, metadata)
  values (p_workspace_id, null, d.requested_by, 'system', 'workspace.erased', 'workspace', p_workspace_id::text,
          pg_catalog.jsonb_build_object('rows_deleted', v_total, 'rows_by_table', v_counts, 'requested_by', d.requested_by,
            'requested_at', d.requested_at, 'retention_until', d.retention_until, 'erased_at', now()));
  return pg_catalog.jsonb_build_object('erased', true, 'rows_deleted', v_total);
end $$;

grant execute on function
  workflow.run_workspace_deletions(), workflow.workspace_erasure_due(), workflow.workspace_subscription_ids(uuid),
  workflow.workspace_storage_paths(uuid, text, integer), workflow.mark_workspace_storage_purged(uuid),
  workflow.erase_workspace(uuid)
  to service_role;
grant execute on function workflow.run_workspace_deletions() to postgres;

-- Ownership: the definer functions belong to nl_definer (erase_workspace deliberately stays with postgres).
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where ((n.nspname = 'public' and p.proname in ('request_workspace_deletion', 'cancel_workspace_deletion', 'workspace_deletion_status'))
        or (n.nspname = 'workflow' and p.proname in ('run_workspace_deletions', 'workspace_erasure_due', 'workspace_subscription_ids',
              'workspace_storage_paths', 'mark_workspace_storage_purged'))
        or (n.nspname = 'private' and p.proname = 'deletion_grace'))
      and pg_get_userbyid(p.proowner) = 'postgres'
  loop
    execute format('alter function %s owner to nl_definer', r.sig);
  end loop;
end $$;

-- The daily job (03:17 server time). No-op where pg_cron is not installed, like the task reminders.
select private.register_cron_job('nl-workspace-deletions', '17 3 * * *', 'select workflow.run_workspace_deletions()');

revoke create on schema private, public, workflow from nl_definer;
revoke create on schema private from nl_workflow;
