-- Phase 7 / data import: bring clients in from a CSV file, as one reversible batch.
--
-- The file is parsed, mapped and checked in the browser first (a preview that names every problem row). The server then receives only
-- the rows the user accepted and applies them in ONE transaction: every row passes the table's own checks or nothing is written. Rows whose
-- name already exists (or repeats earlier in the same file) are skipped and counted, never merged into an existing client.
-- A batch can be undone: its clients are deleted, except any that already have invoices, contracts or contacts attached, which stay and are
-- counted so the screen can say so. Nothing is posted to the ledger by an import.
grant create on schema workflow, private to nl_workflow;

create table public.import_batches (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null,
  corporation_id uuid not null,
  entity         text not null check (entity in ('clients')),
  file_name      text not null check (char_length(file_name) between 1 and 200),
  status         text not null default 'imported' check (status in ('imported', 'reverted')),
  rows_received  integer not null check (rows_received between 1 and 500),
  rows_imported  integer not null check (rows_imported >= 0),
  rows_skipped   integer not null check (rows_skipped >= 0),
  rows_removed   integer check (rows_removed >= 0),
  rows_kept      integer check (rows_kept >= 0),
  created_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  reverted_by    uuid references auth.users (id) on delete set null,
  reverted_at    timestamptz,
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  unique (corporation_id, id)
);
create index import_batches_list_idx on public.import_batches (corporation_id, created_at desc);

create trigger import_batches_a_set_workspace before insert on public.import_batches for each row execute function private.set_workspace_from_corporation();
create trigger import_batches_x_workflow_only before insert or update or delete on public.import_batches for each row execute function private.guard_workflow_only();
alter table public.import_batches enable row level security;
alter table public.import_batches force row level security;
grant select on public.import_batches to authenticated;
grant select, insert, update, delete on public.import_batches to nl_workflow;
create policy import_batches_read on public.import_batches for select to authenticated
  using (corporation_id = any (((select private.corporations_with('client.read')))::uuid[]));
create policy import_batches_workflow on public.import_batches for all to nl_workflow using (true) with check (true);
insert into ref.table_classes (table_name, class, posting_date_column) values ('public.import_batches', 'workflow_only', null);

-- Which clients came from which batch. Users cannot set this column (no column grant); only the import workflow does.
alter table public.clients add column import_batch_id uuid;
alter table public.clients add foreign key (corporation_id, import_batch_id) references public.import_batches (corporation_id, id);
create index clients_import_batch_idx on public.clients (import_batch_id) where import_batch_id is not null;
grant insert, delete on public.clients to nl_workflow;
create policy clients_import_insert on public.clients for insert to nl_workflow with check (true);
create policy clients_import_delete on public.clients for delete to nl_workflow using (import_batch_id is not null);

create function workflow.import_clients(p_actor_user_id uuid, p_corporation_id uuid, p_file_name text, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_ws uuid; v_batch uuid; v_n integer; v_imported integer := 0; v_skipped integer := 0; v_row jsonb; v_i integer := 0; v_key text; v_name text;
  v_allowed text[] := array['name','company_name','email','phone','website','billing_address_line1','billing_address_line2','billing_city',
    'billing_region','billing_postal_code','billing_country','tax_identifier','payment_terms_days','province_for_tax','notes'];
  v_seen text[] := '{}';
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'client.write') g;
  if p_rows is null or pg_catalog.jsonb_typeof(p_rows) <> 'array' then raise exception 'Send the rows as a list.' using errcode = '22023'; end if;
  v_n := pg_catalog.jsonb_array_length(p_rows);
  if v_n < 1 or v_n > 500 then raise exception 'Import between 1 and 500 rows at a time.' using errcode = '22023'; end if;
  if p_file_name is null or char_length(btrim(p_file_name)) not between 1 and 200 then raise exception 'Give the file a name.' using errcode = '22023'; end if;
  insert into public.import_batches (workspace_id, corporation_id, entity, file_name, rows_received, rows_imported, rows_skipped, created_by)
    values (v_ws, p_corporation_id, 'clients', btrim(p_file_name), v_n, 0, 0, p_actor_user_id) returning id into v_batch;
  for v_row in select e from pg_catalog.jsonb_array_elements(p_rows) e loop
    v_i := v_i + 1;
    if pg_catalog.jsonb_typeof(v_row) <> 'object' then raise exception 'Row % is not valid.', v_i using errcode = '22023'; end if;
    for v_key in select k from pg_catalog.jsonb_object_keys(v_row) k loop
      if not (v_key = any (v_allowed)) then raise exception 'Row %: unknown column "%".', v_i, v_key using errcode = '22023'; end if;
    end loop;
    v_name := pg_catalog.lower(btrim(coalesce(v_row ->> 'name', '')));
    if v_name = '' then raise exception 'Row % has no name.', v_i using errcode = '22023'; end if;
    if v_name = any (v_seen) or exists (select 1 from public.clients c where c.corporation_id = p_corporation_id and pg_catalog.lower(btrim(c.name)) = v_name) then
      v_skipped := v_skipped + 1; continue;
    end if;
    v_seen := v_seen || v_name;
    begin
      insert into public.clients (workspace_id, corporation_id, name, company_name, email, phone, website, billing_address_line1, billing_address_line2,
        billing_city, billing_region, billing_postal_code, billing_country, tax_identifier, payment_terms_days, province_for_tax, notes, import_batch_id, created_by)
      values (v_ws, p_corporation_id, btrim(v_row ->> 'name'), nullif(btrim(v_row ->> 'company_name'), ''), nullif(btrim(v_row ->> 'email'), ''),
        nullif(btrim(v_row ->> 'phone'), ''), nullif(btrim(v_row ->> 'website'), ''), nullif(btrim(v_row ->> 'billing_address_line1'), ''),
        nullif(btrim(v_row ->> 'billing_address_line2'), ''), nullif(btrim(v_row ->> 'billing_city'), ''), nullif(btrim(v_row ->> 'billing_region'), ''),
        nullif(btrim(v_row ->> 'billing_postal_code'), ''), coalesce(nullif(btrim(v_row ->> 'billing_country'), ''), 'CA'), nullif(btrim(v_row ->> 'tax_identifier'), ''),
        coalesce(nullif(btrim(v_row ->> 'payment_terms_days'), '')::smallint, 30), nullif(btrim(v_row ->> 'province_for_tax'), ''), nullif(btrim(v_row ->> 'notes'), ''),
        v_batch, p_actor_user_id);
    exception when check_violation or invalid_text_representation or numeric_value_out_of_range or string_data_right_truncation then
      raise exception 'Row % could not be imported. Check its values and preview again.', v_i using errcode = '22023';
    end;
    v_imported := v_imported + 1;
  end loop;
  if v_imported = 0 then raise exception 'Every row already exists as a client, so nothing was imported.' using errcode = '22023'; end if;
  update public.import_batches set rows_imported = v_imported, rows_skipped = v_skipped where id = v_batch;
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'client_import.created', 'import_batch', v_batch::text, null,
    pg_catalog.jsonb_build_object('imported', v_imported, 'skipped', v_skipped));
  return pg_catalog.jsonb_build_object('batch_id', v_batch, 'imported', v_imported, 'skipped_duplicates', v_skipped);
end $$;

create function workflow.revert_import(p_actor_user_id uuid, p_corporation_id uuid, p_batch_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_ws uuid; v_status text; r record; v_removed integer := 0; v_kept integer := 0;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'client.write') g;
  select b.status into v_status from public.import_batches b where b.corporation_id = p_corporation_id and b.id = p_batch_id for update;
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  if v_status <> 'imported' then raise exception 'This import was already undone.' using errcode = '22023'; end if;
  for r in select c.id from public.clients c where c.corporation_id = p_corporation_id and c.import_batch_id = p_batch_id loop
    begin
      delete from public.clients where corporation_id = p_corporation_id and id = r.id;
      v_removed := v_removed + 1;
    exception when foreign_key_violation then
      v_kept := v_kept + 1;
    end;
  end loop;
  update public.import_batches set status = 'reverted', rows_removed = v_removed, rows_kept = v_kept, reverted_by = p_actor_user_id, reverted_at = now()
    where id = p_batch_id;
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'client_import.reverted', 'import_batch', p_batch_id::text, null,
    pg_catalog.jsonb_build_object('removed', v_removed, 'kept', v_kept));
  return pg_catalog.jsonb_build_object('batch_id', p_batch_id, 'removed', v_removed, 'kept', v_kept);
end $$;

grant execute on function workflow.import_clients(uuid, uuid, text, jsonb), workflow.revert_import(uuid, uuid, uuid) to service_role;
alter function workflow.import_clients(uuid, uuid, text, jsonb) owner to nl_workflow;
alter function workflow.revert_import(uuid, uuid, uuid) owner to nl_workflow;
revoke create on schema workflow, private from nl_workflow;
