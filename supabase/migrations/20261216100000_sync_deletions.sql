-- Phase 9: delete tombstones for incremental sync. A client that syncs with updatedSince also needs to learn which rows were
-- hard-deleted (draft invoices, draft expenses, unbilled time entries). Every other record is voided or archived, never deleted.
-- Operational table, no API access: written only by the trigger below, read only by workflow.sync_deletions (secret key).
grant create on schema private, workflow to nl_definer;

create table ops.sync_deletions (
  id             bigint generated always as identity primary key,
  corporation_id uuid not null,
  table_name     text not null check (table_name in ('invoices', 'expenses', 'time_entries')),
  row_id         uuid not null,
  deleted_at     timestamptz not null default now()
);
create index sync_deletions_lookup_idx on ops.sync_deletions (corporation_id, deleted_at);
alter table ops.sync_deletions enable row level security;
alter table ops.sync_deletions force row level security;
revoke all on ops.sync_deletions from public, anon, authenticated, service_role;
grant select, insert, delete on ops.sync_deletions to nl_definer;
create policy sync_deletions_definer on ops.sync_deletions for all to nl_definer using (true) with check (true);
insert into ref.table_classes (table_name, class) values ('ops.sync_deletions', 'ops');

-- Records a deleted row's id. SECURITY DEFINER so a user-session delete (time entries) can write to the ops table. Keeps 90 days.
create function private.record_deletion() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into ops.sync_deletions (corporation_id, table_name, row_id) values (old.corporation_id, tg_table_name, old.id);
  if random() < 0.01 then
    delete from ops.sync_deletions where deleted_at < now() - interval '90 days';
  end if;
  return old;
end $$;
create trigger invoices_record_deletion after delete on public.invoices for each row execute function private.record_deletion();
create trigger expenses_record_deletion after delete on public.expenses for each row execute function private.record_deletion();
create trigger time_entries_record_deletion after delete on public.time_entries for each row execute function private.record_deletion();

-- (the owner changes after the triggers exist: the migration role loses EXECUTE once nl_definer owns the function)
alter function private.record_deletion() owner to nl_definer;

-- Rows deleted in a corporation since a time, oldest first. The caller needs read access to the corporation (the ids were
-- already visible to them). horizon is the oldest change still kept: a client whose last sync is older does a full refresh.
create function workflow.sync_deletions(p_actor_user_id uuid, p_corporation_id uuid, p_since timestamptz, p_limit integer default 500)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_items jsonb;
begin
  if p_actor_user_id is null or p_corporation_id is null
     or not (p_corporation_id = any (private.user_corporations_with(p_actor_user_id, 'corporation.read'))) then
    raise exception 'Not found.' using errcode = 'P0002';
  end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('table', d.table_name, 'id', d.row_id, 'deletedAt', d.deleted_at)
                  order by d.deleted_at, d.id), '[]'::jsonb)
    into v_items
  from (select * from ops.sync_deletions s
        where s.corporation_id = p_corporation_id and (p_since is null or s.deleted_at >= p_since)
        order by s.deleted_at, s.id limit least(greatest(coalesce(p_limit, 500), 1), 1000)) d;
  return pg_catalog.jsonb_build_object('items', v_items, 'horizon', now() - interval '90 days');
end $$;
grant execute on function workflow.sync_deletions(uuid, uuid, timestamptz, integer) to service_role;
do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where pg_get_userbyid(p.proowner) = 'postgres' and n.nspname = 'workflow' and p.proname = 'sync_deletions'
  loop execute format('alter function %s owner to nl_definer', r.sig); end loop;
end $$;
revoke create on schema private, workflow from nl_definer;
