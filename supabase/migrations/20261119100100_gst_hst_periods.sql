-- Phase 5 / 2: GST/HST reporting periods, the period attribution of ledger lines, the worksheet figures, filing (R13) and
-- payments (R13b). Design: ACCOUNTING-MODEL §4 rule 3, DECISIONS D-104 onward, FABLE-REVIEWS 20 (design consult).
--
--  * A period row is created on demand (when a registered corporation posts a tax-coded line, or by generate_gst_hst_periods).
--  * Every tax-coded line is stamped with the period it is REPORTED in by a trigger that ignores any value the caller sends:
--    the period containing the entry date, or the next open period when that one is already filed (a late correction).
--    Attribution everywhere = coalesce(stamped period, period containing the entry date).
--  * Filing is final (no amended returns). It posts R13 and locks every fiscal month that lies inside the period, in one
--    transaction, taking the fiscal-month locks first and the period row second (the same order posting uses).

grant create on schema private, public, workflow, ledger to nl_workflow;
grant create on schema private to nl_definer;

-- The gate for READ-only workflows (the ledger is not exposed to every role that may see a figure built from it). The write gate
-- refuses read capabilities on purpose; this one checks the capability the caller was given through membership and nothing else.
create function private.read_gate(p_actor uuid, p_corporation uuid, p_capability text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_ws uuid;
begin
  if p_actor is null or p_corporation is null or not (p_corporation = any (private.user_corporations_with(p_actor, p_capability))) then
    raise exception 'Not found.' using errcode = 'P0002';
  end if;
  select c.workspace_id into v_ws from public.corporations c where c.id = p_corporation;
  return v_ws;
end $$;
grant execute on function private.read_gate(uuid, uuid, text) to nl_workflow;
alter function private.read_gate(uuid, uuid, text) owner to nl_definer;
revoke create on schema private from nl_definer;

-- ── tables ────────────────────────────────────────────────────────────────────────────────────────────────────────────
create table public.gst_hst_periods (
  id                 uuid primary key default gen_random_uuid(),
  workspace_id       uuid not null,
  corporation_id     uuid not null,
  period_start       date not null,
  period_end         date not null,
  frequency          text not null check (frequency in ('monthly', 'quarterly', 'annual')),
  filing_due_date    date not null,
  method             text check (method in ('regular', 'quick')),            -- decided when the return is recorded
  status             text not null default 'open' check (status in ('open', 'filed')),
  filed_on           date,
  filed_at           timestamptz,
  filed_by           uuid references auth.users (id) on delete set null,
  confirmation_number text check (confirmation_number is null or char_length(confirmation_number) <= 60),
  filing_entry_id    uuid,
  -- the snapshot taken when the return is recorded (spec: derived totals are snapshotted at lock)
  sales_total        numeric(19,2),
  tax_collected      numeric(19,2),
  itc_claimed        numeric(19,2),
  quick_remittance   numeric(19,2) check (quick_remittance is null or quick_remittance >= 0),   -- entered from the return
  quick_estimate     numeric(19,2),                                          -- NorthLedger's estimate at filing, for comparison
  net_tax            numeric(19,2),                                          -- the amount owing (+) or refundable (-)
  snapshot           jsonb check (snapshot is null or pg_column_size(snapshot) < 65536),
  rule_versions      jsonb check (rule_versions is null or pg_column_size(rule_versions) < 16384),
  client_request_id  uuid,
  notes              text check (notes is null or char_length(notes) <= 2000),
  created_by         uuid references auth.users (id) on delete set null,
  updated_by         uuid references auth.users (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  unique (corporation_id, id),
  unique (corporation_id, period_start),
  exclude using gist (corporation_id with =, daterange(period_start, period_end, '[]') with &&),
  check (period_end >= period_start),
  check ((status = 'filed') = (filed_at is not null)),
  check (status = 'open' or (tax_collected is not null and itc_claimed is not null and net_tax is not null and method is not null))
);
create unique index gst_hst_periods_request_idx on public.gst_hst_periods (corporation_id, client_request_id) where client_request_id is not null;
create index gst_hst_periods_list_idx on public.gst_hst_periods (corporation_id, period_start desc);

create table public.gst_hst_payments (
  id                uuid primary key default gen_random_uuid(),
  workspace_id      uuid not null,
  corporation_id    uuid not null,
  period_id         uuid,
  kind              text not null check (kind in ('remittance', 'refund_received', 'instalment', 'prior_balance')),
  payment_date      date not null check (payment_date between date '2000-01-01' and date '2100-12-31'),
  bank_account_id   uuid not null,
  amount            numeric(19,2) not null check (amount > 0),
  reference         text check (reference is null or char_length(reference) <= 100),
  entry_id          uuid,
  client_request_id uuid not null,
  created_by        uuid references auth.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, period_id) references public.gst_hst_periods (corporation_id, id),
  foreign key (corporation_id, bank_account_id) references public.bank_accounts (corporation_id, id),
  unique (corporation_id, id),
  unique (corporation_id, client_request_id),
  check (kind in ('instalment', 'prior_balance') or period_id is not null)
);
create index gst_hst_payments_period_idx on public.gst_hst_payments (corporation_id, period_id);

-- the ledger dimension now has its table (migration 10 left a plain column)
alter table ledger.journal_lines add constraint journal_lines_gst_period_fk
  foreign key (corporation_id, gst_hst_period_id) references public.gst_hst_periods (corporation_id, id);

-- ── guards, triggers, access ───────────────────────────────────────────────────────────────────────────────────────────
create function private.gst_period_freeze() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    -- only the registration reconciliation (running as nl_workflow) may remove an OPEN period, and it checks that it is empty
    if old.status = 'open' and current_user = 'nl_workflow' then return old; end if;
    raise exception 'A GST/HST period cannot be deleted.' using errcode = '42501';
  end if;
  if old.status = 'filed' and (to_jsonb(new) - 'updated_at' - 'updated_by' - 'notes') is distinct from (to_jsonb(old) - 'updated_at' - 'updated_by' - 'notes') then
    raise exception 'A filed GST/HST period cannot be changed. Corrections are reported in the next open period.' using errcode = '42501';
  end if;
  return new;
end $$;
grant execute on function private.gst_period_freeze() to postgres;

do $$
declare t text;
begin
  for t in select unnest(array['gst_hst_periods', 'gst_hst_payments'])
  loop
    execute format('create trigger %1$s_a_set_workspace before insert on public.%1$s for each row execute function private.set_workspace_from_corporation()', t);
    execute format('create trigger %1$s_x_workflow_only before insert or update or delete on public.%1$s for each row execute function private.guard_workflow_only()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant select, insert, update on public.%I to nl_workflow', t);
    execute format('create policy %1$s_read on public.%1$I for select to authenticated using (corporation_id = any (((select private.corporations_with(''gst.read'')))::uuid[]))', t);
    execute format('create policy %1$s_workflow on public.%1$I for all to nl_workflow using (true) with check (true)', t);
  end loop;
end $$;
grant delete on public.gst_hst_periods to nl_workflow;
create trigger gst_hst_periods_b_guard_tenant before update on public.gst_hst_periods for each row execute function private.reject_tenant_column_change();
create trigger gst_hst_periods_c_stamp before insert or update on public.gst_hst_periods for each row execute function private.stamp_actor();
create trigger gst_hst_periods_e_freeze before update or delete on public.gst_hst_periods for each row execute function private.gst_period_freeze();
create trigger gst_hst_periods_z_audit after insert or update on public.gst_hst_periods for each row execute function private.audit_row('gst_hst_period');
create trigger gst_hst_payments_c_stamp before insert or update on public.gst_hst_payments for each row execute function private.stamp_actor();
create trigger gst_hst_payments_y_freeze before update or delete on public.gst_hst_payments for each row execute function private.freeze_posted_row();
create trigger gst_hst_payments_g_period before insert or update on public.gst_hst_payments
  for each row execute function private.guard_period_locked('payment_date', 'payment_date', 'amount');
create trigger gst_hst_payments_z_audit after insert or update or delete on public.gst_hst_payments for each row execute function private.audit_row('gst_hst_payment');
insert into ref.table_classes (table_name, class, posting_date_column) values
  ('public.gst_hst_periods', 'workflow_only', null), ('public.gst_hst_payments', 'workflow_only', 'payment_date');

-- ── period arithmetic: ONE implementation (D-77 owns the period START rule; this adds the end, the due date and the clip) ──
create function private.gst_period_bounds(p_corporation uuid, p_date date)
returns table (period_start date, period_end date, frequency text, due_date date)
language plpgsql stable set search_path = '' as $$
declare
  r public.corporation_gst_registrations;
  c public.corporations;
  v_start date; v_end date; v_due date;
begin
  select * into r from public.corporation_gst_registrations g
   where g.corporation_id = p_corporation and g.registered and p_date between g.effective_from and coalesce(g.effective_to, date '9999-12-31');
  if not found then return; end if;
  select * into c from public.corporations x where x.id = p_corporation;
  v_start := private.gst_period_start(r.filing_frequency, p_date, c.fiscal_year_end_month::integer, c.fiscal_year_end_day::integer);
  v_end := case r.filing_frequency
    when 'monthly' then (pg_catalog.date_trunc('month', v_start) + interval '1 month' - interval '1 day')::date
    when 'quarterly' then (v_start + interval '3 months' - interval '1 day')::date
    else (v_start + interval '1 year' - interval '1 day')::date end;
  v_start := greatest(v_start, r.effective_from);                      -- a period never starts before the registration
  v_end := least(v_end, coalesce(r.effective_to, v_end));
  -- due: one month after the end for monthly and quarterly filers, three months after the fiscal year end for annual filers.
  -- A month-end stays a month-end. Weekends and holidays are NOT applied (the screen says "confirm the due date").
  v_due := case when v_end = (pg_catalog.date_trunc('month', v_end) + interval '1 month' - interval '1 day')::date
                then (pg_catalog.date_trunc('month', v_end) + (case r.filing_frequency when 'annual' then interval '4 months' else interval '2 months' end) - interval '1 day')::date
                else (v_end + (case r.filing_frequency when 'annual' then interval '3 months' else interval '1 month' end))::date end;
  return query select v_start, v_end, r.filing_frequency, v_due;
end $$;

-- Idempotent: returns the period row containing p_date, creating it when the corporation was registered on that date.
create function private.ensure_gst_period(p_corporation uuid, p_date date) returns uuid
language plpgsql set search_path = '' as $$
declare v_id uuid; b record; v_ws uuid;
begin
  select p.id into v_id from public.gst_hst_periods p where p.corporation_id = p_corporation and p_date between p.period_start and p.period_end;
  if found then return v_id; end if;
  select * into b from private.gst_period_bounds(p_corporation, p_date);
  if b.period_start is null then return null; end if;
  select c.workspace_id into v_ws from public.corporations c where c.id = p_corporation;
  begin
    insert into public.gst_hst_periods (workspace_id, corporation_id, period_start, period_end, frequency, filing_due_date)
    values (v_ws, p_corporation, b.period_start, b.period_end, b.frequency, b.due_date)
    on conflict (corporation_id, period_start) do nothing;
  exception when exclusion_violation then
    null;   -- a period of another frequency already covers part of this range: use it
  end;
  select p.id into v_id from public.gst_hst_periods p where p.corporation_id = p_corporation and p_date between p.period_start and p.period_end;
  return v_id;
end $$;

-- The period a line dated p_date is REPORTED in: the containing period, or the next open one when that is filed.
create function private.reporting_period_for(p_corporation uuid, p_date date) returns uuid
language plpgsql set search_path = '' as $$
declare v_id uuid; v_status text; v_end date; v_n integer := 0; v_saw_filed boolean := false;
begin
  v_id := private.ensure_gst_period(p_corporation, p_date);
  loop
    exit when v_id is null;
    -- FOR SHARE and the status read are ONE statement: a filing holds FOR UPDATE on the period, so a correction that waits here
    -- re-reads the row after the filing commits and sees 'filed' (Review 20b, item 1).
    select p.status, p.period_end into v_status, v_end from public.gst_hst_periods p where p.corporation_id = p_corporation and p.id = v_id for share;
    if v_status = 'open' then
      return v_id;
    end if;
    v_saw_filed := true;
    v_n := v_n + 1;
    exit when v_n > 36;
    v_id := private.ensure_gst_period(p_corporation, v_end + 1);
  end loop;
  if v_saw_filed then
    raise exception 'The GST/HST period for % is already filed and there is no later open period to report this in. Extend the registration or ask your accountant.', p_date using errcode = '22023';
  end if;
  return null;
end $$;

-- ── a change of the registration (frequency, end date) re-cuts the open periods that no longer match ───────────────────────
-- Runs at COMMIT (the registration writer closes one row and opens another in one transaction). An open period with no activity
-- that no longer matches the registration is removed (it is re-created on demand); one WITH activity blocks the change.
create function private.reconcile_gst_periods() returns trigger
language plpgsql security definer set search_path = '' as $$
declare p public.gst_hst_periods; b record; v_active boolean;
begin
  for p in select * from public.gst_hst_periods x where x.corporation_id = new.corporation_id and x.status = 'open' order by x.period_start loop
    select * into b from private.gst_period_bounds(new.corporation_id, p.period_start);
    if b.period_start is not null and b.period_start = p.period_start and b.period_end = p.period_end and b.frequency = p.frequency then
      continue;
    end if;
    select exists (select 1 from ledger.journal_lines l join ledger.journal_entries e on e.corporation_id = l.corporation_id and e.id = l.journal_entry_id
                    where l.corporation_id = p.corporation_id and e.kind not in ('opening', 'closing') and e.source_type not in ('gst_hst_period', 'gst_hst_payment')
                      and (l.gst_hst_period_id = p.id or (l.gst_hst_period_id is null and l.entry_date between p.period_start and p.period_end))
                      and (l.tax_code is not null or exists (select 1 from ledger.accounts a where a.corporation_id = l.corporation_id and a.id = l.account_id
                                                                  and a.system_key in ('gst_collected', 'itc_receivable')))) into v_active;
    if v_active then
      raise exception 'This change would alter the GST/HST period % to % that already has recorded activity. Choose a date at the start of a new period.', p.period_start, p.period_end using errcode = '22023';
    end if;
    delete from public.gst_hst_periods where corporation_id = p.corporation_id and id = p.id;
  end loop;
  return null;
end $$;
create constraint trigger corporation_gst_registrations_reconcile after insert or update on public.corporation_gst_registrations
  deferrable initially deferred for each row execute function private.reconcile_gst_periods();

-- ── the attribution trigger (one writer of the dimension; caller values are ignored) ──────────────────────────────────────
create function ledger.stamp_gst_period() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_entry ledger.journal_entries; v_key text;
begin
  new.gst_hst_period_id := null;
  select * into v_entry from ledger.journal_entries e where e.corporation_id = new.corporation_id and e.id = new.journal_entry_id;
  if v_entry.kind in ('opening', 'closing') or v_entry.source_type in ('gst_hst_period', 'gst_hst_payment') then
    return new;
  end if;
  select a.system_key into v_key from ledger.accounts a where a.corporation_id = new.corporation_id and a.id = new.account_id;
  if new.tax_code is null and coalesce(v_key, '') not in ('gst_collected', 'itc_receivable') then
    return new;
  end if;
  new.gst_hst_period_id := private.reporting_period_for(new.corporation_id, v_entry.entry_date);
  return new;
end $$;
create trigger journal_lines_c_gst_period before insert on ledger.journal_lines
  for each row execute function ledger.stamp_gst_period();

-- ── worksheet figures, straight from the ledger ──────────────────────────────────────────────────────────────────────────
-- A line belongs to period P when it is stamped with P, or is unstamped and dated inside P. Filing and payment entries and
-- opening and closing entries are never part of a return.
create function ledger.gst_hst_figures(p_corporation uuid, p_period uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  p public.gst_hst_periods;
  v_fy_start date;
  v_collected numeric(19,2); v_itc numeric(19,2); v_sales numeric(19,2); v_restricted numeric(19,2);
  v_rev jsonb; v_tax jsonb; v_late integer; v_ytd numeric(19,2);
begin
  select * into p from public.gst_hst_periods x where x.corporation_id = p_corporation and x.id = p_period;
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  with l as (
    select l.*, a.system_key, a.account_type, e.source_type, e.source_event, e.entry_date as e_date
      from ledger.journal_lines l
      join ledger.journal_entries e on e.corporation_id = l.corporation_id and e.id = l.journal_entry_id
      join ledger.accounts a on a.corporation_id = l.corporation_id and a.id = l.account_id
     where l.corporation_id = p_corporation and e.kind not in ('opening', 'closing') and e.source_type not in ('gst_hst_period', 'gst_hst_payment')
       and (l.gst_hst_period_id = p_period or (l.gst_hst_period_id is null and l.entry_date between p.period_start and p.period_end))
  )
  select coalesce(sum(credit - debit) filter (where system_key = 'gst_collected'), 0),
         coalesce(sum(debit - credit) filter (where system_key = 'itc_receivable'), 0),
         coalesce(sum(credit - debit) filter (where account_type = 'revenue' and tax_code is not null), 0),
         count(*) filter (where gst_hst_period_id is not null and entry_date < p.period_start)
    into v_collected, v_itc, v_sales, v_late from l;
  with l as (
    select l.tax_code, l.debit, l.credit, a.system_key, a.account_type
      from ledger.journal_lines l
      join ledger.journal_entries e on e.corporation_id = l.corporation_id and e.id = l.journal_entry_id
      join ledger.accounts a on a.corporation_id = l.corporation_id and a.id = l.account_id
     where l.corporation_id = p_corporation and e.kind not in ('opening', 'closing') and e.source_type not in ('gst_hst_period', 'gst_hst_payment')
       and (l.gst_hst_period_id = p_period or (l.gst_hst_period_id is null and l.entry_date between p.period_start and p.period_end))
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('tax_code', t.tax_code, 'amount', t.amt::text) order by t.tax_code) filter (where t.kind = 'rev'), '[]'::jsonb),
         coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('tax_code', t.tax_code, 'amount', t.amt::text) order by t.tax_code) filter (where t.kind = 'tax'), '[]'::jsonb)
    into v_rev, v_tax
    from (select 'rev' as kind, tax_code, sum(credit - debit) as amt from l where account_type = 'revenue' and tax_code is not null group by tax_code
          union all
          select 'tax', tax_code, sum(credit - debit) from l where system_key = 'gst_collected' and tax_code is not null group by tax_code) t;

  -- input tax that was paid but NOT claimed (meals limit, personal share, Quick Method), from the source expenses
  select coalesce(sum(case e.source_event when 'void' then -(x.tax_amount - x.itc_amount) else (x.tax_amount - x.itc_amount) end), 0)
    into v_restricted
    from ledger.journal_entries e
    join public.expenses x on x.corporation_id = e.corporation_id and x.id = e.source_id
   where e.corporation_id = p_corporation and e.source_type = 'expense' and e.source_event in ('post', 'void')
     and exists (select 1 from ledger.journal_lines l where l.corporation_id = e.corporation_id and l.journal_entry_id = e.id
                   and (l.gst_hst_period_id = p_period or (l.gst_hst_period_id is null and l.entry_date between p.period_start and p.period_end))
                   and l.tax_code is not null);

  -- tax-included taxable revenue earlier in the same fiscal year (Quick Method 1% credit)
  select fy.start_date into v_fy_start from ledger.fiscal_years fy
   where fy.corporation_id = p_corporation and p.period_start between fy.start_date and fy.end_date;
  select coalesce(sum(case when a.account_type = 'revenue' then l.credit - l.debit else 0 end)
                + sum(case when a.system_key = 'gst_collected' then l.credit - l.debit else 0 end), 0)
    into v_ytd
    from ledger.journal_lines l
    join ledger.journal_entries e on e.corporation_id = l.corporation_id and e.id = l.journal_entry_id
    join ledger.accounts a on a.corporation_id = l.corporation_id and a.id = l.account_id
    join public.gst_hst_periods q on q.corporation_id = l.corporation_id
     and (l.gst_hst_period_id = q.id or (l.gst_hst_period_id is null and l.entry_date between q.period_start and q.period_end))
   where l.corporation_id = p_corporation and q.period_start < p.period_start and v_fy_start is not null and q.period_start >= v_fy_start
     and e.kind not in ('opening', 'closing') and e.source_type not in ('gst_hst_period', 'gst_hst_payment')
     and l.tax_code like 'gst\_hst:%' and (a.account_type = 'revenue' or a.system_key = 'gst_collected');

  -- money leaves as TEXT: no figure that reaches a posting line ever passes through a floating-point number
  return pg_catalog.jsonb_build_object(
    'period_id', p.id, 'period_start', p.period_start, 'period_end', p.period_end,
    'tax_collected', v_collected::text, 'itc_claimed', v_itc::text, 'sales_total', v_sales::text, 'restricted_input_tax', v_restricted::text,
    'revenue_by_code', v_rev, 'tax_by_code', v_tax, 'late_correction_lines', v_late,
    'fiscal_year_start', v_fy_start, 'quick_taxable_before', v_ytd::text);
end $$;

-- ── read workflows (the ledger is not exposed to a Viewer; the route has checked gst.read) ──────────────────────────────
create function workflow.gst_hst_worksheet_data(p_actor_user_id uuid, p_corporation_id uuid, p_period_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_method text; p public.gst_hst_periods;
begin
  perform private.read_gate(p_actor_user_id, p_corporation_id, 'gst.read');
  select * into p from public.gst_hst_periods x where x.corporation_id = p_corporation_id and x.id = p_period_id;
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  select m.method into v_method from public.corporation_gst_methods m
   where m.corporation_id = p_corporation_id and p.period_start between m.effective_from and coalesce(m.effective_to, date '9999-12-31');
  return ledger.gst_hst_figures(p_corporation_id, p_period_id) || pg_catalog.jsonb_build_object('method', coalesce(v_method, 'regular'));
end $$;

create function workflow.gst_hst_period_lines(p_actor_user_id uuid, p_corporation_id uuid, p_period_id uuid, p_kind text, p_limit integer default 200)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare p public.gst_hst_periods; v_out jsonb;
begin
  perform private.read_gate(p_actor_user_id, p_corporation_id, 'gst.read');
  if p_kind not in ('collected', 'itc', 'sales') then raise exception 'Choose collected, itc or sales.' using errcode = '22023'; end if;
  select * into p from public.gst_hst_periods x where x.corporation_id = p_corporation_id and x.id = p_period_id;
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) order by t.entry_date, t.line_no), '[]'::jsonb) into v_out from (
    select e.entry_date, l.line_no, e.id as entry_id, e.description, e.source_type, e.source_id, e.source_event, l.tax_code,
           l.debit::text as debit, l.credit::text as credit, a.code as account_code, a.name as account_name,
           (l.gst_hst_period_id is not null and l.entry_date < p.period_start) as late_correction
      from ledger.journal_lines l
      join ledger.journal_entries e on e.corporation_id = l.corporation_id and e.id = l.journal_entry_id
      join ledger.accounts a on a.corporation_id = l.corporation_id and a.id = l.account_id
     where l.corporation_id = p_corporation_id and e.kind not in ('opening', 'closing') and e.source_type not in ('gst_hst_period', 'gst_hst_payment')
       and (l.gst_hst_period_id = p_period_id or (l.gst_hst_period_id is null and l.entry_date between p.period_start and p.period_end))
       and ((p_kind = 'collected' and a.system_key = 'gst_collected') or (p_kind = 'itc' and a.system_key = 'itc_receivable')
            or (p_kind = 'sales' and a.account_type = 'revenue' and l.tax_code is not null))
     order by e.entry_date, l.line_no limit least(coalesce(p_limit, 200), 500)) t;
  return v_out;
end $$;

-- Taxable revenue (tax excluded) for the advisories: the last four calendar quarters and the last four quarters out of five.
create function workflow.gst_hst_threshold_data(p_actor_user_id uuid, p_corporation_id uuid, p_asof date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_out jsonb;
begin
  perform private.read_gate(p_actor_user_id, p_corporation_id, 'gst.read');
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('quarter_start', q.qs, 'revenue', coalesce(q.rev, 0)::text, 'tax', q.tax::text) order by q.qs), '[]'::jsonb) into v_out
  from (
    select pg_catalog.date_trunc('quarter', l.entry_date)::date as qs,
           sum(l.credit - l.debit) filter (where a.account_type = 'revenue' and a.system_key is distinct from 'quick_method_income') as rev,
           coalesce(sum(l.credit - l.debit) filter (where a.system_key = 'gst_collected'), 0) as tax
      from ledger.journal_lines l
      join ledger.journal_entries e on e.corporation_id = l.corporation_id and e.id = l.journal_entry_id
      join ledger.accounts a on a.corporation_id = l.corporation_id and a.id = l.account_id
     where l.corporation_id = p_corporation_id and e.kind not in ('opening', 'closing')
       and l.entry_date > (p_asof - interval '5 years')::date and l.entry_date <= p_asof
       and l.entry_date >= (pg_catalog.date_trunc('quarter', p_asof) - interval '15 months')::date
     group by 1) q;
  return v_out;
end $$;

-- ── generate periods from the registration history ───────────────────────────────────────────────────────────────────────
create function workflow.generate_gst_hst_periods(p_actor_user_id uuid, p_corporation_id uuid, p_through date) returns integer
language plpgsql security definer set search_path = '' as $$
declare r public.corporation_gst_registrations; v_d date; v_before integer; v_after integer; v_end date; v_n integer := 0; v_id uuid;
begin
  perform 1 from private.workflow_gate(p_actor_user_id, p_corporation_id, 'gst.prepare');
  select count(*) into v_before from public.gst_hst_periods p where p.corporation_id = p_corporation_id;
  for r in select * from public.corporation_gst_registrations g where g.corporation_id = p_corporation_id and g.registered order by g.effective_from loop
    v_d := greatest(r.effective_from, coalesce((select min(fy.start_date) from ledger.fiscal_years fy where fy.corporation_id = p_corporation_id), r.effective_from));
    v_end := least(coalesce(r.effective_to, p_through), p_through);
    while v_d <= v_end and v_n < 600 loop
      v_id := private.ensure_gst_period(p_corporation_id, v_d);
      v_n := v_n + 1;
      select p.period_end + 1 into v_d from public.gst_hst_periods p where p.corporation_id = p_corporation_id and p.id = v_id;
      exit when v_d is null;
    end loop;
  end loop;
  select count(*) into v_after from public.gst_hst_periods p where p.corporation_id = p_corporation_id;
  return v_after - v_before;
end $$;

-- ── R13: record the return (final) ─────────────────────────────────────────────────────────────────────────────────────────
-- The identities the lines must satisfy, built from the stored snapshot (signed: credit positive):
--   gst_collected = -X, itc_receivable = +Y (credit), regular: gst_net_payable = X - Y
--   quick: quick_method_income = X - R, gst_net_payable = R - Y
create function ledger.verify_gst_hst_period(p_corporation uuid, p_source_id uuid, p_event text, p_entry_date date, p_kind text, p_lines jsonb)
returns void language plpgsql set search_path = '' as $$
declare
  p public.gst_hst_periods; v_coll numeric; v_itc numeric; v_inc numeric; v_pay numeric; v_other integer; v_net numeric;
begin
  select * into p from public.gst_hst_periods x where x.corporation_id = p_corporation and x.id = p_source_id;
  if not found then raise exception 'source period not found in this corporation' using errcode = '22023'; end if;
  if p_event <> 'file' or p_kind <> 'standard' or p_entry_date is distinct from p.period_end then
    raise exception 'the return entry is dated at the end of the period' using errcode = '22023';
  end if;
  select coalesce(sum(x.credit - x.debit) filter (where a.system_key = 'gst_collected'), 0),
         coalesce(sum(x.credit - x.debit) filter (where a.system_key = 'itc_receivable'), 0),
         coalesce(sum(x.credit - x.debit) filter (where a.system_key = 'quick_method_income'), 0),
         coalesce(sum(x.credit - x.debit) filter (where a.system_key = 'gst_net_payable'), 0),
         count(*) filter (where coalesce(a.system_key, '') not in ('gst_collected', 'itc_receivable', 'quick_method_income', 'gst_net_payable'))
    into v_coll, v_itc, v_inc, v_pay, v_other
    from pg_catalog.jsonb_to_recordset(p_lines) x (account_id uuid, debit numeric, credit numeric)
    join ledger.accounts a on a.corporation_id = p_corporation and a.id = x.account_id;
  v_net := p.tax_collected - p.itc_claimed;
  if v_other <> 0 or v_coll <> -p.tax_collected or v_itc <> p.itc_claimed then
    raise exception 'control total: the return entry does not match the worksheet figures' using errcode = 'NL013';
  end if;
  if p.method = 'quick' then
    if v_inc <> p.tax_collected - p.quick_remittance or v_pay <> p.quick_remittance - p.itc_claimed then
      raise exception 'control total: the Quick Method entry does not match the remittance' using errcode = 'NL013';
    end if;
  elsif v_inc <> 0 or v_pay <> v_net then
    raise exception 'control total: the regular-method entry does not match net tax' using errcode = 'NL013';
  end if;
end $$;

create function ledger.verify_gst_hst_payment(p_corporation uuid, p_source_id uuid, p_event text, p_entry_date date, p_kind text, p_lines jsonb)
returns void language plpgsql set search_path = '' as $$
declare p public.gst_hst_payments; v_bank uuid; v_pay numeric; v_cash numeric; v_other integer;
begin
  select * into p from public.gst_hst_payments x where x.corporation_id = p_corporation and x.id = p_source_id;
  if not found then raise exception 'source payment not found in this corporation' using errcode = '22023'; end if;
  if p_event <> 'record' or p_kind <> 'standard' or p_entry_date is distinct from p.payment_date then
    raise exception 'the entry date must equal the payment date' using errcode = '22023';
  end if;
  select b.ledger_account_id into v_bank from public.bank_accounts b where b.corporation_id = p_corporation and b.id = p.bank_account_id;
  select coalesce(sum(x.debit - x.credit) filter (where a.system_key = 'gst_net_payable'), 0),
         coalesce(sum(x.debit - x.credit) filter (where x.account_id = v_bank), 0),
         count(*) filter (where coalesce(a.system_key, '') <> 'gst_net_payable' and x.account_id <> v_bank)
    into v_pay, v_cash, v_other
    from pg_catalog.jsonb_to_recordset(p_lines) x (account_id uuid, debit numeric, credit numeric)
    join ledger.accounts a on a.corporation_id = p_corporation and a.id = x.account_id;
  if v_other <> 0 or pg_catalog.jsonb_array_length(p_lines) <> 2
     or (p.kind = 'refund_received' and not (v_cash = p.amount and v_pay = -p.amount))
     or (p.kind <> 'refund_received' and not (v_pay = p.amount and v_cash = -p.amount)) then
    raise exception 'control total: the GST/HST payment entry does not match' using errcode = 'NL013';
  end if;
end $$;

insert into ledger.posting_sources (source_type, description, verifier, allowed_kinds, may_post_restricted) values
  ('gst_hst_period', 'GST/HST return recorded (R13)', 'ledger.verify_gst_hst_period(uuid,uuid,text,date,text,jsonb)'::regprocedure, array['standard'], true),
  ('gst_hst_payment', 'GST/HST remittance, refund or instalment (R13b)', 'ledger.verify_gst_hst_payment(uuid,uuid,text,date,text,jsonb)'::regprocedure, array['standard'], true);

create function workflow.file_gst_hst_period(
  p_actor_user_id uuid, p_corporation_id uuid, p_period_id uuid, p_client_request_id uuid, p_filed_on date, p_confirmation text,
  p_expected jsonb, p_method text, p_quick_remittance numeric, p_quick_estimate numeric, p_sales_total numeric, p_snapshot jsonb,
  p_rule_versions jsonb, p_lines jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_ws uuid; p public.gst_hst_periods; v_fig jsonb; v_x numeric; v_y numeric; v_method text; v_entry uuid; v_m record; v_net numeric;
  v_month_end ledger.fiscal_periods; v_unlocked uuid;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'gst.file') g;
  if p_client_request_id is null or p_filed_on is null then raise exception 'A request id and the date filed are required.' using errcode = '22023'; end if;
  select * into p from public.gst_hst_periods x where x.corporation_id = p_corporation_id and x.id = p_period_id;
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  if p.status = 'filed' then
    if p.client_request_id = p_client_request_id then return p.id; end if;
    raise exception 'This period was already recorded as filed.' using errcode = '23505';
  end if;
  if p_filed_on < p.period_end then raise exception 'A return cannot be filed before the period ends (%).', p.period_end using errcode = '22023'; end if;
  if p_filed_on > (pg_catalog.now() at time zone 'UTC')::date + 1 then raise exception 'The date filed is in the future.' using errcode = '22023'; end if;
  -- earlier periods that have activity must be recorded first (an empty earlier period does not hold up a later return)
  if exists (select 1 from public.gst_hst_periods q where q.corporation_id = p_corporation_id and q.period_end < p.period_start and q.status = 'open'
      and exists (select 1 from ledger.journal_lines l join ledger.journal_entries e on e.corporation_id = l.corporation_id and e.id = l.journal_entry_id
                   where l.corporation_id = q.corporation_id and e.kind not in ('opening', 'closing') and e.source_type not in ('gst_hst_period', 'gst_hst_payment')
                     and (l.gst_hst_period_id = q.id or (l.gst_hst_period_id is null and l.entry_date between q.period_start and q.period_end))
                     and (l.tax_code is not null or exists (select 1 from ledger.accounts a where a.corporation_id = l.corporation_id and a.id = l.account_id
                                                                 and a.system_key in ('gst_collected', 'itc_receivable'))))) then
    raise exception 'Record the earlier periods first (period ending %).', (select max(q.period_end) from public.gst_hst_periods q
      where q.corporation_id = p_corporation_id and q.period_end < p.period_start and q.status = 'open'
        and exists (select 1 from ledger.journal_lines l where l.corporation_id = q.corporation_id and l.gst_hst_period_id = q.id)) using errcode = '22023';
  end if;
  -- lock order: fiscal months inside the period (date order), then the period row (posting takes the month first, then a share lock on the period)
  perform fp.id from ledger.fiscal_periods fp where fp.corporation_id = p_corporation_id and fp.period_start >= p.period_start and fp.period_end <= p.period_end
    order by fp.period_start for update;
  select * into p from public.gst_hst_periods x where x.corporation_id = p_corporation_id and x.id = p_period_id for update;
  if p.status = 'filed' then
    if p.client_request_id = p_client_request_id then return p.id; end if;
    raise exception 'This period was already recorded as filed.' using errcode = '23505';
  end if;
  v_fig := ledger.gst_hst_figures(p_corporation_id, p_period_id);
  v_x := (v_fig ->> 'tax_collected')::numeric; v_y := (v_fig ->> 'itc_claimed')::numeric;
  if v_x is distinct from (p_expected ->> 'tax_collected')::numeric or v_y is distinct from (p_expected ->> 'itc_claimed')::numeric
     or (v_fig ->> 'sales_total')::numeric is distinct from p_sales_total then
    raise exception 'The ledger changed since you opened the worksheet. Reload it and review the figures again.' using errcode = '40001';
  end if;
  select m.method into v_method from public.corporation_gst_methods m
   where m.corporation_id = p_corporation_id and p.period_start between m.effective_from and coalesce(m.effective_to, date '9999-12-31');
  v_method := coalesce(v_method, 'regular');
  if p_method is distinct from v_method then raise exception 'The accounting method for this period is %, not %.', v_method, p_method using errcode = '22023'; end if;
  if v_method = 'quick' then
    if p_quick_remittance is null or p_quick_remittance < 0 or p_quick_remittance <> pg_catalog.round(p_quick_remittance, 2) then
      raise exception 'Enter the Quick Method remittance from your return, to the cent.' using errcode = '22023';
    end if;
    if v_x >= 0 and p_quick_remittance > v_x then
      raise exception 'The Quick Method remittance cannot exceed the tax collected (%). Check the figure on your return.', v_x using errcode = '22023';
    end if;
  elsif p_quick_remittance is not null then
    raise exception 'A remittance applies to the Quick Method only.' using errcode = '22023';
  end if;
  v_net := case when v_method = 'quick' then p_quick_remittance - v_y else v_x - v_y end;
  update public.gst_hst_periods set method = v_method, tax_collected = v_x, itc_claimed = v_y, sales_total = p_sales_total,
      quick_remittance = p_quick_remittance, quick_estimate = p_quick_estimate, net_tax = v_net, snapshot = p_snapshot,
      rule_versions = p_rule_versions, notes = p.notes
   where corporation_id = p_corporation_id and id = p_period_id;
  if v_x <> 0 or v_y <> 0 or coalesce(p_quick_remittance, 0) <> 0 then
    -- the month holding the entry must be open: reuse the unlock, post, relock mechanism of the year-end close
    select * into v_month_end from ledger.fiscal_periods fp where fp.corporation_id = p_corporation_id and p.period_end between fp.period_start and fp.period_end;
    if found and v_month_end.status = 'locked' then
      perform ledger.set_period_lock(p_actor_user_id, p_corporation_id, v_ws, v_month_end.id, false, 'gst_hst_filed',
        'Recording the GST/HST return: the month is unlocked to post it and locked again');
      v_unlocked := v_month_end.id;
    end if;
    v_entry := ledger.post_entry(p_corporation_id, p.period_end, 'standard', 'gst_hst_period', p_period_id, 'file',
      p_corporation_id::text || ':gst_hst_period:' || p_period_id::text || ':file', p_lines,
      'GST/HST return ' || p.period_start || ' to ' || p.period_end, 'R13', 1);
  end if;
  -- the months inside the period, plus the month we unlocked even when it straddles the period end (it was locked before: it is locked after)
  for v_m in select fp.id from ledger.fiscal_periods fp where fp.corporation_id = p_corporation_id and fp.status = 'open'
      and ((fp.period_start >= p.period_start and fp.period_end <= p.period_end) or fp.id = v_unlocked) order by fp.period_start loop
    perform ledger.set_period_lock(p_actor_user_id, p_corporation_id, v_ws, v_m.id, true, 'gst_hst_filed', 'GST/HST return recorded as filed');
  end loop;
  update public.gst_hst_periods set status = 'filed', filed_on = p_filed_on, filed_at = pg_catalog.now(), filed_by = p_actor_user_id,
      confirmation_number = nullif(btrim(p_confirmation), ''), filing_entry_id = v_entry, client_request_id = p_client_request_id
   where corporation_id = p_corporation_id and id = p_period_id;
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'gst_hst_period.filed', 'gst_hst_period', p_period_id::text, null,
    pg_catalog.jsonb_build_object('period_start', p.period_start, 'period_end', p.period_end, 'method', v_method, 'net_tax', v_net, 'entry_id', v_entry));
  return p_period_id;
end $$;

-- ── R13b: remittance, refund received, instalment ───────────────────────────────────────────────────────────────────────
create function workflow.record_gst_hst_payment(
  p_actor_user_id uuid, p_corporation_id uuid, p_period_id uuid, p_kind text, p_payment_date date, p_bank_account_id uuid,
  p_amount numeric, p_reference text, p_client_request_id uuid, p_lines jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_ws uuid; v_id uuid; p public.gst_hst_periods; v_paid numeric; v_bank uuid; v_entry uuid; v_open numeric;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'gst.file') g;
  select x.id into v_id from public.gst_hst_payments x where x.corporation_id = p_corporation_id and x.client_request_id = p_client_request_id;
  if found then return v_id; end if;
  if p_kind not in ('remittance', 'refund_received', 'instalment', 'prior_balance') or p_amount is null or p_amount <= 0 or p_amount <> pg_catalog.round(p_amount, 2) then
    raise exception 'Choose the kind of payment and an amount greater than zero, to the cent.' using errcode = '22023';
  end if;
  if p_kind not in ('instalment', 'prior_balance') then
    select * into p from public.gst_hst_periods x where x.corporation_id = p_corporation_id and x.id = p_period_id for update;
    if not found or p.status <> 'filed' then raise exception 'Record the return as filed before recording its payment or refund.' using errcode = '22023'; end if;
    select coalesce(sum(y.amount), 0) into v_paid from public.gst_hst_payments y
     where y.corporation_id = p_corporation_id and y.period_id = p_period_id and y.kind = (case p_kind when 'refund_received' then 'refund_received' else 'remittance' end);
    v_open := case when p_kind = 'refund_received' then -p.net_tax - v_paid else p.net_tax - v_paid end;
    if p_kind = 'refund_received' and p.net_tax >= 0 then raise exception 'This return has no refund.' using errcode = '22023'; end if;
    if p_kind = 'remittance' and p.net_tax <= 0 then raise exception 'This return has no amount to remit.' using errcode = '22023'; end if;
    -- More than the net tax recorded for the return is NOT refused (the return that was actually filed can differ by cents, an adjustment or
    -- interest). The API warns; the excess stays on the payable account for the accountant (Review 20b, item 7).
    if p_payment_date < p.period_end then raise exception 'A payment cannot be dated before the period ends.' using errcode = '22023'; end if;
  elsif p_period_id is not null then
    raise exception 'This kind of payment is not tied to one return.' using errcode = '22023';
  end if;
  perform 1 from public.bank_accounts b where b.corporation_id = p_corporation_id and b.id = p_bank_account_id and b.status = 'active'
    and b.account_type not in ('credit_card', 'line_of_credit');
  if not found then raise exception 'Choose an active bank account.' using errcode = '22023'; end if;
  v_bank := private.ensure_record_account(p_corporation_id, 'bank', p_bank_account_id);
  insert into public.gst_hst_payments (workspace_id, corporation_id, period_id, kind, payment_date, bank_account_id, amount, reference, client_request_id)
  values (v_ws, p_corporation_id, p_period_id, p_kind, p_payment_date, p_bank_account_id, p_amount, p_reference, p_client_request_id) returning id into v_id;
  v_entry := ledger.post_entry(p_corporation_id, p_payment_date, 'standard', 'gst_hst_payment', v_id, 'record',
    p_corporation_id::text || ':gst_hst_payment:' || v_id::text || ':record', p_lines,
    case p_kind when 'remittance' then 'GST/HST remittance' when 'refund_received' then 'GST/HST refund received' when 'prior_balance' then 'GST/HST balance from before NorthLedger' else 'GST/HST instalment' end, 'R13b', 1);
  update public.gst_hst_payments set entry_id = v_entry where corporation_id = p_corporation_id and id = v_id;
  return v_id;
end $$;

-- ── read model ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
create view public.gst_hst_period_overview with (security_invoker = true) as
  select p.corporation_id, p.id, p.period_start, p.period_end, p.frequency, p.filing_due_date, p.method, p.status, p.filed_on, p.confirmation_number,
         p.sales_total::text as sales_total, p.tax_collected::text as tax_collected, p.itc_claimed::text as itc_claimed,
         p.quick_remittance::text as quick_remittance, p.quick_estimate::text as quick_estimate, p.net_tax::text as net_tax, p.notes, p.snapshot, p.rule_versions,
         coalesce((select sum(y.amount) from public.gst_hst_payments y where y.corporation_id = p.corporation_id and y.period_id = p.id and y.kind in ('remittance')), 0)::text as remitted,
         coalesce((select sum(y.amount) from public.gst_hst_payments y where y.corporation_id = p.corporation_id and y.period_id = p.id and y.kind = 'refund_received'), 0)::text as refunded,
         case when p.status = 'open' then 'not_filed'
              when p.net_tax = 0 then 'nil'
              when p.net_tax > 0 and coalesce((select sum(y.amount) from public.gst_hst_payments y where y.corporation_id = p.corporation_id and y.period_id = p.id and y.kind = 'remittance'), 0) >= p.net_tax then 'paid'
              when p.net_tax < 0 and coalesce((select sum(y.amount) from public.gst_hst_payments y where y.corporation_id = p.corporation_id and y.period_id = p.id and y.kind = 'refund_received'), 0) >= -p.net_tax then 'refunded'
              when p.net_tax > 0 then 'owing' else 'refund_expected' end as payment_status
    from public.gst_hst_periods p;
grant select on public.gst_hst_period_overview to authenticated;

-- ── ownership ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
grant execute on function workflow.gst_hst_worksheet_data(uuid, uuid, uuid), workflow.gst_hst_period_lines(uuid, uuid, uuid, text, integer),
  workflow.gst_hst_threshold_data(uuid, uuid, date), workflow.generate_gst_hst_periods(uuid, uuid, date),
  workflow.file_gst_hst_period(uuid, uuid, uuid, uuid, date, text, jsonb, text, numeric, numeric, numeric, jsonb, jsonb, jsonb),
  workflow.record_gst_hst_payment(uuid, uuid, uuid, text, date, uuid, numeric, text, uuid, jsonb) to service_role;
do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where pg_get_userbyid(p.proowner) = 'postgres' and (
      (n.nspname = 'workflow' and p.proname in ('gst_hst_worksheet_data', 'gst_hst_period_lines', 'gst_hst_threshold_data', 'generate_gst_hst_periods',
         'file_gst_hst_period', 'record_gst_hst_payment'))
      or (n.nspname = 'private' and p.proname in ('gst_period_bounds', 'ensure_gst_period', 'reporting_period_for', 'reconcile_gst_periods'))
      or (n.nspname = 'ledger' and p.proname in ('stamp_gst_period', 'gst_hst_figures', 'verify_gst_hst_period', 'verify_gst_hst_payment')))
  loop
    execute format('alter function %s owner to nl_workflow', r.sig);
  end loop;
end $$;
set role nl_workflow;
grant execute on function private.reconcile_gst_periods() to postgres;
grant execute on function ledger.stamp_gst_period(), private.gst_period_bounds(uuid, date), private.ensure_gst_period(uuid, date),
  private.reporting_period_for(uuid, date), ledger.gst_hst_figures(uuid, uuid) to postgres;
reset role;
grant execute on function private.gst_period_start(text, date, integer, integer), private.fiscal_year_start_for(date, integer, integer),
  private.year_end_in(integer, integer, integer) to nl_workflow;
revoke create on schema private, public, workflow, ledger from nl_workflow;
