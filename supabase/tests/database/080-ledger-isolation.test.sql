-- Phase 2b: the ledger is tenant-isolated for every role, nobody can write to it directly, and the bypass paths that
-- API roles could reach are closed. Two workspaces, three corporations (tests.build_world); data posted through the
-- test-only example workflow, the same path production workflows take.
begin;
select plan(58);

select tests.build_world();
select tests.install_ledger_example();

-- a probe that reports the SQLSTATE of a statement run as a role ('ok' when it succeeded)
create function pg_temp.probe(p_role text, p_sql text) returns text language plpgsql as $$
begin
  execute format('set local role %I', p_role);
  begin
    execute p_sql;
    reset role;
    return 'ok';
  exception when others then
    reset role;
    return sqlstate;
  end;
end $$;

-- ── provisioning: every corporation starts with a chart, two fiscal years and tiling periods ────────────────────────
select is((select count(*)::int from ledger.accounts where corporation_id = tests.corp('A1') and is_system), 38, 'A1 has the 38 default system accounts');
select is((select count(*)::int from ledger.fiscal_years where corporation_id = tests.corp('B1')), 2, 'B1 has two fiscal years');
select is((select count(*)::int from ledger.fiscal_periods where corporation_id = tests.corp('A2')), 24, 'A2 has 24 monthly periods');
select ok((select (current_date between min(start_date) and max(end_date)) from ledger.fiscal_years where corporation_id = tests.corp('A1')),
  'the provisioned years cover today');
select is((select count(*)::int from ledger.fiscal_periods p join ledger.fiscal_years y on y.corporation_id = p.corporation_id and y.id = p.fiscal_year_id
           where p.corporation_id = tests.corp('A1') and p.period_start < y.start_date or p.period_end > y.end_date), 0,
  'no period sticks out of its fiscal year');
select is((select count(*)::int from ledger.accounts where corporation_id = tests.corp('A1') and not allow_manual_posting), 14,
  '14 system accounts refuse free-form postings (the 13 of ACCOUNTING-MODEL §2 plus the shareholder-loan header)');

-- ── data: one posted document in each corporation ─────────────────────────────────────────────────────────────────
insert into public.zz_docs (id, corporation_id, doc_date, amount) values
  (md5('doc:A1')::uuid, tests.corp('A1'), current_date, 100.00),
  (md5('doc:A2')::uuid, tests.corp('A2'), current_date, 200.00),
  (md5('doc:B1')::uuid, tests.corp('B1'), current_date, 300.00);
select tests.login_as_service();
select lives_ok($$select workflow.zz_post_doc(tests.u('alice'), tests.corp('A1'), md5('doc:A1')::uuid)$$, 'A1 document posts (as alice)');
select lives_ok($$select workflow.zz_post_doc(tests.u('alice'), tests.corp('A2'), md5('doc:A2')::uuid)$$, 'A2 document posts (as alice)');
select lives_ok($$select workflow.zz_post_doc(tests.u('bob'), tests.corp('B1'), md5('doc:B1')::uuid)$$, 'B1 document posts (as bob)');
select throws_ok($$select workflow.zz_post_doc(tests.u('bob'), tests.corp('A1'), md5('doc:A1')::uuid)$$, 'P0002', 'Not found.',
  'a member of another workspace cannot post into A1: the gate answers "not found"');
select throws_ok($$select workflow.zz_post_doc(tests.u('dave'), tests.corp('A2'), md5('doc:A2')::uuid)$$, 'P0002', 'Not found.',
  'a corporation-scoped member cannot post into a corporation outside their scope');
select tests.logout();

-- ── reads: alice owner (A1, A2) ───────────────────────────────────────────────────────────────────────────────────
select tests.login_as(tests.u('alice'));
select is((select count(distinct corporation_id)::int from ledger.journal_lines), 2, 'alice reads lines of exactly two corporations');
select is((select count(*)::int from ledger.journal_lines where corporation_id = tests.corp('B1')), 0, 'alice reads nothing of B1');
select is((select count(*)::int from ledger.accounts where corporation_id = tests.corp('B1')), 0, 'alice does not see B1''s chart');
select is((select count(*)::int from ledger.trial_balance where corporation_id = tests.corp('B1')), 0, 'the trial balance view applies the caller''s RLS (B1 invisible)');
select is((select count(*)::int from ledger.trial_balance), 4, 'alice''s trial balance: 2 accounts x 2 corporations');
select tests.logout();

select tests.login_as(tests.u('bob'));
select is((select count(distinct corporation_id)::int from ledger.journal_entries), 1, 'bob reads entries of exactly one corporation');
select is((select count(*)::int from ledger.journal_entries where corporation_id <> tests.corp('B1')), 0, 'bob reads only B1');
select tests.logout();

-- corporation-scoped bookkeeper (A1 only): lines yes (report.read), A2 no
select tests.login_as(tests.u('dave'));
select is((select count(distinct corporation_id)::int from ledger.journal_lines where corporation_id = tests.corp('A1')), 1, 'dave (bookkeeper, A1 only) reads A1 lines');
select is((select count(*)::int from ledger.journal_lines where corporation_id = tests.corp('A2')), 0, 'dave reads nothing of A2');
select is((select count(*)::int from ledger.accounts where corporation_id = tests.corp('A2')), 0, 'dave does not see A2''s chart');
select tests.logout();

-- viewer: structure only (report.read_limited), no lines, entries, lock snapshots or closings
select tests.login_as(tests.u('erin'));
select ok((select count(*) from ledger.accounts where corporation_id = tests.corp('A1')) > 0, 'a Viewer reads the chart of accounts');
select ok((select count(*) from ledger.fiscal_periods where corporation_id = tests.corp('A1')) > 0, 'a Viewer reads the fiscal periods');
select is((select count(*)::int from ledger.journal_lines), 0, 'a Viewer reads no journal lines');
select is((select count(*)::int from ledger.journal_entries), 0, 'a Viewer reads no journal entries');
select tests.logout();

-- selected-scope accountant (A1): A1 only; all-scope accountant: A1 and A2; user in two workspaces (ivan): A1, A2 and B1
select tests.login_as(tests.u('zed'));
select is((select count(distinct corporation_id)::int from ledger.journal_lines), 1, 'zed (accountant, A1 only) reads only A1');
select tests.logout();
select tests.login_as(tests.u('ivan'));
select is((select count(distinct corporation_id)::int from ledger.journal_lines), 3, 'ivan (accountant in A, bookkeeper in B) reads A1, A2 and B1');
select tests.logout();
select tests.login_as(tests.u('mallory'));
select is((select count(*)::int from ledger.journal_lines) + (select count(*)::int from ledger.accounts)
        + (select count(*)::int from ledger.fiscal_periods), 0, 'a user with no membership reads nothing');
select tests.logout();

-- anon and the secret key read nothing at all (no privilege)
select is(pg_temp.probe('anon', 'select count(*) from ledger.journal_lines'), '42501', 'anon cannot read the ledger');
select is(pg_temp.probe('service_role', 'select count(*) from ledger.journal_lines'), '42501', 'the secret key cannot read the ledger directly');
select is(pg_temp.probe('service_role', 'select count(*) from ledger.accounts'), '42501', 'the secret key cannot read the chart directly');
select is(pg_temp.probe('authenticated', 'select count(*) from ledger.posting_sources'), '42501', 'the registry is not readable by authenticated');

-- ── no direct DML for any API role, any statement ─────────────────────────────────────────────────────────────────
select is_empty($$
  select r || ' ' || op || ' ' || t from unnest(array['anon', 'authenticated', 'service_role']) r,
    unnest(array['insert', 'update', 'delete', 'truncate']) op,
    unnest(array['ledger.accounts', 'ledger.fiscal_years', 'ledger.fiscal_periods', 'ledger.period_lock_events',
                 'ledger.fiscal_year_closings', 'ledger.journal_entries', 'ledger.journal_lines', 'ledger.posting_sources']) t
  where pg_temp.probe(r, case op
      when 'insert' then format('insert into %s default values', t)
      when 'update' then format('update %s set %I = %I', t, (select attname from pg_attribute where attrelid = t::regclass and attnum = 1),
                                (select attname from pg_attribute where attrelid = t::regclass and attnum = 1))
      when 'delete' then format('delete from %s', t)
      else format('truncate %s', t) end) <> '42501'
$$, 'anon, authenticated and service_role get permission denied for insert, update, delete and truncate on all 8 ledger tables');

-- ── even the owner and nl_workflow cannot change posted rows ──────────────────────────────────────────────────────
select is(pg_temp.probe('nl_workflow', 'update ledger.journal_lines set memo = ''x'''), '42501', 'nl_workflow cannot update journal lines (no grant)');
select is(pg_temp.probe('nl_workflow', 'delete from ledger.journal_entries'), '42501', 'nl_workflow cannot delete journal entries (no grant)');
select is(pg_temp.probe('nl_workflow', 'truncate ledger.journal_lines'), '42501', 'nl_workflow cannot truncate (no grant)');
select is(pg_temp.probe('postgres', 'update ledger.journal_lines set memo = ''x'''), '42501', 'the table owner is stopped by the immutability trigger (update)');
select is(pg_temp.probe('postgres', 'delete from ledger.journal_entries'), '42501', 'the table owner is stopped by the immutability trigger (delete)');
select is(pg_temp.probe('postgres', 'truncate ledger.journal_lines'), '42501', 'the table owner is stopped by the truncate trigger');
select is(pg_temp.probe('postgres', 'delete from ledger.fiscal_periods'), '42501', 'periods cannot be deleted even by the owner (write-identity guard)');
select is(pg_temp.probe('postgres', 'truncate ledger.accounts cascade'), '42501', 'the chart cannot be truncated');

-- the write identity: only nl_workflow functions insert
select is(pg_temp.probe('postgres', format('insert into ledger.accounts (workspace_id, corporation_id, code, name, account_type) values (%L, %L, ''9999'', ''x'', ''asset'')',
  tests.ws('A'), tests.corp('A1'))), '42501', 'a direct insert as the owner is refused by the write-identity guard');
select set_config('app.actor_id', '', true);
select is(pg_temp.probe('nl_workflow', format('insert into ledger.journal_entries (workspace_id, corporation_id, entry_date, source_type, source_id, source_event, idempotency_key, payload_hash, kind, fiscal_period_id) values (%L, %L, current_date, ''x'', gen_random_uuid(), ''y'', ''k'', sha256(''x''::bytea), ''standard'', gen_random_uuid())',
  tests.ws('A'), tests.corp('A1'))), '42501', 'nl_workflow cannot insert an entry without an identified actor');


-- the deferred balance trigger is a second line of defence behind post_entry: build an unbalanced entry by hand
select set_config('app.actor_id', tests.u('alice')::text, true);
create function pg_temp.hand_built_entry(p_balanced boolean) returns text language plpgsql as $$
declare
  v_period uuid; v_entry uuid := gen_random_uuid(); v_a uuid; v_b uuid;
  v_ws uuid := tests.ws('A'); v_corp uuid := tests.corp('A1');
begin
  set local role nl_workflow;
  select id into v_period from ledger.fiscal_periods where corporation_id = v_corp and current_date between period_start and period_end;
  select id into v_a from ledger.accounts where corporation_id = v_corp and system_key = 'share_capital';
  select id into v_b from ledger.accounts where corporation_id = v_corp and system_key = 'opening_balance_equity';
  insert into ledger.journal_entries (id, workspace_id, corporation_id, entry_date, source_type, source_id, source_event, idempotency_key, payload_hash, kind, fiscal_period_id)
    values (v_entry, v_ws, v_corp, current_date, 'zz_free', v_entry, 'post', v_corp::text || ':zz_free:' || v_entry || ':post', sha256('h'::bytea), 'standard', v_period);
  insert into ledger.journal_lines (workspace_id, corporation_id, journal_entry_id, line_no, entry_date, account_id, debit, credit) values
    (v_ws, v_corp, v_entry, 1, current_date, v_a, 0, 10),
    (v_ws, v_corp, v_entry, 2, current_date, v_b, case when p_balanced then 10 else 9 end, 0);
  set constraints all immediate;
  reset role;
  return 'ok';
exception when others then
  reset role;
  return sqlstate;
end $$;
select is(pg_temp.hand_built_entry(false), 'NL013', 'the deferred constraint trigger rejects an unbalanced entry built without post_entry');
select is(pg_temp.hand_built_entry(true), 'ok', 'and accepts a balanced one (the guards allow a correct hand-built entry from nl_workflow)');

-- ── bypass paths an API role could try ────────────────────────────────────────────────────────────────────────────
-- SET ROLE is decided by the SESSION user's memberships (PostgREST connects as `authenticator`): nobody but postgres may
-- become the function-owner roles, and no API role or authenticator is a member of postgres.
select is_empty($$
  select m.member::regrole::text from pg_auth_members m where m.roleid = 'nl_workflow'::regrole and m.member <> 'postgres'::regrole
$$, 'nobody except postgres is a member of nl_workflow (so no API session can SET ROLE to it)');
select is_empty($$
  select m.member::regrole::text from pg_auth_members m where m.roleid = 'nl_definer'::regrole and m.member <> 'postgres'::regrole
$$, 'nobody except postgres is a member of nl_definer');
select is_empty($$
  select r.rolname::text from pg_roles r where r.rolname in ('anon', 'authenticated', 'service_role', 'authenticator')
    and pg_has_role(r.oid, 'postgres'::regrole, 'member')
$$, 'no API role and not authenticator is a member of postgres');
select is(pg_temp.probe('authenticated', 'set session_replication_role = replica'), '42501', 'authenticated cannot disable triggers through session_replication_role');
select is(pg_temp.probe('service_role', 'set session_replication_role = replica'), '42501', 'the secret key cannot disable triggers through session_replication_role');
select is(pg_temp.probe('authenticated', 'alter table ledger.journal_lines disable trigger journal_lines_no_change'), '42501', 'authenticated cannot disable an immutability trigger');
select is(pg_temp.probe('service_role', 'alter table ledger.journal_lines disable trigger all'), '42501', 'the secret key cannot disable triggers');
select is(pg_temp.probe('authenticated', format('select ledger.post_entry(%L, current_date, ''adjustment'', ''manual'', gen_random_uuid(), ''post'', ''k'', ''[]'')', tests.corp('A1'))), '42501', 'authenticated cannot call ledger.post_entry');
select is(pg_temp.probe('service_role', format('select ledger.post_entry(%L, current_date, ''adjustment'', ''manual'', gen_random_uuid(), ''post'', ''k'', ''[]'')', tests.corp('A1'))), '42501', 'the secret key cannot call ledger.post_entry');
select is(pg_temp.probe('service_role', format('select private.workflow_gate(%L, %L, ''period.lock'')', tests.u('alice'), tests.corp('A1'))), '42501', 'the secret key cannot call the actor gate directly');
select is(pg_temp.probe('authenticated', 'select workflow.lock_period(gen_random_uuid(), gen_random_uuid(), gen_random_uuid())'), '42501', 'authenticated cannot call the lock workflow');
select is(pg_temp.probe('anon', 'select workflow.close_fiscal_year(gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid())'), '42501', 'anon cannot call the close workflow');
-- a user who sets the actor setting themselves gains nothing: authorization never reads it
select set_config('app.actor_id', tests.u('alice')::text, true);
select is(pg_temp.probe('authenticated', 'insert into ledger.journal_entries default values'), '42501', 'setting app.actor_id as a user grants no write path');

select * from finish();
rollback;
