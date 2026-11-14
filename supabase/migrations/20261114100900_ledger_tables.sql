-- Phase 2b / 1 of 3: the ledger schema (tables, constraints, immutability, RLS, grants).
-- Design: docs/financial-model/ACCOUNTING-MODEL.md §4, §5; docs/database/SCHEMA.md §6; DECISIONS D-64 to D-72.
--
-- Rules for this schema (CLAUDE.md §7):
--  * `ledger` is NOT exposed through the Data API (`[api] schemas` stays `public, workflow`).
--  * No API role holds INSERT/UPDATE/DELETE/TRUNCATE on any ledger table. Rows are written only by functions
--    owned by the NOLOGIN role `nl_workflow`, and every ledger table carries a guard that tests
--    `current_user = 'nl_workflow'` (D-52). `authenticated` may SELECT through RLS.
--  * Posted rows are immutable: journal entries, lines, lock events and closing records have BEFORE
--    UPDATE / DELETE / TRUNCATE triggers that raise for every role, including nl_workflow.
--  * Keys are partition-ready: ledger primary keys and uniques lead with corporation_id.
--
-- SQLSTATEs raised by the ledger (documented in docs/security/RLS-POLICIES.md §8):
--   NL010 period locked · NL011 fiscal year closed · NL012 no fiscal period for the date · NL013 entry not balanced
--   22023 invalid input · 23505 duplicate / conflicting idempotency key · 42501 not allowed · P0002 not found.

create extension if not exists btree_gist with schema extensions;
create schema if not exists ledger;
grant create on schema ledger, private to nl_workflow;   -- temporary; revoked at the end of this migration

revoke all on schema ledger from public, anon, authenticated, service_role;
grant usage on schema ledger to authenticated, nl_workflow;   -- authenticated: so policies and security_invoker views evaluate
grant execute on function private.current_user_id() to nl_workflow;

-- ── The actor of a write (Fable R1 H1). Users act as the verified subject; the server acts on behalf of a user it has
-- authenticated, announced by a workflow function through a transaction-local setting. The setting is attribution only:
-- authorization never reads it (every workflow function re-verifies the actor in SQL, and the guards test current_user).
create function private.current_actor() returns uuid
language sql stable set search_path = '' as $$
  select coalesce(private.current_user_id(), nullif(pg_catalog.current_setting('app.actor_id', true), '')::uuid)
$$;

-- ── accounts ─────────────────────────────────────────────────────────────────────────────
create table ledger.accounts (
  id                   uuid not null default gen_random_uuid(),
  workspace_id         uuid not null,
  corporation_id       uuid not null,
  code                 text not null check (code ~ '^[0-9]{4,6}$'),
  name                 text not null check (char_length(btrim(name)) between 1 and 120),
  account_type         text not null check (account_type in ('asset', 'liability', 'equity', 'revenue', 'expense')),
  is_contra            boolean not null default false,
  normal_side          text generated always as (
                         case when ((account_type in ('asset', 'expense')) <> is_contra) then 'debit' else 'credit' end) stored,
  parent_id            uuid,
  -- GIFI codes stay empty until each is verified against the CRA code list (Phase 4; ACCOUNTING-MODEL §2).
  gifi_code            text check (gifi_code is null or gifi_code ~ '^[0-9]{4}$'),
  gifi_code_when_credit text check (gifi_code_when_credit is null or gifi_code_when_credit ~ '^[0-9]{4}$'),
  gifi_code_when_debit  text check (gifi_code_when_debit is null or gifi_code_when_debit ~ '^[0-9]{4}$'),
  is_system            boolean not null default false,
  system_key           text check (system_key ~ '^[a-z_]+(:[0-9a-f-]{36})?$'),
  allow_manual_posting boolean not null default true,
  is_active            boolean not null default true,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  primary key (corporation_id, id),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, parent_id) references ledger.accounts (corporation_id, id),
  unique (corporation_id, code),
  check (is_system = (system_key is not null))
);
create unique index accounts_system_key_idx on ledger.accounts (corporation_id, system_key) where system_key is not null;

-- ── fiscal years and periods ─────────────────────────────────────────────────────────────
create table ledger.fiscal_years (
  id             uuid not null default gen_random_uuid(),
  workspace_id   uuid not null,
  corporation_id uuid not null,
  start_date     date not null,
  end_date       date not null,
  status         text not null default 'open' check (status in ('open', 'closed')),
  closing_entry_id uuid,
  closed_by      uuid,
  closed_at      timestamptz,
  created_at     timestamptz not null default now(),
  primary key (corporation_id, id),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  -- up to 53 weeks (371 days inclusive): the Income Tax Act's limit for a taxation year as recalled, NOT yet verified (LEDGER-LIMITATIONS)
  check (end_date >= start_date and end_date - start_date <= 370),
  check ((status = 'closed') = (closed_by is not null and closed_at is not null)),
  check (status = 'closed' or closing_entry_id is null),
  exclude using gist (corporation_id with =, daterange(start_date, end_date, '[]') with &&)
);

create table ledger.fiscal_periods (
  id             uuid not null default gen_random_uuid(),
  workspace_id   uuid not null,
  corporation_id uuid not null,
  fiscal_year_id uuid not null,
  period_start   date not null,
  period_end     date not null,
  status         text not null default 'open' check (status in ('open', 'locked')),
  lock_source    text check (lock_source in ('gst_hst_filed', 'manual', 'year_close')),
  locked_by      uuid,
  locked_at      timestamptz,
  lock_reason    text check (lock_reason is null or char_length(lock_reason) <= 500),
  created_at     timestamptz not null default now(),
  primary key (corporation_id, id),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, fiscal_year_id) references ledger.fiscal_years (corporation_id, id),
  check (period_end >= period_start),
  check ((status = 'locked') = (lock_source is not null and locked_by is not null and locked_at is not null)),
  check (status = 'locked' or lock_reason is null),
  exclude using gist (corporation_id with =, daterange(period_start, period_end, '[]') with &&)
);
create index fiscal_periods_year_idx on ledger.fiscal_periods (corporation_id, fiscal_year_id, period_start);

-- ── lock history: append-only, one row per lock, unlock or relock, with a trial-balance snapshot (Fable R4 M1) ──
create table ledger.period_lock_events (
  id             uuid not null default gen_random_uuid(),
  workspace_id   uuid not null,
  corporation_id uuid not null,
  fiscal_period_id uuid not null,
  action         text not null check (action in ('lock', 'unlock', 'relock')),
  actor_user_id  uuid not null,
  reason         text check (reason is null or char_length(reason) <= 500),
  source         text not null check (source in ('gst_hst_filed', 'manual', 'year_close')),
  occurred_at    timestamptz not null default clock_timestamp(),   -- not now(): one transaction can write several events
  -- Movement inside the period and cumulative balances at the period end, per account, computed AFTER the period row
  -- lock was obtained so that it includes every post that finished before the lock.
  trial_balance  jsonb not null,
  total_debit    numeric(19,2) not null,
  total_credit   numeric(19,2) not null,
  primary key (corporation_id, id),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, fiscal_period_id) references ledger.fiscal_periods (corporation_id, id),
  check (action <> 'unlock' or char_length(btrim(coalesce(reason, ''))) >= 5)
);
create index period_lock_events_period_idx on ledger.period_lock_events (corporation_id, fiscal_period_id, occurred_at);

-- ── one row per close or reopen: each is its own posting source, so re-closing a reopened year has a new key ──
create table ledger.fiscal_year_closings (
  id                uuid not null default gen_random_uuid(),
  workspace_id      uuid not null,
  corporation_id    uuid not null,
  fiscal_year_id    uuid not null,
  action            text not null check (action in ('close', 'reopen')),
  client_request_id uuid not null,
  reason            text check (reason is null or char_length(reason) <= 500),
  created_by        uuid not null,
  created_at        timestamptz not null default now(),
  primary key (corporation_id, id),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, fiscal_year_id) references ledger.fiscal_years (corporation_id, id),
  unique (corporation_id, client_request_id),
  check (action <> 'reopen' or char_length(btrim(coalesce(reason, ''))) >= 5)
);
create index fiscal_year_closings_year_idx on ledger.fiscal_year_closings (corporation_id, fiscal_year_id, created_at);

-- ── journal entries and lines ────────────────────────────────────────────────────────────
create table ledger.journal_entries (
  id               uuid not null default gen_random_uuid(),
  workspace_id     uuid not null,
  corporation_id   uuid not null,
  entry_date       date not null,
  description      text check (description is null or char_length(description) <= 500),
  source_type      text not null check (source_type ~ '^[a-z_]{1,60}$'),
  source_id        uuid not null,
  source_event     text not null check (source_event ~ '^[a-z_]{1,60}$'),
  idempotency_key  text not null check (char_length(idempotency_key) <= 200),
  payload_hash     bytea not null check (octet_length(payload_hash) = 32),
  kind             text not null check (kind in ('standard', 'reversal', 'adjustment', 'closing', 'opening')),
  reverses_entry_id uuid,
  fiscal_period_id uuid not null,
  rule_code        text check (rule_code is null or char_length(rule_code) <= 60),
  rule_version     integer check (rule_version is null or rule_version >= 1),
  posted_by        uuid not null,
  posted_at        timestamptz not null default now(),
  -- The top-level transaction that posted the entry: lines may only be added by that same transaction.
  txid             xid8 not null default pg_current_xact_id(),
  primary key (corporation_id, id),
  unique (corporation_id, id, entry_date),
  unique (corporation_id, idempotency_key),
  unique (corporation_id, source_type, source_id, source_event),
  unique (corporation_id, reverses_entry_id),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, fiscal_period_id) references ledger.fiscal_periods (corporation_id, id),
  foreign key (corporation_id, reverses_entry_id) references ledger.journal_entries (corporation_id, id),
  check ((kind = 'reversal') = (reverses_entry_id is not null)),
  check ((rule_code is null) = (rule_version is null))
);
create index journal_entries_date_idx on ledger.journal_entries (corporation_id, entry_date);
create index journal_entries_period_idx on ledger.journal_entries (corporation_id, fiscal_period_id);

alter table ledger.fiscal_years
  add foreign key (corporation_id, closing_entry_id) references ledger.journal_entries (corporation_id, id);

create table ledger.journal_lines (
  id               uuid not null default gen_random_uuid(),
  workspace_id     uuid not null,
  corporation_id   uuid not null,
  journal_entry_id uuid not null,
  line_no          integer not null check (line_no >= 1),
  entry_date       date not null,   -- denormalised for the account/date index; equality with the entry is a composite FK
  account_id       uuid not null,
  debit            numeric(19,2) not null default 0 check (debit >= 0),
  credit           numeric(19,2) not null default 0 check (credit >= 0),
  memo             text check (memo is null or char_length(memo) <= 500),
  currency         char(3) not null default 'CAD' check (currency ~ '^[A-Z]{3}$'),
  foreign_amount   numeric(19,2),
  exchange_rate    numeric(19,8) check (exchange_rate is null or exchange_rate > 0),
  -- Dimensions. The tables they point at (shareholders, GST/HST periods, ...) do not exist yet: plain columns now, the
  -- composite foreign keys are added by the migration that creates each table (docs/database/LEDGER-LIMITATIONS.md).
  shareholder_id   uuid,
  tax_code         text check (tax_code is null or char_length(tax_code) <= 40),
  gst_hst_period_id uuid,
  primary key (corporation_id, id),
  unique (corporation_id, journal_entry_id, line_no),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, journal_entry_id, entry_date)
    references ledger.journal_entries (corporation_id, id, entry_date),
  foreign key (corporation_id, account_id) references ledger.accounts (corporation_id, id),
  check ((debit = 0) <> (credit = 0)),
  check ((currency = 'CAD' and foreign_amount is null and exchange_rate is null)
      or (currency <> 'CAD' and foreign_amount is not null and exchange_rate is not null))
);
create index journal_lines_account_date_idx on ledger.journal_lines (corporation_id, account_id, entry_date) include (debit, credit);
create index journal_lines_shareholder_idx on ledger.journal_lines (corporation_id, shareholder_id) where shareholder_id is not null;

-- ── registry of posting sources: one row per source_type that may post, with its control-total verifier ──
-- Written by migrations only (no DML grant for anyone). A source type that is not here cannot post, except the
-- free-form 'manual' adjustment, which can never touch an account with allow_manual_posting = false.
create table ledger.posting_sources (
  source_type        text primary key check (source_type ~ '^[a-z_]{1,60}$' and source_type <> 'manual'),
  description        text not null,
  verifier           regprocedure not null,
  allowed_kinds      text[] not null check (cardinality(allowed_kinds) > 0
                       and allowed_kinds <@ array['standard', 'reversal', 'adjustment', 'closing', 'opening']),
  may_post_restricted boolean not null default false
);

-- ── immutability ─────────────────────────────────────────────────────────────────────────
create function ledger.block_mutation() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'ledger rows are immutable: post a reversal or an adjustment instead (% on %)', tg_op, tg_table_name
    using errcode = '42501';
end $$;

create trigger journal_entries_no_change before update or delete on ledger.journal_entries
  for each row execute function ledger.block_mutation();
create trigger journal_entries_no_truncate before truncate on ledger.journal_entries
  for each statement execute function ledger.block_mutation();
create trigger journal_lines_no_change before update or delete on ledger.journal_lines
  for each row execute function ledger.block_mutation();
create trigger journal_lines_no_truncate before truncate on ledger.journal_lines
  for each statement execute function ledger.block_mutation();
create trigger period_lock_events_no_change before update or delete on ledger.period_lock_events
  for each row execute function ledger.block_mutation();
create trigger period_lock_events_no_truncate before truncate on ledger.period_lock_events
  for each statement execute function ledger.block_mutation();
create trigger fiscal_year_closings_no_change before update or delete on ledger.fiscal_year_closings
  for each row execute function ledger.block_mutation();
create trigger fiscal_year_closings_no_truncate before truncate on ledger.fiscal_year_closings
  for each statement execute function ledger.block_mutation();

-- Truncate guard for the structural tables too (deletes of years and periods are impossible: no grant, guard below).
create function ledger.block_truncate() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'ledger tables cannot be truncated' using errcode = '42501';
end $$;
create trigger accounts_no_truncate before truncate on ledger.accounts for each statement execute function ledger.block_truncate();
create trigger fiscal_years_no_truncate before truncate on ledger.fiscal_years for each statement execute function ledger.block_truncate();
create trigger fiscal_periods_no_truncate before truncate on ledger.fiscal_periods for each statement execute function ledger.block_truncate();
create trigger posting_sources_no_truncate before truncate on ledger.posting_sources for each statement execute function ledger.block_truncate();

-- ── write identity: only nl_workflow functions may write (D-52); same guard as the Data API pattern ──
create trigger accounts_guard before insert or update or delete on ledger.accounts
  for each row execute function private.guard_workflow_only();
create trigger fiscal_years_guard before insert or update or delete on ledger.fiscal_years
  for each row execute function private.guard_workflow_only();
create trigger fiscal_periods_guard before insert or update or delete on ledger.fiscal_periods
  for each row execute function private.guard_workflow_only();
create trigger journal_entries_guard before insert on ledger.journal_entries
  for each row execute function private.guard_workflow_only();
create trigger journal_lines_guard before insert on ledger.journal_lines
  for each row execute function private.guard_workflow_only();
create trigger period_lock_events_guard before insert on ledger.period_lock_events
  for each row execute function private.guard_workflow_only();
create trigger fiscal_year_closings_guard before insert on ledger.fiscal_year_closings
  for each row execute function private.guard_workflow_only();

-- Accounts: identity columns never change; system accounts are never deleted (a used account cannot be deleted at all:
-- the foreign key from journal_lines restricts it).
create function ledger.accounts_protect() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.is_system then
      raise exception 'system accounts cannot be deleted' using errcode = '42501';
    end if;
    return old;
  end if;
  if new.id is distinct from old.id or new.corporation_id is distinct from old.corporation_id
     or new.workspace_id is distinct from old.workspace_id or new.account_type is distinct from old.account_type
     or new.is_contra is distinct from old.is_contra or new.is_system is distinct from old.is_system
     or new.system_key is distinct from old.system_key then
    raise exception 'an account''s identity, type and system key cannot be changed' using errcode = '42501';
  end if;
  if old.is_system and new.is_active = false and exists (
       select 1 from ledger.journal_lines l where l.corporation_id = old.corporation_id and l.account_id = old.id) then
    raise exception 'a system account that has postings cannot be deactivated' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger accounts_protect before update or delete on ledger.accounts
  for each row execute function ledger.accounts_protect();

-- ── RLS ──────────────────────────────────────────────────────────────────────────────────
alter table ledger.accounts            enable row level security;
alter table ledger.fiscal_years        enable row level security;
alter table ledger.fiscal_periods      enable row level security;
alter table ledger.period_lock_events  enable row level security;
alter table ledger.fiscal_year_closings enable row level security;
alter table ledger.journal_entries     enable row level security;
alter table ledger.journal_lines       enable row level security;
alter table ledger.posting_sources     enable row level security;
alter table ledger.accounts            force row level security;
alter table ledger.fiscal_years        force row level security;
alter table ledger.fiscal_periods      force row level security;
alter table ledger.period_lock_events  force row level security;
alter table ledger.fiscal_year_closings force row level security;
alter table ledger.journal_entries     force row level security;
alter table ledger.journal_lines       force row level security;
alter table ledger.posting_sources     force row level security;

revoke all on ledger.accounts, ledger.fiscal_years, ledger.fiscal_periods, ledger.period_lock_events,
  ledger.fiscal_year_closings, ledger.journal_entries, ledger.journal_lines, ledger.posting_sources
  from public, anon, authenticated, service_role, nl_definer, nl_workflow;

-- Reads. The chart, years and periods are structure (every role that may read limited reports); raw lines, entries,
-- lock snapshots and closing records are financial detail (report.read: no Viewer). Recorded in LEDGER-LIMITATIONS.
grant select on ledger.accounts, ledger.fiscal_years, ledger.fiscal_periods,
  ledger.period_lock_events, ledger.fiscal_year_closings, ledger.journal_entries, ledger.journal_lines to authenticated;
create policy accounts_read on ledger.accounts for select to authenticated
  using (corporation_id = any (((select private.corporations_with('report.read_limited')))::uuid[]));
create policy fiscal_years_read on ledger.fiscal_years for select to authenticated
  using (corporation_id = any (((select private.corporations_with('report.read_limited')))::uuid[]));
create policy fiscal_periods_read on ledger.fiscal_periods for select to authenticated
  using (corporation_id = any (((select private.corporations_with('report.read_limited')))::uuid[]));
create policy period_lock_events_read on ledger.period_lock_events for select to authenticated
  using (corporation_id = any (((select private.corporations_with('report.read')))::uuid[]));
create policy fiscal_year_closings_read on ledger.fiscal_year_closings for select to authenticated
  using (corporation_id = any (((select private.corporations_with('report.read')))::uuid[]));
create policy journal_entries_read on ledger.journal_entries for select to authenticated
  using (corporation_id = any (((select private.corporations_with('report.read')))::uuid[]));
create policy journal_lines_read on ledger.journal_lines for select to authenticated
  using (corporation_id = any (((select private.corporations_with('report.read')))::uuid[]));

-- Writes: nl_workflow only, least privilege. Journal entries and lines can only be inserted (and read back).
grant select, insert on ledger.accounts, ledger.journal_entries, ledger.journal_lines, ledger.period_lock_events,
  ledger.fiscal_year_closings to nl_workflow;
grant select, insert, update (status, closing_entry_id, closed_by, closed_at) on ledger.fiscal_years to nl_workflow;
grant select, insert, update (status, lock_source, locked_by, locked_at, lock_reason) on ledger.fiscal_periods to nl_workflow;
grant select on ledger.posting_sources to nl_workflow;
create policy accounts_workflow on ledger.accounts for all to nl_workflow using (true) with check (true);
create policy fiscal_years_workflow on ledger.fiscal_years for all to nl_workflow using (true) with check (true);
create policy fiscal_periods_workflow on ledger.fiscal_periods for all to nl_workflow using (true) with check (true);
create policy period_lock_events_workflow on ledger.period_lock_events for all to nl_workflow using (true) with check (true);
create policy fiscal_year_closings_workflow on ledger.fiscal_year_closings for all to nl_workflow using (true) with check (true);
create policy journal_entries_workflow on ledger.journal_entries for all to nl_workflow using (true) with check (true);
create policy journal_lines_workflow on ledger.journal_lines for all to nl_workflow using (true) with check (true);
create policy posting_sources_workflow on ledger.posting_sources for select to nl_workflow using (true);
-- No policy for authenticated on posting_sources: the registry is invisible to API roles.

-- ── the trial balance: the only way reports will read lines (security_invoker: the caller's RLS applies) ──
create view ledger.trial_balance with (security_invoker = true) as
  select l.corporation_id, l.account_id, a.code, a.name, a.account_type, a.system_key,
         sum(l.debit) as debit, sum(l.credit) as credit, sum(l.debit) - sum(l.credit) as net
  from ledger.journal_lines l
  join ledger.accounts a on a.corporation_id = l.corporation_id and a.id = l.account_id
  group by l.corporation_id, l.account_id, a.code, a.name, a.account_type, a.system_key;
grant select on ledger.trial_balance to authenticated, nl_workflow;

insert into ref.table_classes (table_name, class) values
  ('ledger.accounts', 'workflow_only'), ('ledger.fiscal_years', 'workflow_only'), ('ledger.fiscal_periods', 'workflow_only'),
  ('ledger.period_lock_events', 'workflow_only'), ('ledger.fiscal_year_closings', 'workflow_only'),
  ('ledger.journal_entries', 'workflow_only'), ('ledger.journal_lines', 'workflow_only'),
  ('ledger.posting_sources', 'global_reference');

-- Every function created here belongs to nl_workflow (the identity the guards test).
do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'ledger' or p.oid = 'private.current_actor()'::regprocedure loop
    execute format('alter function %s owner to nl_workflow', r.sig);
  end loop;
end $$;
revoke create on schema ledger, private from nl_workflow;
