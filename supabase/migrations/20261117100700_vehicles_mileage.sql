-- Phase 4 / 8: vehicles, the mileage log and per-kilometre reimbursement (R10), recurring-invoice support.
-- Design: spec Part 12, ACCOUNTING-MODEL R10; DECISIONS D-99. Written only by workflow.* functions; the allowance AMOUNT is computed in
-- packages/domain (tiered by calendar-year kilometres) and bounded by the verifier against the rate row it names.
grant create on schema private, workflow, ledger to nl_workflow;

create table public.vehicles (
  id                   uuid primary key default gen_random_uuid(),
  workspace_id         uuid not null,
  corporation_id       uuid not null,
  name                 text not null check (char_length(btrim(name)) between 1 and 100),
  make                 text check (make is null or char_length(make) <= 60),
  model                text check (model is null or char_length(model) <= 60),
  model_year           smallint check (model_year is null or model_year between 1950 and 2100),
  ownership            text not null check (ownership in ('personal', 'corporation', 'leased', 'other')),
  owner_shareholder_id uuid,
  purchase_date        date,
  lease_date           date,
  notes                text check (notes is null or char_length(notes) <= 2000),
  status               text not null default 'active' check (status in ('active', 'archived')),
  created_by           uuid references auth.users (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, owner_shareholder_id) references public.shareholders (corporation_id, id),
  unique (corporation_id, id),
  check (ownership <> 'personal' or owner_shareholder_id is not null)
);
create unique index vehicles_name_idx on public.vehicles (corporation_id, lower(name));

create table public.mileage_reimbursements (
  id                   uuid primary key default gen_random_uuid(),
  workspace_id         uuid not null,
  corporation_id       uuid not null,
  vehicle_id           uuid not null,
  shareholder_id       uuid not null,
  period_start         date not null,
  period_end           date not null check (period_end between date '2000-01-01' and date '2100-12-31'),
  km                   numeric(12,1) not null check (km > 0),
  km_before_in_year    numeric(12,1) not null check (km_before_in_year >= 0),
  rate_rule_id         uuid not null,
  first_km_limit       integer not null,
  rate_first           numeric(7,4) not null,
  rate_after           numeric(7,4) not null,
  amount               numeric(19,2) not null check (amount > 0),
  entry_id             uuid,
  client_request_id    uuid not null,
  created_by           uuid references auth.users (id) on delete set null,
  created_at           timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, vehicle_id) references public.vehicles (corporation_id, id),
  foreign key (corporation_id, shareholder_id) references public.shareholders (corporation_id, id),
  unique (corporation_id, id), unique (corporation_id, client_request_id),
  check (period_end >= period_start)
);

create table public.mileage_logs (
  id               uuid primary key default gen_random_uuid(),
  workspace_id     uuid not null,
  corporation_id   uuid not null,
  vehicle_id       uuid not null,
  log_date         date not null check (log_date between date '2000-01-01' and date '2100-12-31'),
  start_location   text check (start_location is null or char_length(start_location) <= 200),
  destination      text check (destination is null or char_length(destination) <= 200),
  purpose          text check (purpose is null or char_length(purpose) <= 300),
  client_id        uuid,
  contract_id      uuid,
  odometer_start   numeric(10,1) not null check (odometer_start >= 0),
  odometer_end     numeric(10,1) not null,
  distance_km      numeric(10,1) generated always as (odometer_end - odometer_start) stored,
  business_km      numeric(10,1) not null check (business_km >= 0),
  source           text not null default 'manual' check (source in ('manual', 'gps')),
  notes            text check (notes is null or char_length(notes) <= 1000),
  reimbursement_id uuid,
  client_request_id uuid,
  created_by       uuid references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, vehicle_id) references public.vehicles (corporation_id, id),
  foreign key (corporation_id, client_id) references public.clients (corporation_id, id),
  foreign key (corporation_id, contract_id) references public.contracts (corporation_id, id),
  foreign key (corporation_id, reimbursement_id) references public.mileage_reimbursements (corporation_id, id),
  unique (corporation_id, id),
  check (odometer_end > odometer_start),
  check (business_km <= odometer_end - odometer_start),
  -- a GPS trip needs a business purpose before it counts
  check (source <> 'gps' or business_km = 0 or purpose is not null)
);
create unique index mileage_logs_request_idx on public.mileage_logs (corporation_id, client_request_id) where client_request_id is not null;
create index mileage_logs_vehicle_idx on public.mileage_logs (corporation_id, vehicle_id, log_date);

alter table public.expenses add column vehicle_id uuid;
alter table public.expenses add constraint expenses_vehicle_fk foreign key (corporation_id, vehicle_id) references public.vehicles (corporation_id, id);

create function private.freeze_reimbursed_log() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.reimbursement_id is not null then raise exception 'A reimbursed trip cannot be deleted.' using errcode = '42501'; end if;
    return old;
  end if;
  if old.reimbursement_id is not null and (to_jsonb(new) - 'updated_at') is distinct from (to_jsonb(old) - 'updated_at') then
    raise exception 'A reimbursed trip cannot be changed.' using errcode = '42501';
  end if;
  return new;
end $$;
grant execute on function private.freeze_reimbursed_log() to postgres;
do $$
declare t text;
begin
  for t in select unnest(array['vehicles', 'mileage_logs', 'mileage_reimbursements'])
  loop
    execute format('create trigger %1$s_a_set_workspace before insert on public.%1$s for each row execute function private.set_workspace_from_corporation()', t);
    execute format('create trigger %1$s_x_workflow_only before insert or update or delete on public.%1$s for each row execute function private.guard_workflow_only()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to nl_workflow', t);
    execute format('create policy %1$s_read on public.%1$I for select to authenticated using (corporation_id = any (((select private.corporations_with(''mileage.read'')))::uuid[]))', t);
    execute format('create policy %1$s_workflow on public.%1$I for all to nl_workflow using (true) with check (true)', t);
  end loop;
end $$;
create trigger mileage_logs_y_freeze before update or delete on public.mileage_logs for each row execute function private.freeze_reimbursed_log();
create trigger mileage_reimbursements_y_freeze before update or delete on public.mileage_reimbursements for each row execute function private.freeze_posted_row();
create trigger mileage_reimbursements_g_period before insert or update on public.mileage_reimbursements
  for each row execute function private.guard_period_locked('period_end', 'period_end', 'amount');
insert into ref.table_classes (table_name, class, posting_date_column) values
  ('public.vehicles', 'workflow_only', null), ('public.mileage_logs', 'workflow_only', null), ('public.mileage_reimbursements', 'workflow_only', 'period_end');

create view public.vehicle_rates with (security_invoker = true) as
  select id, region, first_km_limit, rate_first::text as rate_first, rate_after::text as rate_after, effective_from, effective_to, source_url, verification_status, notes
  from ref.vehicle_rate_rules;
grant select on public.vehicle_rates to authenticated;
create view public.mileage_annual with (security_invoker = true) as
  select l.corporation_id, l.vehicle_id, extract(year from l.log_date)::int as year, sum(l.distance_km)::text as total_km, sum(l.business_km)::text as business_km,
         (sum(l.distance_km) - sum(l.business_km))::text as personal_km,
         round(100 * sum(l.business_km) / nullif(sum(l.distance_km), 0), 2)::text as business_use_percent
  from public.mileage_logs l group by 1, 2, 3;
grant select on public.mileage_annual to authenticated;

-- ── workflows ───────────────────────────────────────────────────────────────────────────────────────────────────────
create function workflow.save_vehicle(p_actor_user_id uuid, p_corporation_id uuid, p_vehicle_id uuid, p_payload jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_ws uuid; v_id uuid := p_vehicle_id; v_key text;
  v_allowed text[] := array['name','make','model','model_year','ownership','owner_shareholder_id','purchase_date','lease_date','notes','status'];
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'mileage.write') g;
  for v_key in select k from pg_catalog.jsonb_object_keys(p_payload) k loop
    if not (v_key = any (v_allowed)) then raise exception 'Unknown field "%".', v_key using errcode = '22023'; end if;
  end loop;
  if v_id is null then
    insert into public.vehicles (workspace_id, corporation_id, name, make, model, model_year, ownership, owner_shareholder_id, purchase_date, lease_date, notes, status)
    values (v_ws, p_corporation_id, p_payload ->> 'name', p_payload ->> 'make', p_payload ->> 'model', (p_payload ->> 'model_year')::smallint, p_payload ->> 'ownership',
      nullif(p_payload ->> 'owner_shareholder_id', '')::uuid, nullif(p_payload ->> 'purchase_date', '')::date, nullif(p_payload ->> 'lease_date', '')::date,
      p_payload ->> 'notes', coalesce(p_payload ->> 'status', 'active')) returning id into v_id;
  else
    update public.vehicles set name = p_payload ->> 'name', make = p_payload ->> 'make', model = p_payload ->> 'model', model_year = (p_payload ->> 'model_year')::smallint,
      ownership = p_payload ->> 'ownership', owner_shareholder_id = nullif(p_payload ->> 'owner_shareholder_id', '')::uuid,
      purchase_date = nullif(p_payload ->> 'purchase_date', '')::date, lease_date = nullif(p_payload ->> 'lease_date', '')::date, notes = p_payload ->> 'notes',
      status = coalesce(p_payload ->> 'status', 'active'), updated_at = now() where corporation_id = p_corporation_id and id = v_id;
    if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  end if;
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'vehicle.saved', 'vehicle', v_id::text, null, pg_catalog.jsonb_build_object('name', p_payload ->> 'name'));
  return v_id;
exception when unique_violation then
  raise exception 'You already have a vehicle with that name.' using errcode = '23505';
end $$;

create function workflow.save_mileage_log(p_actor_user_id uuid, p_corporation_id uuid, p_log_id uuid, p_payload jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_ws uuid; v_id uuid := p_log_id; v_key text; v_vehicle uuid; v_date date; v_start numeric; v_end numeric; v_old public.mileage_logs;
  v_allowed text[] := array['vehicle_id','log_date','start_location','destination','purpose','client_id','contract_id','odometer_start','odometer_end','business_km','source','notes','client_request_id'];
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'mileage.write') g;
  for v_key in select k from pg_catalog.jsonb_object_keys(p_payload) k loop
    if not (v_key = any (v_allowed)) then raise exception 'Unknown field "%".', v_key using errcode = '22023'; end if;
  end loop;
  v_vehicle := (p_payload ->> 'vehicle_id')::uuid; v_date := (p_payload ->> 'log_date')::date;
  v_start := (p_payload ->> 'odometer_start')::numeric; v_end := (p_payload ->> 'odometer_end')::numeric;
  perform 1 from public.vehicles v where v.corporation_id = p_corporation_id and v.id = v_vehicle and v.status = 'active' for update;   -- serialises logs of one vehicle
  if not found then raise exception 'Choose an active vehicle.' using errcode = '22023'; end if;
  if v_end is null or v_start is null or v_end <= v_start then raise exception 'The ending odometer must be greater than the starting odometer.' using errcode = '22023'; end if;
  -- odometer validation: trips of one vehicle must not overlap and must run forward with the date
  if exists (select 1 from public.mileage_logs l where l.corporation_id = p_corporation_id and l.vehicle_id = v_vehicle and l.id is distinct from v_id
      and ((l.odometer_start < v_end and l.odometer_end > v_start)
        or (l.log_date < v_date and l.odometer_end > v_start) or (l.log_date > v_date and l.odometer_start < v_end))) then
    raise exception 'The odometer readings overlap or run backwards compared with another trip of this vehicle.' using errcode = '22023';
  end if;
  if v_id is null then
    if p_payload ->> 'client_request_id' is not null then
      select l.id into v_id from public.mileage_logs l where l.corporation_id = p_corporation_id and l.client_request_id = (p_payload ->> 'client_request_id')::uuid;
      if found then return v_id; end if;
    end if;
    insert into public.mileage_logs (workspace_id, corporation_id, vehicle_id, log_date, start_location, destination, purpose, client_id, contract_id, odometer_start, odometer_end,
      business_km, source, notes, client_request_id)
    values (v_ws, p_corporation_id, v_vehicle, v_date, p_payload ->> 'start_location', p_payload ->> 'destination', p_payload ->> 'purpose', nullif(p_payload ->> 'client_id', '')::uuid,
      nullif(p_payload ->> 'contract_id', '')::uuid, v_start, v_end, (p_payload ->> 'business_km')::numeric, coalesce(p_payload ->> 'source', 'manual'), p_payload ->> 'notes',
      nullif(p_payload ->> 'client_request_id', '')::uuid) returning id into v_id;
  else
    select * into v_old from public.mileage_logs l where l.corporation_id = p_corporation_id and l.id = v_id for update;
    if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
    update public.mileage_logs set vehicle_id = v_vehicle, log_date = v_date, start_location = p_payload ->> 'start_location', destination = p_payload ->> 'destination',
      purpose = p_payload ->> 'purpose', client_id = nullif(p_payload ->> 'client_id', '')::uuid, contract_id = nullif(p_payload ->> 'contract_id', '')::uuid,
      odometer_start = v_start, odometer_end = v_end, business_km = (p_payload ->> 'business_km')::numeric, source = coalesce(p_payload ->> 'source', 'manual'),
      notes = p_payload ->> 'notes', updated_at = now() where corporation_id = p_corporation_id and id = v_id;
  end if;
  return v_id;
end $$;

create function workflow.delete_mileage_log(p_actor_user_id uuid, p_corporation_id uuid, p_log_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from private.workflow_gate(p_actor_user_id, p_corporation_id, 'mileage.write');
  delete from public.mileage_logs where corporation_id = p_corporation_id and id = p_log_id;
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
end $$;

create function ledger.verify_mileage_reimbursement(p_corporation uuid, p_source_id uuid, p_event text, p_entry_date date, p_kind text, p_lines jsonb)
returns void language plpgsql set search_path = '' as $$
declare r public.mileage_reimbursements; rr ref.vehicle_rate_rules; v_km numeric; v_dr numeric; v_cr numeric; v_other integer; v_loan uuid; v_lo numeric; v_hi numeric;
begin
  select * into r from public.mileage_reimbursements x where x.corporation_id = p_corporation and x.id = p_source_id;
  if not found then raise exception 'source not found in this corporation' using errcode = '22023'; end if;
  if p_event <> 'pay' or p_kind <> 'standard' or p_entry_date is distinct from r.period_end then raise exception 'the entry date must equal the end of the period' using errcode = '22023'; end if;
  select * into rr from ref.vehicle_rate_rules z where z.id = r.rate_rule_id;
  if not found or rr.rate_first <> r.rate_first or rr.rate_after <> r.rate_after or rr.first_km_limit <> r.first_km_limit
     or r.period_end not between rr.effective_from and coalesce(rr.effective_to, date '9999-12-31') then
    raise exception 'the rate on the reimbursement does not match the rate rule for that date' using errcode = '22023';
  end if;
  select coalesce(sum(l.business_km), 0) into v_km from public.mileage_logs l where l.corporation_id = p_corporation and l.reimbursement_id = p_source_id;
  if v_km <> r.km then raise exception 'control total: the kilometres do not match the trips reimbursed' using errcode = 'NL013'; end if;
  -- bounds, not a second calculation: the amount cannot be below all kilometres at the lower rate or above all at the higher rate
  v_lo := pg_catalog.round(r.km * least(r.rate_first, r.rate_after), 2) - 0.01;
  v_hi := pg_catalog.round(r.km * greatest(r.rate_first, r.rate_after), 2) + 0.01;
  if r.amount < v_lo or r.amount > v_hi then raise exception 'control total: the allowance is outside what the rates allow' using errcode = 'NL013'; end if;
  select s.ledger_account_id into v_loan from public.shareholders s where s.corporation_id = p_corporation and s.id = r.shareholder_id;
  select coalesce(sum(x.debit) filter (where coalesce(a.system_key, '') = 'vehicle_allowance'), 0), coalesce(sum(x.credit) filter (where x.account_id = v_loan), 0),
         count(*) filter (where coalesce(a.system_key, '') <> 'vehicle_allowance' and x.account_id <> v_loan)
    into v_dr, v_cr, v_other
    from pg_catalog.jsonb_to_recordset(p_lines) x (account_id uuid, debit numeric, credit numeric)
    join ledger.accounts a on a.corporation_id = p_corporation and a.id = x.account_id;
  if v_dr <> r.amount or v_cr <> r.amount or v_other <> 0 then raise exception 'control total: the allowance entry does not match' using errcode = 'NL013'; end if;
end $$;
insert into ledger.posting_sources (source_type, description, verifier, allowed_kinds, may_post_restricted) values
  ('mileage_reimbursement', 'Per-kilometre allowance for a personal vehicle (R10)', 'ledger.verify_mileage_reimbursement(uuid,uuid,text,date,text,jsonb)'::regprocedure, array['standard'], true);

-- Reimburses every unreimbursed business trip of a personally owned vehicle up to p_period_end. Expected km and the tier arithmetic come
-- from the caller (packages/domain); the trips are locked and must still add up to p_km.
create function workflow.reimburse_mileage(p_actor_user_id uuid, p_corporation_id uuid, p_vehicle_id uuid, p_period_start date, p_period_end date, p_km numeric,
  p_km_before numeric, p_rate_rule_id uuid, p_amount numeric, p_client_request_id uuid, p_lines jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_ws uuid; v jsonb; veh public.vehicles; v_id uuid; v_km numeric; rr ref.vehicle_rate_rules; v_entry uuid; v_warn integer;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'mileage.write') g;
  select m.id into v_id from public.mileage_reimbursements m where m.corporation_id = p_corporation_id and m.client_request_id = p_client_request_id;
  if found then return v_id; end if;
  select * into veh from public.vehicles x where x.corporation_id = p_corporation_id and x.id = p_vehicle_id for update;
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  if veh.ownership <> 'personal' then raise exception 'A per-kilometre allowance is only for a personally owned vehicle.' using errcode = '22023'; end if;
  select * into rr from ref.vehicle_rate_rules z where z.id = p_rate_rule_id;
  if not found then raise exception 'No kilometre rate is on file for that date.' using errcode = '22023'; end if;
  perform 1 from public.mileage_logs l where l.corporation_id = p_corporation_id and l.vehicle_id = p_vehicle_id and l.reimbursement_id is null and l.business_km > 0
    and l.log_date between p_period_start and p_period_end for update;
  select coalesce(sum(l.business_km), 0) into v_km from public.mileage_logs l where l.corporation_id = p_corporation_id and l.vehicle_id = p_vehicle_id and l.reimbursement_id is null
    and l.business_km > 0 and l.log_date between p_period_start and p_period_end;
  if v_km = 0 then raise exception 'There are no unreimbursed business trips in that period.' using errcode = '22023'; end if;
  if v_km <> p_km then raise exception 'The trips changed while you were working. Reload and try again.' using errcode = '40001'; end if;
  perform private.ensure_record_account(p_corporation_id, 'shareholder', veh.owner_shareholder_id);
  insert into public.mileage_reimbursements (workspace_id, corporation_id, vehicle_id, shareholder_id, period_start, period_end, km, km_before_in_year, rate_rule_id, first_km_limit,
    rate_first, rate_after, amount, client_request_id)
  values (v_ws, p_corporation_id, p_vehicle_id, veh.owner_shareholder_id, p_period_start, p_period_end, v_km, p_km_before, p_rate_rule_id, rr.first_km_limit, rr.rate_first, rr.rate_after,
    p_amount, p_client_request_id) returning id into v_id;
  update public.mileage_logs set reimbursement_id = v_id where corporation_id = p_corporation_id and vehicle_id = p_vehicle_id and reimbursement_id is null and business_km > 0
    and log_date between p_period_start and p_period_end;
  v_entry := ledger.post_entry(p_corporation_id, p_period_end, 'standard', 'mileage_reimbursement', v_id, 'pay',
    p_corporation_id::text || ':mileage_reimbursement:' || v_id::text || ':pay', p_lines, 'Mileage allowance', 'R10', 1);
  update public.mileage_reimbursements set entry_id = v_entry where corporation_id = p_corporation_id and id = v_id;
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'mileage.reimbursed', 'mileage_reimbursement', v_id::text, null, pg_catalog.jsonb_build_object('km', v_km, 'amount', p_amount));
  return v_id;
end $$;

-- ── recurring invoice drafts: move a contract's next date forward (the draft itself is an ordinary save_invoice_draft with a period key) ──
create function workflow.advance_contract_recurrence(p_actor_user_id uuid, p_corporation_id uuid, p_contract_id uuid, p_expected_next date, p_new_next date)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from private.workflow_gate(p_actor_user_id, p_corporation_id, 'invoice.write');
  update public.contracts set recurring_next_date = p_new_next where corporation_id = p_corporation_id and id = p_contract_id and recurring_next_date = p_expected_next;
end $$;

grant execute on function workflow.save_vehicle(uuid, uuid, uuid, jsonb), workflow.save_mileage_log(uuid, uuid, uuid, jsonb), workflow.delete_mileage_log(uuid, uuid, uuid),
  workflow.reimburse_mileage(uuid, uuid, uuid, date, date, numeric, numeric, uuid, numeric, uuid, jsonb), workflow.advance_contract_recurrence(uuid, uuid, uuid, date, date) to service_role;
do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where pg_get_userbyid(p.proowner) = 'postgres' and ((n.nspname = 'workflow' and p.proname in ('save_vehicle','save_mileage_log','delete_mileage_log','reimburse_mileage','advance_contract_recurrence'))
      or (n.nspname = 'ledger' and p.proname = 'verify_mileage_reimbursement'))
  loop execute format('alter function %s owner to nl_workflow', r.sig); end loop;
end $$;
revoke create on schema private, workflow, ledger from nl_workflow;
