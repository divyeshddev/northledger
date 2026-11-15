-- Ledger EXPLAIN / timing evidence (DECISIONS D-51 deferred it to Phase 2b). LOCAL DEVELOPMENT DATABASE ONLY.
--
--   psql "postgresql://postgres:postgres@127.0.0.1:54422/postgres" -v corps=60 -v entries=20000 \
--     -v i_understand_this_loads_millions_of_undeletable_rows_into_a_throwaway_local_database=yes -f scripts/bench/ledger-explain.sql
--   pnpm exec supabase db reset      # afterwards: this script leaves millions of rows behind on purpose
--
-- It creates one workspace with `corps` corporations (the provisioning trigger builds each chart and calendar), bulk-loads
-- `entries` two-line entries per corporation as the migration role with triggers off (session_replication_role = replica:
-- the only way to load history at speed; the same capability is listed as a known limit in docs/database/LEDGER-LIMITATIONS.md),
-- vacuums, then runs the hot ledger queries as a real `authenticated` Owner (RLS on) and times the write path as the workflow role.
\set ON_ERROR_STOP on
-- Safety: this script switches triggers off and commits rows that can never be deleted. It refuses to run unless you pass
-- -v i_understand_this_loads_millions_of_undeletable_rows_into_a_throwaway_local_database=yes AND the database holds no
-- ledger rows that are not its own.
\if :{?i_understand_this_loads_millions_of_undeletable_rows_into_a_throwaway_local_database}
\else
  \echo 'refusing to run: see the header of scripts/bench/ledger-explain.sql'
  \quit
\endif
select (select count(*) from ledger.journal_entries e join public.corporations c on c.id = e.corporation_id
        where c.legal_name not like 'bench %') = 0 as safe \gset
\if :safe
\else
  \echo 'refusing to run: this database has ledger rows that are not benchmark rows. Use a freshly reset local database.'
  \quit
\endif
\if :{?corps}
\else
  \set corps 60
\endif
\if :{?entries}
\else
  \set entries 20000
\endif
select set_config('bench.corps', :'corps', false), set_config('bench.entries', :'entries', false) \gset

select count(*) = 0 as need_seed from public.corporations where legal_name like 'bench %' \gset
\if :need_seed
begin;
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'bench-owner@example.test', '',
        now(), '{"provider":"email","providers":["email"]}', '{"full_name":"Bench Owner"}', now(), now())
on conflict (id) do nothing;
insert into public.workspaces (id, name, slug) values ('00000000-0000-4000-8000-0000000000b2', 'Bench', 'bench-ledger') on conflict do nothing;
insert into public.workspace_entitlements (workspace_id) values ('00000000-0000-4000-8000-0000000000b2') on conflict do nothing;
insert into public.workspace_members (workspace_id, user_id, role, corporation_scope)
values ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000b1', 'owner', 'all') on conflict do nothing;
insert into public.corporations (workspace_id, legal_name, fiscal_year_end_month, fiscal_year_end_day)
select '00000000-0000-4000-8000-0000000000b2', 'bench ' || g, 12, 31 from generate_series(1, current_setting('bench.corps')::int) g;
commit;

\timing on
do $$
declare
  c record;
  v_owner uuid := '00000000-0000-4000-8000-0000000000b1';
  v_n int := current_setting('bench.entries')::int;
  v_year ledger.fiscal_years;
begin
  set local session_replication_role = replica;
  for c in select id, workspace_id from public.corporations where legal_name like 'bench %' order by legal_name loop
    select * into v_year from ledger.fiscal_years where corporation_id = c.id order by start_date limit 1;
    create temp table if not exists bench_ids (id uuid, g int, d date, pid uuid, a1 uuid, a2 uuid, amt numeric) on commit drop;
    truncate bench_ids;
    insert into bench_ids
      select gen_random_uuid(), g, d, p.id, accts[1 + g % 38], accts[1 + (g + 7) % 38], ((g % 1000) + 1)::numeric
      from (select g, (v_year.start_date + ((g::bigint * 7919) % (v_year.end_date - v_year.start_date + 1))::int) as d
            from generate_series(1, v_n) g) x
      cross join (select array_agg(id order by code) accts from ledger.accounts where corporation_id = c.id) a
      join ledger.fiscal_periods p on p.corporation_id = c.id and x.d between p.period_start and p.period_end;
    insert into ledger.journal_entries (id, workspace_id, corporation_id, entry_date, source_type, source_id, source_event,
        idempotency_key, payload_hash, kind, fiscal_period_id, posted_by)
      select id, c.workspace_id, c.id, d, 'bench', id, 'post', c.id::text || ':bench:' || id::text || ':post',
             sha256(convert_to(id::text, 'UTF8')), 'standard', pid, v_owner from bench_ids;
    insert into ledger.journal_lines (workspace_id, corporation_id, journal_entry_id, line_no, entry_date, account_id, debit, credit)
      select c.workspace_id, c.id, id, 1, d, a1, amt, 0 from bench_ids
      union all select c.workspace_id, c.id, id, 2, d, a2, 0, amt from bench_ids;
  end loop;
end $$;
\timing off
\endif

vacuum (analyze) ledger.journal_entries, ledger.journal_lines, ledger.accounts, ledger.fiscal_periods, ledger.fiscal_years;
select (select count(*) from ledger.journal_entries) as entries, (select count(*) from ledger.journal_lines) as lines,
       pg_size_pretty(pg_total_relation_size('ledger.journal_lines')) as lines_size,
       pg_size_pretty(pg_total_relation_size('ledger.journal_entries')) as entries_size;

select id as corp from public.corporations where legal_name = 'bench 1' \gset
select id as other_corp from public.corporations where legal_name = 'bench 2' \gset
select id as year from ledger.fiscal_years where corporation_id = :'corp' order by start_date limit 1 \gset
select id as acct from ledger.accounts where corporation_id = :'corp' and system_key = 'ar' \gset
select id as period from ledger.fiscal_periods where corporation_id = :'corp' order by period_start offset 5 limit 1 \gset
select start_date as y_start, end_date as y_end from ledger.fiscal_years where id = :'year' \gset

\echo '=== As an authenticated Owner of all bench corporations (RLS on) ==='
begin;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b1","role":"authenticated","aal":"aal1"}', true),
       set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b1', true);
set local role authenticated;

\echo '--- Q1: trial balance of one corporation for a fiscal year (date range, grouped by account)'
explain (analyze, buffers, costs off, summary on)
select account_id, sum(debit), sum(credit) from ledger.journal_lines
where corporation_id = :'corp' and entry_date between :'y_start' and :'y_end' group by account_id;

\echo '--- Q2: general ledger of one account, newest 100 lines in the year'
explain (analyze, buffers, costs off, summary on)
select entry_date, journal_entry_id, debit, credit from ledger.journal_lines
where corporation_id = :'corp' and account_id = :'acct' and entry_date between :'y_start' and :'y_end'
order by entry_date desc limit 100;

\echo '--- Q3: the trial balance view for one corporation (all time)'
explain (analyze, buffers, costs off, summary on)
select * from ledger.trial_balance where corporation_id = :'corp';

\echo '--- Q4: no corporation predicate at all (policy only): count of everything the Owner may read'
explain (analyze, buffers, costs off, summary on)
select count(*) from ledger.journal_lines;

\echo '--- Q5: a corporation id the caller does not have (a constant, NOT gen_random_uuid(): that is volatile and defeats the index): must be near-instant'
explain (analyze, buffers, costs off, summary on)
select count(*) from ledger.journal_lines where corporation_id = '00000000-0000-4000-8000-000000000999';

\echo '--- Q6: entries of one period (period close review)'
explain (analyze, buffers, costs off, summary on)
select id, entry_date, source_type from ledger.journal_entries where corporation_id = :'corp' and fiscal_period_id = :'period';
rollback;

\echo '=== Write path, as the workflow role (nl_workflow) ==='
\echo '--- W1: post_entry x 300 (average per call) against the loaded ledger'
begin;
select set_config('app.actor_id', '00000000-0000-4000-8000-0000000000b1', true), set_config('bench.corp', :'corp', true);
set local role nl_workflow;
do $$
declare
  t0 timestamptz; i int; v_corp uuid; v_id uuid; v_d date;
begin
  v_corp := current_setting('bench.corp')::uuid;
  select start_date + 40 into v_d from ledger.fiscal_years where corporation_id = v_corp order by start_date limit 1;
  t0 := clock_timestamp();
  for i in 1..300 loop
    v_id := gen_random_uuid();
    perform ledger.post_entry(v_corp, v_d, 'adjustment', 'manual', v_id, 'post', v_corp::text || ':manual:' || v_id::text || ':post',
      '[{"system_key":"share_capital","credit":10},{"system_key":"opening_balance_equity","debit":10}]'::jsonb);
  end loop;
  raise notice 'W1: 300 post_entry calls, % ms per call (including the deferred balance check at commit not yet run)',
    round((extract(epoch from clock_timestamp() - t0) * 1000 / 300)::numeric, 3);
end $$;
rollback;

\echo '--- W2: the lock snapshot (ledger.period_snapshot) for one period of a loaded corporation'
begin;
set local role nl_workflow;
explain (analyze, buffers, costs off, summary on) select ledger.period_snapshot(:'corp', :'period');
rollback;

\echo '--- W3: the closing computation (ledger.closing_lines) for a fiscal year of a loaded corporation'
begin;
set local role nl_workflow;
explain (analyze, buffers, costs off, summary on) select ledger.closing_lines(:'corp', :'year');
rollback;
