-- Phase 3 / 3 of 3: the document library (types, tags, rename, archive, links to clients and contracts) and the opening-balance
-- capture (a draft that Phase 4 will post; nothing is posted here).
-- Design: docs/database/SCHEMA.md §5 (documents, link tables, opening_balance_sets); DECISIONS D-74 to D-80.

grant create on schema private, public to nl_definer;

-- ── documents: spec Part 16 types, tags, description ────────────────────────────────────────────────
alter table public.documents drop constraint documents_document_type_check;
update public.documents set document_type = 'bank_statement' where document_type = 'statement';
alter table public.documents add constraint documents_document_type_check check (document_type in
  ('contract', 'invoice', 'receipt', 'payroll', 'corporate', 'insurance', 'tax', 'bank_statement', 'mileage', 'other'));
alter table public.documents
  add column tags text[] not null default '{}'::text[],
  add column description text check (description is null or char_length(description) <= 1000);
alter table public.documents add constraint documents_tags_check check (
  cardinality(tags) <= 20
  -- joined with '|', a character no tag may contain, so one element cannot masquerade as two
  and array_to_string(tags, '|') ~ '^([a-z0-9][a-z0-9 _-]{0,39}(\|[a-z0-9][a-z0-9 _-]{0,39})*)?$');
create index documents_tags_idx on public.documents using gin (tags);
create index documents_type_idx on public.documents (corporation_id, document_type, created_at desc);

-- Edits go through this function, not the Data API: a column grant on `status` would let a user mark a pending upload
-- `available` and skip the server-side verification of its bytes.
create function public.update_document(p_corporation_id uuid, p_document_id uuid, p_patch jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_key text;
  v_old public.documents;
  v_new public.documents;
  v_tags text[];
begin
  perform private.require_corporation_cap(p_corporation_id, 'document.write');
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' or p_patch = '{}'::jsonb then
    raise exception 'Nothing to change.' using errcode = '22023';
  end if;
  for v_key in select jsonb_object_keys(p_patch) loop
    if v_key not in ('file_name', 'document_type', 'tags', 'description', 'is_sensitive', 'archived') then
      raise exception 'Unknown field: %.', left(v_key, 40) using errcode = '22023';
    end if;
  end loop;
  select * into v_old from public.documents d
   where d.id = p_document_id and d.corporation_id = p_corporation_id and d.status in ('available', 'archived') for update;
  if not found then
    raise exception 'Not found.' using errcode = 'P0002';
  end if;
  if p_patch ? 'tags' then
    if jsonb_typeof(p_patch -> 'tags') <> 'array' then
      raise exception 'Tags must be a list.' using errcode = '22023';
    end if;
    select coalesce(array_agg(distinct lower(btrim(t))), '{}') into v_tags from jsonb_array_elements_text(p_patch -> 'tags') t;
  end if;
  update public.documents d set
    file_name = case when p_patch ? 'file_name' then btrim(p_patch ->> 'file_name') else d.file_name end,
    document_type = case when p_patch ? 'document_type' then p_patch ->> 'document_type' else d.document_type end,
    tags = case when p_patch ? 'tags' then v_tags else d.tags end,
    description = case when p_patch ? 'description' then nullif(btrim(p_patch ->> 'description'), '') else d.description end,
    is_sensitive = case when p_patch ? 'is_sensitive' then (p_patch ->> 'is_sensitive')::boolean else d.is_sensitive end,
    status = case when not (p_patch ? 'archived') then d.status
                  when (p_patch ->> 'archived')::boolean then 'archived' else 'available' end
  where d.id = p_document_id
  returning * into v_new;
  perform audit.write(v_uid, 'user', v_new.workspace_id, p_corporation_id, 'document.updated', 'document', p_document_id::text,
    jsonb_strip_nulls(private.audit_slim(to_jsonb(v_old) - 'storage_path' - 'sha256' - 'client_request_id')),
    jsonb_strip_nulls(private.audit_slim(to_jsonb(v_new) - 'storage_path' - 'sha256' - 'client_request_id')),
    jsonb_build_object('keys', (select jsonb_agg(k) from jsonb_object_keys(p_patch) k)));
end $$;

-- ── links between documents and clients / contracts ──────────────────────────────────────────────────
create table public.client_documents (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null,
  corporation_id uuid not null,
  client_id      uuid not null,
  document_id    uuid not null,
  created_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, client_id) references public.clients (corporation_id, id),
  foreign key (corporation_id, document_id) references public.documents (corporation_id, id),
  unique (corporation_id, client_id, document_id)
);
create index client_documents_document_idx on public.client_documents (corporation_id, document_id);

create table public.contract_documents (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null,
  corporation_id uuid not null,
  contract_id    uuid not null,
  document_id    uuid not null,
  created_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, contract_id) references public.contracts (corporation_id, id),
  foreign key (corporation_id, document_id) references public.documents (corporation_id, id),
  unique (corporation_id, contract_id, document_id)
);
create index contract_documents_document_idx on public.contract_documents (corporation_id, document_id);

-- ── opening balances: a DRAFT captured at onboarding, posted by Phase 4 ──────────────────────────────
-- One draft per corporation. "I'll ask my accountant" is `deferred_to_accountant`: the Accountant completes it later.
-- Amounts are never negative; the line type carries the direction (a bank balance is an asset, a card balance an amount owing).
create table public.opening_balance_sets (
  id                     uuid primary key default gen_random_uuid(),
  workspace_id           uuid not null,
  corporation_id         uuid not null,
  as_of_date             date not null check (as_of_date between date '1991-01-01' and date '2100-12-31'),
  status                 text not null default 'draft' check (status in ('draft', 'posted', 'void')),
  deferred_to_accountant boolean not null default false,
  -- set by the Phase 4 posting workflow; a user session can never write it (private.guard_financial_transition)
  posted_entry_id        uuid,
  created_by             uuid references auth.users (id) on delete set null,
  updated_by             uuid references auth.users (id) on delete set null,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  unique (corporation_id, id)
);
create unique index opening_balance_one_draft on public.opening_balance_sets (corporation_id) where status = 'draft';

create table public.opening_balance_lines (
  id                 uuid primary key default gen_random_uuid(),
  workspace_id       uuid not null,
  corporation_id     uuid not null,
  opening_balance_set_id uuid not null,
  line_type          text not null check (line_type in ('bank_balance', 'card_balance_owing', 'receivables', 'gst_hst_payable',
                       'gst_hst_receivable', 'shareholder_loan_owed_to_shareholder', 'shareholder_loan_owed_by_shareholder',
                       'other_asset', 'other_liability')),
  amount             numeric(19,2) not null check (amount >= 0),
  bank_account_id    uuid,
  shareholder_id     uuid,
  memo               text check (memo is null or char_length(memo) <= 200),
  created_at         timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, opening_balance_set_id) references public.opening_balance_sets (corporation_id, id),
  foreign key (corporation_id, bank_account_id) references public.bank_accounts (corporation_id, id),
  foreign key (corporation_id, shareholder_id) references public.shareholders (corporation_id, id),
  unique (corporation_id, id),
  check ((line_type in ('bank_balance', 'card_balance_owing')) = (bank_account_id is not null)),
  check ((line_type in ('shareholder_loan_owed_to_shareholder', 'shareholder_loan_owed_by_shareholder')) = (shareholder_id is not null))
);
create index opening_balance_lines_set_idx on public.opening_balance_lines (corporation_id, opening_balance_set_id);

-- A line can only change while its set is a draft; a posted set is immutable (Phase 4 posts it as nl_workflow).
-- (SECURITY INVOKER: the write identity must be the real caller; the definer RPC that writes lines reads the sets through its own policy.)
create function private.opening_lines_require_draft() returns trigger
language plpgsql set search_path = '' as $$
declare v_set uuid := coalesce(new.opening_balance_set_id, old.opening_balance_set_id);
        v_corp uuid := coalesce(new.corporation_id, old.corporation_id);
begin
  if current_user = 'nl_workflow' then
    return coalesce(new, old);
  end if;
  if not exists (select 1 from public.opening_balance_sets s where s.corporation_id = v_corp and s.id = v_set and s.status = 'draft') then
    raise exception 'Opening balances that have been posted cannot be changed.' using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;

-- Replaces the draft's date, flag and lines in ONE transaction. `p_lines` is a JSON array of
-- {line_type, amount, bank_account_id?, shareholder_id?, memo?}; amounts are exact decimals (a JSON number or a decimal string,
-- which is what the API sends so that no float is ever involved) with at most two places.
create function public.save_opening_balances(p_corporation_id uuid, p_as_of_date date, p_deferred boolean, p_lines jsonb)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_corp public.corporations;
  v_set public.opening_balance_sets;
  v_line jsonb;
  v_amount numeric;
  v_count integer := 0;
begin
  perform private.require_corporation_cap(p_corporation_id, 'opening_balance.write');
  if p_as_of_date is null then
    raise exception 'Choose the date these balances are as of.' using errcode = '22023';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) > 100 then
    raise exception 'The balances must be a list of at most 100 lines.' using errcode = '22023';
  end if;
  select * into v_corp from public.corporations where id = p_corporation_id for update;   -- serialises writers
  if exists (select 1 from public.opening_balance_sets s where s.corporation_id = p_corporation_id and s.status = 'posted') then
    raise exception 'Opening balances have already been posted and cannot be changed here.' using errcode = '42501';
  end if;
  select * into v_set from public.opening_balance_sets s where s.corporation_id = p_corporation_id and s.status = 'draft';
  if found then
    update public.opening_balance_sets set as_of_date = p_as_of_date, deferred_to_accountant = p_deferred, updated_by = v_uid
     where id = v_set.id returning * into v_set;
    delete from public.opening_balance_lines where corporation_id = p_corporation_id and opening_balance_set_id = v_set.id;
  else
    insert into public.opening_balance_sets (workspace_id, corporation_id, as_of_date, deferred_to_accountant, created_by, updated_by)
    values (v_corp.workspace_id, p_corporation_id, p_as_of_date, p_deferred, v_uid, v_uid) returning * into v_set;
  end if;
  for v_line in select * from jsonb_array_elements(p_lines) loop
    if jsonb_typeof(v_line) <> 'object' or jsonb_typeof(v_line -> 'amount') not in ('number', 'string')
       or exists (select 1 from jsonb_object_keys(v_line) k
                  where k not in ('line_type', 'amount', 'bank_account_id', 'shareholder_id', 'memo')) then
      raise exception 'Each balance needs a type and an amount.' using errcode = '22023';
    end if;
    v_amount := (v_line ->> 'amount')::numeric;
    if v_amount < 0 or v_amount <> round(v_amount, 2) then
      raise exception 'Amounts must be zero or more, with at most two decimal places.' using errcode = '22023';
    end if;
    insert into public.opening_balance_lines (workspace_id, corporation_id, opening_balance_set_id, line_type, amount,
                                              bank_account_id, shareholder_id, memo)
    values (v_corp.workspace_id, p_corporation_id, v_set.id, v_line ->> 'line_type', v_amount,
            nullif(v_line ->> 'bank_account_id', '')::uuid, nullif(v_line ->> 'shareholder_id', '')::uuid,
            nullif(btrim(v_line ->> 'memo'), ''));
    v_count := v_count + 1;
  end loop;
  perform audit.write(v_uid, 'user', v_corp.workspace_id, p_corporation_id, 'opening_balances.saved', 'opening_balance_set',
    v_set.id::text, null, jsonb_build_object('as_of_date', p_as_of_date, 'deferred_to_accountant', p_deferred, 'lines', v_count));
  return v_set.id;
end $$;

-- ── triggers ─────────────────────────────────────────────────────────────────────────────────────────
set role nl_definer;
grant execute on function private.set_workspace_from_corporation(), private.audit_row() to postgres;
reset role;
grant execute on function private.opening_lines_require_draft() to postgres;

do $$
declare t record;
begin
  for t in select * from (values
      ('client_documents', 'client_document'), ('contract_documents', 'contract_document')) v(tbl, entity)
  loop
    execute format('create trigger %1$s_a_set_workspace before insert on public.%1$s for each row execute function private.set_workspace_from_corporation()', t.tbl);
    execute format('create trigger %1$s_b_guard_tenant before update on public.%1$s for each row execute function private.reject_tenant_column_change()', t.tbl);
    execute format('create trigger %1$s_c_stamp before insert or update on public.%1$s for each row execute function private.stamp_actor()', t.tbl);
    execute format('create trigger %1$s_z_audit after insert or update or delete on public.%1$s for each row execute function private.audit_row(%2$L)', t.tbl, t.entity);
  end loop;
  for t in select unnest(array['opening_balance_sets', 'opening_balance_lines']) tbl
  loop
    execute format('create trigger %1$s_a_set_workspace before insert on public.%1$s for each row execute function private.set_workspace_from_corporation()', t.tbl);
    execute format('create trigger %1$s_b_guard_tenant before update on public.%1$s for each row execute function private.reject_tenant_column_change()', t.tbl);
  end loop;
end $$;
create trigger opening_balance_sets_c_stamp before insert or update on public.opening_balance_sets
  for each row execute function private.stamp_actor();
-- sets: drafts only for anyone but the Phase 4 posting workflow, and nothing posts into a locked period or closed year
create trigger opening_balance_sets_d_guard before insert or update on public.opening_balance_sets
  for each row execute function private.guard_financial_transition('posted_entry_id');
create trigger opening_balance_sets_e_period_guard before insert or update or delete on public.opening_balance_sets
  for each row execute function private.guard_period_locked('as_of_date');
create trigger opening_balance_lines_d_draft before insert or update or delete on public.opening_balance_lines
  for each row execute function private.opening_lines_require_draft();

-- ── privileges and row level security ────────────────────────────────────────────────────────────────
grant select on public.client_documents, public.contract_documents, public.opening_balance_sets,
  public.opening_balance_lines to authenticated;
grant insert (corporation_id, client_id, document_id), delete on public.client_documents to authenticated;
grant insert (corporation_id, contract_id, document_id), delete on public.contract_documents to authenticated;
grant select, insert, update on public.opening_balance_sets to nl_definer;
grant select, insert, delete on public.opening_balance_lines to nl_definer;
grant select on public.documents to nl_definer;

do $$
declare t text;
begin
  foreach t in array array['client_documents', 'contract_documents', 'opening_balance_sets', 'opening_balance_lines'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
  end loop;
end $$;
create policy opening_balance_sets_definer on public.opening_balance_sets for all to nl_definer using (true) with check (true);
create policy opening_balance_lines_definer on public.opening_balance_lines for all to nl_definer using (true) with check (true);
-- reading the set needs the capability to read reports; a document link row is visible only with the document itself
create policy opening_balance_sets_select on public.opening_balance_sets for select to authenticated
  using (corporation_id = any (((select private.corporations_with('report.read')))::uuid[]));
create policy opening_balance_lines_select on public.opening_balance_lines for select to authenticated
  using (corporation_id = any (((select private.corporations_with('report.read')))::uuid[]));

create policy client_documents_select on public.client_documents for select to authenticated
  using (corporation_id = any (((select private.corporations_with('client.read')))::uuid[]) 
         and exists (select 1 from public.documents d where d.corporation_id = client_documents.corporation_id and d.id = client_documents.document_id));
create policy client_documents_insert on public.client_documents for insert to authenticated
  with check (corporation_id = any (((select private.corporations_with('document.write')))::uuid[])
         and exists (select 1 from public.documents d where d.corporation_id = client_documents.corporation_id and d.id = client_documents.document_id));
create policy client_documents_delete on public.client_documents for delete to authenticated
  using (corporation_id = any (((select private.corporations_with('document.write')))::uuid[]));
create policy contract_documents_select on public.contract_documents for select to authenticated
  using (corporation_id = any (((select private.corporations_with('contract.read')))::uuid[])
         and exists (select 1 from public.documents d where d.corporation_id = contract_documents.corporation_id and d.id = contract_documents.document_id));
create policy contract_documents_insert on public.contract_documents for insert to authenticated
  with check (corporation_id = any (((select private.corporations_with('document.write')))::uuid[])
         and exists (select 1 from public.documents d where d.corporation_id = contract_documents.corporation_id and d.id = contract_documents.document_id));
create policy contract_documents_delete on public.contract_documents for delete to authenticated
  using (corporation_id = any (((select private.corporations_with('document.write')))::uuid[]));

grant execute on function public.update_document(uuid, uuid, jsonb), public.save_opening_balances(uuid, date, boolean, jsonb)
  to authenticated;

insert into ref.table_classes (table_name, class, posting_date_column) values
  ('public.client_documents', 'tenant_business', null),
  ('public.contract_documents', 'tenant_business', null),
  ('public.opening_balance_sets', 'draftable', 'as_of_date'),
  ('public.opening_balance_lines', 'tenant_business', null);

do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and p.prosecdef
      and pg_get_userbyid(p.proowner) = 'postgres' and p.proname not in ('verified_email_of', 'mfa_factor_state')
  loop
    execute format('alter function %s owner to nl_definer', r.sig);
  end loop;
end $$;
revoke create on schema private, public from nl_definer;
