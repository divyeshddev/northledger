-- Phase 2b / 2 of 3: ledger.post_entry (the single posting function), the row guards, the period guard for dated source
-- tables, the default chart of accounts, fiscal year generation, and per-corporation provisioning.
-- Design: docs/financial-model/ACCOUNTING-MODEL.md §5; DECISIONS D-64 to D-72.
--
-- Everything here is owned by nl_workflow (set at the end of the file). Nothing here is executable by an API role.

grant create on schema ledger, private to nl_workflow;   -- temporary; revoked at the end
grant usage on schema audit to nl_workflow;               -- lock, close and reopen workflows write audit rows

-- ── period lookup, lock and the one error mapping ────────────────────────────────────────
-- Finds the fiscal period containing a date and takes the row lock that serialises a post against lock/unlock:
-- FOR SHARE here, FOR UPDATE in lock_period/unlock_period/close. READ COMMITTED re-reads the row after a wait, so a post
-- either commits before the lock (and appears in the lock's snapshot) or sees `locked`. `problem` is null when postable.
create function ledger.lock_period_for_posting(p_corporation uuid, p_entry_date date)
returns table (period_id uuid, workspace_id uuid, problem text)
language plpgsql set search_path = '' as $$
declare
  v_id uuid;
  v_status text;
  v_year uuid;
  v_year_status text;
begin
  select fp.id into v_id from ledger.fiscal_periods fp
   where fp.corporation_id = p_corporation and p_entry_date between fp.period_start and fp.period_end;
  if v_id is null then
    return query select null::uuid, null::uuid, 'none'::text;
    return;
  end if;
  select fp.status, fp.fiscal_year_id, fp.workspace_id into v_status, v_year, workspace_id
    from ledger.fiscal_periods fp where fp.corporation_id = p_corporation and fp.id = v_id for share;
  select fy.status into v_year_status from ledger.fiscal_years fy where fy.corporation_id = p_corporation and fy.id = v_year;
  period_id := v_id;
  problem := case when v_year_status = 'closed' then 'year_closed' when v_status = 'locked' then 'locked' end;
  return next;
end $$;

create function ledger.raise_period_problem(p_problem text, p_entry_date date) returns void
language plpgsql set search_path = '' as $$
begin
  if p_problem = 'locked' then
    raise exception 'The period containing % is locked. Unlock it (with a reason) or use a date in an open period.', p_entry_date
      using errcode = 'NL010';
  elsif p_problem = 'year_closed' then
    raise exception 'The fiscal year containing % is closed. Reopen the latest closed year, or use a date in an open year.', p_entry_date
      using errcode = 'NL011';
  elsif p_problem = 'none' then
    raise exception 'No fiscal period exists for %. Generate the fiscal year first.', p_entry_date using errcode = 'NL012';
  end if;
end $$;

-- ── line parsing: strict shape, explicit amounts (never rounded silently, CLAUDE.md §10.4) ──
create function ledger.parse_amount(p_value jsonb, p_label text) returns numeric
language plpgsql immutable set search_path = '' as $$
declare v numeric;
begin
  if p_value is null or p_value = 'null'::jsonb then
    return 0;
  end if;
  if pg_catalog.jsonb_typeof(p_value) not in ('number', 'string') then
    raise exception '% must be a number', p_label using errcode = '22023';
  end if;
  begin
    v := (p_value #>> '{}')::numeric;
  exception when others then
    raise exception '% must be a number', p_label using errcode = '22023';
  end;
  if v <> pg_catalog.round(v, 2) then
    raise exception '% has more than two decimal places; round it with a named rule before posting', p_label using errcode = '22023';
  end if;
  if v < 0 then
    raise exception '% cannot be negative', p_label using errcode = '22023';
  end if;
  return v;
end $$;

-- Normalised lines: a jsonb array ordered by line_no with typed, scale-2 amounts and resolved account ids. This exact
-- text is what the payload hash covers.
create function ledger.parse_lines(p_corporation uuid, p_lines jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_allowed text[] := array['account_id', 'system_key', 'debit', 'credit', 'memo', 'tax_code', 'shareholder_id',
                            'currency', 'foreign_amount', 'exchange_rate', 'gst_hst_period_id'];
  v_out jsonb := '[]'::jsonb;
  v_elem jsonb;
  v_n integer := 0;
  v_key text;
  v_account uuid;
  v_debit numeric(19,2);
  v_credit numeric(19,2);
  v_currency text;
  v_foreign numeric(19,2);
  v_rate numeric(19,8);
begin
  for v_elem in select e from pg_catalog.jsonb_array_elements(p_lines) e loop
    v_n := v_n + 1;
    if pg_catalog.jsonb_typeof(v_elem) <> 'object' then
      raise exception 'line % must be an object', v_n using errcode = '22023';
    end if;
    for v_key in select k from pg_catalog.jsonb_object_keys(v_elem) k loop
      if not (v_key = any (v_allowed)) then
        raise exception 'line % has an unknown field "%"', v_n, v_key using errcode = '22023';
      end if;
    end loop;
    if (v_elem ? 'account_id') = (v_elem ? 'system_key') then
      raise exception 'line % must name its account by account_id or by system_key, not both', v_n using errcode = '22023';
    end if;
    if v_elem ? 'system_key' then
      select a.id into v_account from ledger.accounts a
       where a.corporation_id = p_corporation and a.system_key = v_elem ->> 'system_key';
    else
      select a.id into v_account from ledger.accounts a
       where a.corporation_id = p_corporation and a.id = (v_elem ->> 'account_id')::uuid;
    end if;
    if v_account is null then
      raise exception 'line % names an account that does not exist in this corporation', v_n using errcode = '22023';
    end if;
    v_debit := ledger.parse_amount(v_elem -> 'debit', 'debit on line ' || v_n);
    v_credit := ledger.parse_amount(v_elem -> 'credit', 'credit on line ' || v_n);
    if (v_debit = 0) = (v_credit = 0) then
      raise exception 'line % must have exactly one of debit or credit, greater than zero', v_n using errcode = '22023';
    end if;
    v_currency := coalesce(v_elem ->> 'currency', 'CAD');
    v_foreign := case when v_elem ? 'foreign_amount' and v_elem -> 'foreign_amount' <> 'null'::jsonb
                      then ledger.parse_amount(v_elem -> 'foreign_amount', 'foreign_amount on line ' || v_n) end;
    v_rate := case when v_elem ? 'exchange_rate' and v_elem -> 'exchange_rate' <> 'null'::jsonb
                   then (v_elem ->> 'exchange_rate')::numeric end;
    if v_rate is not null and v_rate <> pg_catalog.round((v_elem ->> 'exchange_rate')::numeric, 8) then
      raise exception 'exchange_rate on line % has more than eight decimal places', v_n using errcode = '22023';
    end if;
    v_out := v_out || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'line_no', v_n, 'account_id', v_account, 'debit', v_debit, 'credit', v_credit,
      'memo', v_elem ->> 'memo', 'currency', v_currency, 'foreign_amount', v_foreign, 'exchange_rate', v_rate,
      'shareholder_id', (v_elem ->> 'shareholder_id')::uuid, 'tax_code', v_elem ->> 'tax_code',
      'gst_hst_period_id', (v_elem ->> 'gst_hst_period_id')::uuid));
  end loop;
  return v_out;
end $$;

-- The ONE place that flips an entry into its reversal lines (every dimension carried over). Workflows call this; they never
-- hand-build mirrored lines. gst_hst_period_id is copied and may be overridden by the caller (late reversal, next open period).
create function ledger.reversal_lines(p_corporation uuid, p_entry uuid) returns jsonb
language plpgsql set search_path = '' as $$
declare v jsonb;
begin
  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'account_id', l.account_id, 'debit', l.credit, 'credit', l.debit, 'memo', l.memo, 'currency', l.currency,
           'foreign_amount', l.foreign_amount, 'exchange_rate', l.exchange_rate, 'shareholder_id', l.shareholder_id,
           'tax_code', l.tax_code, 'gst_hst_period_id', l.gst_hst_period_id) order by l.line_no)
    into v from ledger.journal_lines l where l.corporation_id = p_corporation and l.journal_entry_id = p_entry;
  if v is null then
    raise exception 'the entry to reverse does not exist in this corporation' using errcode = '22023';
  end if;
  return v;
end $$;

-- ── the single posting function ──────────────────────────────────────────────────────────
-- Callable only by nl_workflow (its owner): the workflow.* functions. See ACCOUNTING-MODEL §5.
-- Order matters and is tested: argument checks, replay fast path, period lock (FOR SHARE), replay again if the period
-- turned out locked, registry and kind, reversal mirror, verifier, balance, insert with ON CONFLICT, lines, assertions.
create function ledger.post_entry(
  p_corporation uuid, p_entry_date date, p_kind text, p_source_type text, p_source_id uuid, p_event text,
  p_idempotency_key text, p_lines jsonb,
  p_description text default null, p_rule_code text default null, p_rule_version integer default null,
  p_reverses_entry_id uuid default null, p_fiscal_period_hint uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := private.current_actor();
  v_key text;
  v_norm jsonb;
  v_hash bytea;
  v_existing uuid;
  v_existing_hash bytea;
  v_period uuid;
  v_ws uuid;
  v_problem text;
  v_src ledger.posting_sources;
  v_target ledger.journal_entries;
  v_debit numeric;
  v_credit numeric;
  v_id uuid;
  v_stored_debit numeric;
  v_stored_credit numeric;
  v_stored_count integer;
begin
  if v_actor is null then
    raise exception 'posting needs an identified actor' using errcode = '42501';
  end if;
  if p_corporation is null or p_entry_date is null or p_source_id is null or p_kind is null
     or p_source_type is null or p_event is null or p_idempotency_key is null then
    raise exception 'corporation, date, kind, source and idempotency key are required' using errcode = '22023';
  end if;
  if p_kind not in ('standard', 'reversal', 'adjustment', 'closing', 'opening') then
    raise exception 'unknown entry kind %', p_kind using errcode = '22023';
  end if;
  if p_source_type !~ '^[a-z_]{1,60}$' or p_event !~ '^[a-z_]{1,60}$' then
    raise exception 'source type and event must be lowercase words' using errcode = '22023';
  end if;
  v_key := p_corporation::text || ':' || p_source_type || ':' || p_source_id::text || ':' || p_event;
  if p_idempotency_key <> v_key then
    raise exception 'the idempotency key must be corporation:source_type:source_id:event' using errcode = '22023';
  end if;
  if p_lines is null or pg_catalog.jsonb_typeof(p_lines) <> 'array'
     or pg_catalog.jsonb_array_length(p_lines) not between 2 and 500 then
    raise exception 'an entry needs between 2 and 500 lines' using errcode = '22023';
  end if;
  if (p_kind = 'reversal') <> (p_reverses_entry_id is not null) then
    raise exception 'only a reversal names the entry it reverses, and a reversal must' using errcode = '22023';
  end if;

  v_norm := ledger.parse_lines(p_corporation, p_lines);
  v_hash := pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_object(
    'v', 1, 'entry_date', p_entry_date, 'kind', p_kind, 'description', p_description, 'rule_code', p_rule_code,
    'rule_version', p_rule_version, 'reverses', p_reverses_entry_id, 'lines', v_norm)::text, 'UTF8'));

  -- 1. replay fast path: no lock taken, so a retry of a posted entry succeeds even after its period was locked
  select e.id, e.payload_hash into v_existing, v_existing_hash from ledger.journal_entries e
   where e.corporation_id = p_corporation and e.idempotency_key = v_key;
  if found then
    if v_existing_hash = v_hash then
      return v_existing;
    end if;
    raise exception 'idempotency key already used for a different entry' using errcode = '23505';
  end if;

  -- 2. period lookup and FOR SHARE lock; re-check the key if the period turned out to be locked (a retry that raced a lock)
  select lp.period_id, lp.workspace_id, lp.problem into v_period, v_ws, v_problem
    from ledger.lock_period_for_posting(p_corporation, p_entry_date) lp;
  if v_problem is not null then
    select e.id, e.payload_hash into v_existing, v_existing_hash from ledger.journal_entries e
     where e.corporation_id = p_corporation and e.idempotency_key = v_key;
    if found then
      if v_existing_hash = v_hash then
        return v_existing;
      end if;
      raise exception 'idempotency key already used for a different entry' using errcode = '23505';
    end if;
    perform ledger.raise_period_problem(v_problem, p_entry_date);
  end if;
  if p_fiscal_period_hint is not null and p_fiscal_period_hint <> v_period then
    raise exception 'the entry date is not in the fiscal period the caller expected' using errcode = '22023';
  end if;

  -- 3. registry and kind: the registry row (never a caller argument) decides what a source may do
  if p_source_type = 'manual' then
    if p_kind <> 'adjustment' then
      raise exception 'a free-form entry must be an adjustment' using errcode = '22023';
    end if;
  else
    select * into v_src from ledger.posting_sources s where s.source_type = p_source_type;
    if not found then
      raise exception 'source type % is not registered to post', p_source_type using errcode = '22023';
    end if;
    if not (p_kind = any (v_src.allowed_kinds)) then
      raise exception 'source type % cannot post entries of kind %', p_source_type, p_kind using errcode = '22023';
    end if;
  end if;

  -- 4. balance (in-function assertion; a deferred constraint trigger repeats it at COMMIT)
  select sum(x.debit), sum(x.credit) into v_debit, v_credit
    from pg_catalog.jsonb_to_recordset(v_norm) as x (debit numeric, credit numeric);
  if v_debit <> v_credit or v_debit <= 0 then
    raise exception 'the entry does not balance: debits % and credits %', v_debit, v_credit using errcode = 'NL013';
  end if;

  -- 5. a reversal mirrors its target exactly, in the same corporation
  if p_kind = 'reversal' then
    select * into v_target from ledger.journal_entries t
     where t.corporation_id = p_corporation and t.id = p_reverses_entry_id;
    if not found then
      raise exception 'the entry to reverse does not exist in this corporation' using errcode = '22023';
    end if;
    -- every dimension must mirror (account, amounts flipped, shareholder, tax code, currency, foreign amount and rate);
    -- gst_hst_period_id is left free: a late reversal is reported in the next open GST/HST period (ACCOUNTING-MODEL §4 rule 3)
    if exists (
      (select l.account_id, l.debit, l.credit, l.shareholder_id, l.tax_code, l.currency::text, l.foreign_amount, l.exchange_rate
         from ledger.journal_lines l where l.corporation_id = p_corporation and l.journal_entry_id = v_target.id
       except all
       select x.account_id, x.credit, x.debit, x.shareholder_id, x.tax_code, x.currency, x.foreign_amount, x.exchange_rate
         from pg_catalog.jsonb_to_recordset(v_norm) as x (account_id uuid, debit numeric, credit numeric, shareholder_id uuid,
           tax_code text, currency text, foreign_amount numeric, exchange_rate numeric))
      union all
      (select x.account_id, x.credit, x.debit, x.shareholder_id, x.tax_code, x.currency, x.foreign_amount, x.exchange_rate
         from pg_catalog.jsonb_to_recordset(v_norm) as x (account_id uuid, debit numeric, credit numeric, shareholder_id uuid,
           tax_code text, currency text, foreign_amount numeric, exchange_rate numeric)
       except all
       select l.account_id, l.debit, l.credit, l.shareholder_id, l.tax_code, l.currency::text, l.foreign_amount, l.exchange_rate
         from ledger.journal_lines l where l.corporation_id = p_corporation and l.journal_entry_id = v_target.id)) then
      raise exception 'a reversal must mirror the lines of the entry it reverses' using errcode = '22023';
    end if;
  end if;

  -- 6. control-total verifier registered for the source type (checks the source row, its tenant and governing date)
  if p_source_type <> 'manual' then
    execute pg_catalog.format('select %s($1, $2, $3, $4, $5, $6)', v_src.verifier::pg_catalog.regproc)
      using p_corporation, p_source_id, p_event, p_entry_date, p_kind, v_norm;
  end if;

  -- 7. insert; any of the three uniques (key, source triple, reversal) can conflict
  insert into ledger.journal_entries (workspace_id, corporation_id, entry_date, description, source_type, source_id,
      source_event, idempotency_key, payload_hash, kind, reverses_entry_id, fiscal_period_id, rule_code, rule_version, posted_by)
  values (v_ws, p_corporation, p_entry_date, p_description, p_source_type, p_source_id, p_event, v_key, v_hash, p_kind,
      p_reverses_entry_id, v_period, p_rule_code, p_rule_version, v_actor)
  on conflict do nothing
  returning id into v_id;
  if v_id is null then
    select e.id, e.payload_hash into v_existing, v_existing_hash from ledger.journal_entries e
     where e.corporation_id = p_corporation and e.idempotency_key = v_key;
    if not found then
      raise exception 'this entry has already been reversed' using errcode = '23505';
    end if;
    if v_existing_hash = v_hash then
      return v_existing;
    end if;
    raise exception 'idempotency key already used for a different entry' using errcode = '23505';
  end if;

  insert into ledger.journal_lines (workspace_id, corporation_id, journal_entry_id, line_no, entry_date, account_id, debit,
      credit, memo, currency, foreign_amount, exchange_rate, shareholder_id, tax_code, gst_hst_period_id)
  select v_ws, p_corporation, v_id, x.line_no, p_entry_date, x.account_id, x.debit, x.credit, x.memo, x.currency,
         x.foreign_amount, x.exchange_rate, x.shareholder_id, x.tax_code, x.gst_hst_period_id
  from pg_catalog.jsonb_to_recordset(v_norm) as x (line_no integer, account_id uuid, debit numeric, credit numeric,
       memo text, currency text, foreign_amount numeric, exchange_rate numeric, shareholder_id uuid, tax_code text,
       gst_hst_period_id uuid)
  order by x.line_no;

  -- 8. in-function assertion over what was actually stored
  select sum(l.debit), sum(l.credit), count(*) into v_stored_debit, v_stored_credit, v_stored_count
    from ledger.journal_lines l where l.corporation_id = p_corporation and l.journal_entry_id = v_id;
  if v_stored_debit is distinct from v_stored_credit or v_stored_count < 2
     or v_stored_count <> pg_catalog.jsonb_array_length(v_norm) then
    raise exception 'the stored entry does not balance' using errcode = 'NL013';
  end if;
  return v_id;
end $$;

-- ── row guards: defence in depth behind post_entry ───────────────────────────────────────
create function ledger.entries_before_insert() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_actor uuid := private.current_actor();
  v_period uuid;
  v_problem text;
begin
  if v_actor is null then
    raise exception 'posting needs an identified actor' using errcode = '42501';
  end if;
  new.posted_by := v_actor;
  new.posted_at := now();
  new.txid := pg_catalog.pg_current_xact_id();
  select lp.period_id, lp.problem into v_period, v_problem from ledger.lock_period_for_posting(new.corporation_id, new.entry_date) lp;
  perform ledger.raise_period_problem(v_problem, new.entry_date);
  if v_period is distinct from new.fiscal_period_id then
    raise exception 'the entry date is not inside its fiscal period' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger journal_entries_before_insert before insert on ledger.journal_entries
  for each row execute function ledger.entries_before_insert();

create function ledger.lines_before_insert() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_entry ledger.journal_entries;
  v_account ledger.accounts;
begin
  select * into v_entry from ledger.journal_entries e where e.corporation_id = new.corporation_id and e.id = new.journal_entry_id;
  if not found or v_entry.txid <> pg_catalog.pg_current_xact_id() then
    raise exception 'lines can only be added by the transaction that posted their entry' using errcode = '42501';
  end if;
  select * into v_account from ledger.accounts a where a.corporation_id = new.corporation_id and a.id = new.account_id;
  if not v_account.is_active then
    raise exception 'account % % is not active', v_account.code, v_account.name using errcode = '22023';
  end if;
  if not v_account.allow_manual_posting and not exists (
       select 1 from ledger.posting_sources s where s.source_type = v_entry.source_type and s.may_post_restricted) then
    raise exception 'account % % only accepts postings from its own workflow', v_account.code, v_account.name using errcode = '42501';
  end if;
  if v_account.system_key like 'shareholder\_loan:%' and new.shareholder_id is null then
    raise exception 'every line on a shareholder loan account must name the shareholder' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger journal_lines_before_insert before insert on ledger.journal_lines
  for each row execute function ledger.lines_before_insert();

-- One evaluation per entry at COMMIT (Fable R2 L4), after all its lines exist. SECURITY DEFINER because a deferred
-- trigger fires at COMMIT as the SESSION role (service_role here), which has no access to schema ledger: found by the
-- Node concurrency test, which commits for real (a single-transaction pgTAP file never reaches COMMIT).
create function ledger.assert_entry_balanced() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_debit numeric; v_credit numeric; v_count integer;
begin
  select sum(l.debit), sum(l.credit), count(*) into v_debit, v_credit, v_count
    from ledger.journal_lines l where l.corporation_id = new.corporation_id and l.journal_entry_id = new.id;
  if v_count < 2 or v_debit is distinct from v_credit then
    raise exception 'journal entry % is not balanced (% debit, % credit, % lines)', new.id, v_debit, v_credit, v_count
      using errcode = 'NL013';
  end if;
  return null;
end $$;
create constraint trigger journal_entries_balanced after insert on ledger.journal_entries
  deferrable initially deferred for each row execute function ledger.assert_entry_balanced();

-- ── period guard for dated source tables (invoices, expenses, time, ...) ─────────────────
-- Usage on a source table:
--   create trigger <t>_period_guard before insert or update on <t>
--     for each row execute function private.guard_period_locked('issue_date', 'issue_date', 'subtotal', 'client_id', 'status');
-- tg_argv[0] is the governing date column; every argument (including the first) is a user-editable business column.
-- A change to any of them is refused when the old or the new date lies in a locked period or closed fiscal year, for every
-- role. Changes to other columns (change_seq, updated_at, link-table bumps, workflow status moves not listed) pass. The
-- trigger takes the same FOR SHARE period lock as post_entry (Fable R4 M3). Dates with no period are not locked.
create function private.guard_period_locked() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_new jsonb := to_jsonb(new);
  v_old jsonb;
  v_col text;
  v_changed boolean := false;
  v_corp uuid := (to_jsonb(new) ->> 'corporation_id')::uuid;
  v_date date;
  v_old_date date;
  v_problem text;
begin
  if tg_nargs < 1 then
    raise exception 'guard_period_locked needs the governing date column' using errcode = '22023';
  end if;
  if tg_op = 'DELETE' then
    -- a BEFORE DELETE trigger that returned NEW (null) would silently skip the delete: check the old date, return OLD
    v_old := to_jsonb(old);
    v_old_date := nullif(v_old ->> tg_argv[0], '')::date;
    v_corp := (v_old ->> 'corporation_id')::uuid;
    if v_old_date is not null then
      select lp.problem into v_problem from ledger.lock_period_for_posting(v_corp, v_old_date) lp;
      if v_problem <> 'none' then
        perform ledger.raise_period_problem(v_problem, v_old_date);
      end if;
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' then
    v_old := to_jsonb(old);
    foreach v_col in array tg_argv loop
      if v_new -> v_col is distinct from v_old -> v_col then
        v_changed := true;
        exit;
      end if;
    end loop;
    if not v_changed then
      return new;
    end if;
    v_old_date := nullif(v_old ->> tg_argv[0], '')::date;
  end if;
  v_date := nullif(v_new ->> tg_argv[0], '')::date;
  if v_date is not null then
    select lp.problem into v_problem from ledger.lock_period_for_posting(v_corp, v_date) lp;
    if v_problem <> 'none' then
      perform ledger.raise_period_problem(v_problem, v_date);
    end if;
  end if;
  if v_old_date is not null and v_old_date is distinct from v_date then
    select lp.problem into v_problem from ledger.lock_period_for_posting(v_corp, v_old_date) lp;
    if v_problem <> 'none' then
      perform ledger.raise_period_problem(v_problem, v_old_date);
    end if;
  end if;
  return new;
end $$;

-- ── fiscal years and periods ─────────────────────────────────────────────────────────────
create function ledger.make_year_end(p_year integer, p_month integer, p_day integer) returns date
language sql immutable set search_path = '' as $$
  select pg_catalog.make_date(p_year, p_month, least(p_day,
    extract(day from (pg_catalog.make_date(p_year, p_month, 1) + interval '1 month' - interval '1 day'))::integer))
$$;

create function ledger.year_end_on_or_after(p_date date, p_month integer, p_day integer) returns date
language plpgsql immutable set search_path = '' as $$
declare v date := ledger.make_year_end(extract(year from p_date)::integer, p_month, p_day);
begin
  if v < p_date then
    v := ledger.make_year_end(extract(year from p_date)::integer + 1, p_month, p_day);
  end if;
  return v;
end $$;

-- One fiscal year and its calendar-month periods (clipped to the year, so a short first year or a year end that is not a
-- month end gives partial first/last periods). The year must touch an existing one (no gaps); overlaps hit the EXCLUDE.
create function ledger.generate_fiscal_year(p_corporation uuid, p_workspace uuid, p_start date, p_end date) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_year uuid := gen_random_uuid();
  v_month date;
begin
  if p_end < p_start or p_end - p_start > 370 then
    raise exception 'a fiscal year runs from one day to at most 53 weeks' using errcode = '22023';
  end if;
  if exists (select 1 from ledger.fiscal_years fy where fy.corporation_id = p_corporation)
     and not exists (select 1 from ledger.fiscal_years fy where fy.corporation_id = p_corporation
                     and (fy.end_date = p_start - 1 or fy.start_date = p_end + 1)) then
    raise exception 'a new fiscal year must start the day after an existing one ends, or end the day before one starts'
      using errcode = '22023';
  end if;
  insert into ledger.fiscal_years (id, workspace_id, corporation_id, start_date, end_date)
    values (v_year, p_workspace, p_corporation, p_start, p_end);
  v_month := pg_catalog.date_trunc('month', p_start)::date;
  while v_month <= p_end loop
    insert into ledger.fiscal_periods (workspace_id, corporation_id, fiscal_year_id, period_start, period_end)
    values (p_workspace, p_corporation, v_year, greatest(p_start, v_month),
            least(p_end, (v_month + interval '1 month' - interval '1 day')::date));
    v_month := (v_month + interval '1 month')::date;
  end loop;
  return v_year;
end $$;

-- ── the default chart (system accounts from ACCOUNTING-MODEL §2; GIFI stays empty until verified) ──
-- Per-record accounts (bank:<id>, card:<id>, shareholder_loan:<id>, category accounts) are created with their records.
create function ledger.seed_default_chart(p_corporation uuid, p_workspace uuid) returns integer
language plpgsql set search_path = '' as $$
declare v_n integer;
begin
  insert into ledger.accounts (workspace_id, corporation_id, code, name, account_type, is_contra, is_system, system_key, allow_manual_posting)
  select p_workspace, p_corporation, d.code, d.name, d.account_type, d.is_contra, true, d.system_key, d.manual
  from (values
    ('1100', 'Accounts receivable',                 'asset',     false, 'ar',                      false),
    ('1210', 'GST/HST input tax credits receivable','asset',     false, 'itc_receivable',          false),
    ('1230', 'Corporate tax instalments',           'asset',     false, 'corp_tax_instalments',    true),
    ('1500', 'Capital assets at cost',              'asset',     false, 'capital_assets',          true),
    ('1590', 'Accumulated amortization',            'asset',     true,  'accumulated_amortization',true),
    ('2100', 'Accounts payable',                    'liability', false, 'ap',                      false),
    ('2120', 'Accrued liabilities',                 'liability', false, 'accrued_liabilities',     true),
    ('2150', 'Unapplied customer receipts',         'liability', false, 'unapplied_receipts',      false),
    ('2160', 'Customer credits',                    'liability', false, 'customer_credits',        false),
    ('2200', 'Employee reimbursements payable',     'liability', false, 'employee_reimb_payable',  true),
    ('2310', 'GST/HST collected on sales',          'liability', false, 'gst_collected',           false),
    ('2320', 'GST/HST payable to CRA',              'liability', false, 'gst_net_payable',         false),
    ('2330', 'Corporate income tax payable',        'liability', false, 'corp_tax_payable',        true),
    ('2410', 'Payroll source deductions payable',   'liability', false, 'payroll_deductions',      false),
    ('2420', 'Employer CPP/EI payable',             'liability', false, 'employer_contrib_payable',false),
    ('2430', 'Net pay payable',                     'liability', false, 'net_pay_payable',         false),
    ('2500', 'Dividends payable',                   'liability', false, 'dividends_payable',       false),
    ('2600', 'Shareholder loans (header)',          'liability', false, 'shareholder_loan_parent', false),
    ('2700', 'Loans payable',                       'liability', false, 'loans_payable',           true),
    ('3100', 'Share capital',                       'equity',    false, 'share_capital',           true),
    ('3600', 'Retained earnings',                   'equity',    false, 'retained_earnings',       true),
    ('3700', 'Dividends declared',                  'equity',    false, 'dividends_declared',      false),
    ('3900', 'Opening balance equity',              'equity',    false, 'opening_balance_equity',  true),
    ('4000', 'Professional and contract revenue',   'revenue',   false, 'revenue_services',        true),
    ('4800', 'Other income',                        'revenue',   false, 'other_income',            true),
    ('4810', 'GST/HST Quick Method retained difference','revenue',false,'quick_method_income',     false),
    ('4850', 'Realized foreign exchange gain',      'revenue',   false, 'fx_gain',                 true),
    ('6100', 'Salaries and wages',                  'expense',   false, 'salaries',                true),
    ('6110', 'Employer CPP',                        'expense',   false, 'employer_cpp',            true),
    ('6120', 'Employer EI',                         'expense',   false, 'employer_ei',             true),
    ('6130', 'Employer benefits',                   'expense',   false, 'employer_benefits',       true),
    ('6150', 'Vehicle allowance',                   'expense',   false, 'vehicle_allowance',       true),
    ('6700', 'Bad debts',                           'expense',   false, 'bad_debt',                true),
    ('6850', 'Realized foreign exchange loss',      'expense',   false, 'fx_loss',                 true),
    ('6860', 'Loan interest',                       'expense',   false, 'loan_interest',           true),
    ('6950', 'Amortization expense',                'expense',   false, 'amortization_expense',    true),
    ('6980', 'Personal-use benefit review',         'expense',   false, 'benefit_review',          true),
    ('7900', 'Income tax expense',                  'expense',   false, 'income_tax_expense',      true)
  ) as d (code, name, account_type, is_contra, system_key, manual)
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Idempotent: a corporation that already has accounts or years keeps them.
create function ledger.provision_corporation(
  p_corporation uuid, p_workspace uuid, p_fy_month integer, p_fy_day integer, p_timezone text, p_incorporation_date date
) returns void language plpgsql set search_path = '' as $$
declare
  v_today date := (pg_catalog.now() at time zone coalesce(p_timezone, 'America/Toronto'))::date;
  v_end1 date := ledger.year_end_on_or_after(v_today, p_fy_month, p_fy_day);
  v_start1 date;
  v_accounts integer := 0;
begin
  if not exists (select 1 from ledger.accounts a where a.corporation_id = p_corporation) then
    v_accounts := ledger.seed_default_chart(p_corporation, p_workspace);   -- not audited: provisioning is system bookkeeping
  end if;
  if not exists (select 1 from ledger.fiscal_years fy where fy.corporation_id = p_corporation) then
    v_start1 := ledger.make_year_end(extract(year from v_end1)::integer - 1, p_fy_month, p_fy_day) + 1;
    if p_incorporation_date is not null and p_incorporation_date > v_start1 and p_incorporation_date <= v_end1 then
      v_start1 := p_incorporation_date;   -- a short first year
    end if;
    perform ledger.generate_fiscal_year(p_corporation, p_workspace, v_start1, v_end1);
    perform ledger.generate_fiscal_year(p_corporation, p_workspace, v_end1 + 1,
      ledger.make_year_end(extract(year from v_end1)::integer + 1, p_fy_month, p_fy_day));
  end if;
end $$;

create function ledger.provision_corporation_trigger() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform ledger.provision_corporation(new.id, new.workspace_id, new.fiscal_year_end_month::integer,
    new.fiscal_year_end_day::integer, new.timezone, new.incorporation_date);
  return null;
end $$;
create trigger corporations_provision_ledger after insert on public.corporations
  for each row execute function ledger.provision_corporation_trigger();

-- ── closing entry (R18): computed from the ledger inside the lock, verified by the registry ──
-- Closes every revenue and expense account and dividends_declared for the fiscal year to retained earnings.
create function ledger.closing_lines(p_corporation uuid, p_year uuid) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_year ledger.fiscal_years;
  v_re uuid;
  v_out jsonb := '[]'::jsonb;
  r record;
  v_n integer := 0;
  v_debit numeric(19,2) := 0;
  v_credit numeric(19,2) := 0;
begin
  select * into v_year from ledger.fiscal_years fy where fy.corporation_id = p_corporation and fy.id = p_year;
  if not found then
    raise exception 'fiscal year not found' using errcode = 'P0002';
  end if;
  select a.id into v_re from ledger.accounts a where a.corporation_id = p_corporation and a.system_key = 'retained_earnings';
  if v_re is null then
    raise exception 'the retained earnings account is missing' using errcode = '22023';
  end if;
  for r in
    select a.id as account_id, sum(l.debit) - sum(l.credit) as net
    from ledger.journal_lines l
    join ledger.accounts a on a.corporation_id = l.corporation_id and a.id = l.account_id
    where l.corporation_id = p_corporation and l.entry_date between v_year.start_date and v_year.end_date
      and (a.account_type in ('revenue', 'expense') or a.system_key = 'dividends_declared')
    group by a.id, a.code
    having sum(l.debit) <> sum(l.credit)
    order by a.code
  loop
    v_n := v_n + 1;
    if r.net > 0 then   -- debit balance: credit it
      v_out := v_out || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'account_id', r.account_id, 'debit', 0, 'credit', r.net::numeric(19,2), 'memo', 'Year-end close'));
      v_credit := v_credit + r.net;
    else
      v_out := v_out || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'account_id', r.account_id, 'debit', (-r.net)::numeric(19,2), 'credit', 0, 'memo', 'Year-end close'));
      v_debit := v_debit + (-r.net);
    end if;
  end loop;
  if v_n = 0 then
    return v_out;
  end if;
  if v_debit > v_credit then
    v_out := v_out || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'account_id', v_re, 'debit', 0, 'credit', (v_debit - v_credit)::numeric(19,2), 'memo', 'Year-end close to retained earnings'));
  elsif v_credit > v_debit then
    v_out := v_out || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'account_id', v_re, 'debit', (v_credit - v_debit)::numeric(19,2), 'credit', 0, 'memo', 'Year-end close to retained earnings'));
  end if;
  return v_out;
end $$;

create function ledger.verify_fiscal_year_closing(
  p_corporation uuid, p_source_id uuid, p_event text, p_entry_date date, p_kind text, p_lines jsonb
) returns void language plpgsql set search_path = '' as $$
declare
  v_closing ledger.fiscal_year_closings;
  v_year ledger.fiscal_years;
  v_expected jsonb;
begin
  select * into v_closing from ledger.fiscal_year_closings c where c.corporation_id = p_corporation and c.id = p_source_id;
  if not found then
    raise exception 'the closing record does not exist in this corporation' using errcode = '22023';
  end if;
  select * into v_year from ledger.fiscal_years fy where fy.corporation_id = p_corporation and fy.id = v_closing.fiscal_year_id;
  if p_entry_date <> v_year.end_date then
    raise exception 'a closing or reopening entry is dated at the fiscal year end' using errcode = '22023';
  end if;
  if p_event = 'close' and v_closing.action = 'close' and p_kind = 'closing' then
    v_expected := ledger.closing_lines(p_corporation, v_year.id);
    if exists (
      (select x.account_id, x.debit, x.credit from pg_catalog.jsonb_to_recordset(v_expected) as x (account_id uuid, debit numeric, credit numeric)
       except all
       select y.account_id, y.debit, y.credit from pg_catalog.jsonb_to_recordset(p_lines) as y (account_id uuid, debit numeric, credit numeric))
      union all
      (select y.account_id, y.debit, y.credit from pg_catalog.jsonb_to_recordset(p_lines) as y (account_id uuid, debit numeric, credit numeric)
       except all
       select x.account_id, x.debit, x.credit from pg_catalog.jsonb_to_recordset(v_expected) as x (account_id uuid, debit numeric, credit numeric))) then
      raise exception 'the closing entry does not match the year''s revenue, expense and dividend balances' using errcode = 'NL013';
    end if;
  elsif p_event = 'reopen' and v_closing.action = 'reopen' and p_kind = 'reversal' then
    null;   -- mirror of the closing entry is enforced by post_entry's reversal check
  else
    raise exception 'closing record, event and kind do not agree' using errcode = '22023';
  end if;
end $$;

-- Registered here because close_fiscal_year needs it; the registry is otherwise filled by the phases that add sources.
insert into ledger.posting_sources (source_type, description, verifier, allowed_kinds, may_post_restricted) values
  ('fiscal_year_closing', 'Year-end closing entry (R18) and its reversal on reopening',
   'ledger.verify_fiscal_year_closing(uuid, uuid, text, date, text, jsonb)'::regprocedure, array['closing', 'reversal'], true);

-- Trial balance snapshot stored with every lock event: movement inside the period and cumulative balances at its end.
create function ledger.period_snapshot(p_corporation uuid, p_period uuid) returns jsonb
language plpgsql set search_path = '' as $$
declare v_p ledger.fiscal_periods;
begin
  select * into v_p from ledger.fiscal_periods fp where fp.corporation_id = p_corporation and fp.id = p_period;
  return (
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'account_id', t.account_id, 'code', t.code, 'system_key', t.system_key,
             'movement_debit', t.m_debit, 'movement_credit', t.m_credit,
             'cumulative_debit', t.c_debit, 'cumulative_credit', t.c_credit) order by t.code), '[]'::jsonb)
    from (
      select a.id as account_id, a.code, a.system_key,
             coalesce(sum(l.debit) filter (where l.entry_date >= v_p.period_start), 0) as m_debit,
             coalesce(sum(l.credit) filter (where l.entry_date >= v_p.period_start), 0) as m_credit,
             coalesce(sum(l.debit), 0) as c_debit, coalesce(sum(l.credit), 0) as c_credit
      from ledger.accounts a
      join ledger.journal_lines l on l.corporation_id = a.corporation_id and l.account_id = a.id
       and l.entry_date <= v_p.period_end
      where a.corporation_id = p_corporation
      group by a.id, a.code, a.system_key
    ) t);
end $$;

-- ── ownership: nl_workflow owns everything it runs ───────────────────────────────────────
do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where (n.nspname = 'ledger' or p.oid = 'private.guard_period_locked()'::regprocedure)
             and pg_get_userbyid(p.proowner) = 'postgres' loop
    execute format('alter function %s owner to nl_workflow', r.sig);
  end loop;
end $$;

-- The migration role (postgres) must be able to create the period-guard trigger on source tables in later migrations, which
-- needs EXECUTE on the trigger function. The grant is made BY the owner: after an ownership change the old owner's own
-- entry is merged into the new owner's, so a grant made before it would be lost.
set role nl_workflow;
grant execute on function private.guard_period_locked() to postgres;
reset role;

-- Backfill for corporations that exist before this migration (a no-op on a fresh database).
do $$
declare
  v_rows jsonb := (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'ws', c.workspace_id,
                     'm', c.fiscal_year_end_month, 'd', c.fiscal_year_end_day, 'tz', c.timezone, 'inc', c.incorporation_date)),
                     '[]'::jsonb) from public.corporations c);
  r jsonb;
begin
  set local role nl_workflow;
  for r in select e from jsonb_array_elements(v_rows) e loop
    perform ledger.provision_corporation((r ->> 'id')::uuid, (r ->> 'ws')::uuid, (r ->> 'm')::integer, (r ->> 'd')::integer,
      r ->> 'tz', (r ->> 'inc')::date);
  end loop;
  reset role;
end $$;

revoke create on schema ledger, private from nl_workflow;
