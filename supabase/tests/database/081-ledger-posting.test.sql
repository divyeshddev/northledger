-- Phase 2b: the posting invariants (balance, idempotency, immutability, restricted accounts, reversals), the period lock
-- lifecycle with events and snapshots, role and tenant gating of the workflows, and the period guard on source tables.
begin;
select plan(108);

select tests.build_world();
select tests.install_ledger_example();

-- dates inside periods that exist whenever the test runs (current fiscal year + the next one are provisioned)
create function pg_temp.d(n integer) returns date language sql as $$ select (date_trunc('month', current_date) + n * interval '1 month')::date + 3 $$;
create function pg_temp.period_of(p_corp uuid, p_date date) returns uuid language sql security definer as $$
  select id from ledger.fiscal_periods where corporation_id = p_corp and p_date between period_start and period_end $$;
create function pg_temp.acct(p_corp uuid, p_key text) returns uuid language sql security definer as $$
  select id from ledger.accounts where corporation_id = p_corp and system_key = p_key $$;
grant execute on function pg_temp.d(integer), pg_temp.period_of(uuid, date), pg_temp.acct(uuid, text) to public;
-- run a statement as nl_workflow (the only role the guards let write)
create function pg_temp.as_wf(p_sql text) returns void language plpgsql as $$
begin
  set local role nl_workflow;
  execute p_sql;
  reset role;
exception when others then
  reset role;
  raise;
end $$;
create function pg_temp.probe_owner(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return 'ok';
exception when others then
  return sqlstate;
end $$;
create temp table before_counts (n bigint);

-- ── 1. basics: balanced entry, gapless numbering, replay ──────────────────────────────────────────────────────────────
insert into public.zz_docs (id, corporation_id, doc_date, amount) values
  (md5('d1')::uuid, tests.corp('A1'), pg_temp.d(0), 100.00),
  (md5('d2')::uuid, tests.corp('A1'), pg_temp.d(0), 250.00),
  (md5('d3')::uuid, tests.corp('A1'), pg_temp.d(1), 40.00),
  (md5('d5')::uuid, tests.corp('A1'), pg_temp.d(0), 60.00);
select tests.login_as_service();
select lives_ok($$select workflow.zz_post_doc(tests.u('alice'), tests.corp('A1'), md5('d1')::uuid)$$, 'document 1 posts');
select lives_ok($$select workflow.zz_post_doc(tests.u('alice'), tests.corp('A1'), md5('d2')::uuid)$$, 'document 2 posts');
-- the deferred balance check fires at COMMIT as the SESSION role; fire it now, as service_role, to prove it can run there
select lives_ok($$set constraints all immediate$$, 'the deferred balance trigger runs under service_role (as at a real COMMIT)');
set constraints all deferred;
select tests.logout();
select is((select number from public.zz_docs where id = md5('d1')::uuid), 1::bigint, 'document 1 got number 1');
select is((select number from public.zz_docs where id = md5('d2')::uuid), 2::bigint, 'document 2 got number 2 (gapless)');
select is((select status from public.zz_docs where id = md5('d1')::uuid), 'posted', 'the source row moved to posted in the same transaction');
select is((select count(*)::int from ledger.journal_entries where source_id = md5('d1')::uuid), 1, 'one entry for document 1');
select is((select count(*)::int from ledger.journal_lines l join ledger.journal_entries e on e.corporation_id = l.corporation_id and e.id = l.journal_entry_id
           where e.source_id = md5('d1')::uuid), 2, 'two lines');
select is((select sum(debit) - sum(credit) from ledger.journal_lines l join ledger.journal_entries e on e.corporation_id = l.corporation_id and e.id = l.journal_entry_id
           where e.source_id = md5('d1')::uuid), 0.00, 'debits equal credits');
select is((select posted_by from ledger.journal_entries where source_id = md5('d1')::uuid), tests.u('alice'), 'posted_by is the identified actor');
select is((select octet_length(payload_hash) from ledger.journal_entries where source_id = md5('d1')::uuid), 32, 'the payload hash is a SHA-256 computed by the database');
select is((select idempotency_key from ledger.journal_entries where source_id = md5('d1')::uuid),
          tests.corp('A1')::text || ':zz_doc:' || md5('d1')::uuid::text || ':issue', 'the idempotency key is corporation:source_type:source_id:event');

insert into before_counts select count(*) from ledger.journal_entries where corporation_id = tests.corp('A1');
select tests.login_as_service();
create temp table first_entry as select workflow.zz_post_doc(tests.u('alice'), tests.corp('A1'), md5('d1')::uuid) as id;
select tests.logout();
select is((select id from first_entry), (select id from ledger.journal_entries where source_id = md5('d1')::uuid), 'posting document 1 again returns the same entry (idempotent replay)');
select is((select count(*)::int from ledger.journal_entries where corporation_id = tests.corp('A1')), (select n::int from before_counts), 'the replay posted nothing');
select is((select number from public.zz_docs where id = md5('d1')::uuid), 1::bigint, 'and consumed no number');

-- ── 2. nothing unbalanced or malformed persists ───────────────────────────────────────────────────────────────────────
delete from before_counts;
insert into before_counts select count(*) from ledger.journal_lines where corporation_id = tests.corp('A1');
select tests.login_as_service();
select throws_ok(format($f$select workflow.zz_post_free(%L, %L, 'zz_free', gen_random_uuid(), %L, '[{"system_key":"share_capital","credit":100},{"system_key":"opening_balance_equity","debit":99}]')$f$,
  tests.u('alice'), tests.corp('A1'), pg_temp.d(0)), 'NL013', null, 'an unbalanced payload is rejected');
select throws_ok(format($f$select workflow.zz_post_free(%L, %L, 'zz_free', gen_random_uuid(), %L, '[{"system_key":"share_capital","credit":100.005},{"system_key":"opening_balance_equity","debit":100.005}]')$f$,
  tests.u('alice'), tests.corp('A1'), pg_temp.d(0)), '22023', null, 'an amount with more than two decimals is refused, never rounded');
select throws_ok(format($f$select workflow.zz_post_free(%L, %L, 'zz_free', gen_random_uuid(), %L, '[{"system_key":"share_capital","credit":-100},{"system_key":"opening_balance_equity","debit":-100}]')$f$,
  tests.u('alice'), tests.corp('A1'), pg_temp.d(0)), '22023', null, 'negative amounts are refused');
select throws_ok(format($f$select workflow.zz_post_free(%L, %L, 'zz_free', gen_random_uuid(), %L, '[{"system_key":"share_capital","credit":100,"debit":100},{"system_key":"opening_balance_equity","debit":0}]')$f$,
  tests.u('alice'), tests.corp('A1'), pg_temp.d(0)), '22023', null, 'a line with both debit and credit is refused');
select throws_ok(format($f$select workflow.zz_post_free(%L, %L, 'zz_free', gen_random_uuid(), %L, '[{"system_key":"share_capital","credit":100,"colour":"red"},{"system_key":"opening_balance_equity","debit":100}]')$f$,
  tests.u('alice'), tests.corp('A1'), pg_temp.d(0)), '22023', null, 'an unknown line field is refused (nothing is silently ignored)');
select throws_ok(format($f$select workflow.zz_post_free(%L, %L, 'zz_free', gen_random_uuid(), %L, '[{"system_key":"share_capital","credit":100}]')$f$,
  tests.u('alice'), tests.corp('A1'), pg_temp.d(0)), '22023', null, 'an entry needs at least two lines');
select throws_ok(format($f$select workflow.zz_post_free(%L, %L, 'zz_free', gen_random_uuid(), %L, '{"not":"an array"}')$f$,
  tests.u('alice'), tests.corp('A1'), pg_temp.d(0)), '22023', null, 'the lines must be an array');
select throws_ok(format($f$select workflow.zz_post_free(%L, %L, 'zz_free', gen_random_uuid(), %L, '[{"system_key":"no_such_key","credit":100},{"system_key":"opening_balance_equity","debit":100}]')$f$,
  tests.u('alice'), tests.corp('A1'), pg_temp.d(0)), '22023', null, 'an unknown account is refused');
select throws_ok(format($f$select workflow.zz_post_free(%L, %L, 'zz_free', gen_random_uuid(), %L, '[{"account_id":"%s","credit":100},{"system_key":"opening_balance_equity","debit":100}]')$f$,
  tests.u('alice'), tests.corp('A1'), pg_temp.d(0), pg_temp.acct(tests.corp('B1'), 'ar')), '22023', null,
  'another corporation''s account id is refused (tenant check on every line)');
select throws_ok(format($f$select workflow.zz_post_free(%L, %L, 'zz_free', gen_random_uuid(), %L, '[{"account_id":"%s","system_key":"share_capital","credit":100},{"system_key":"opening_balance_equity","debit":100}]')$f$,
  tests.u('alice'), tests.corp('A1'), pg_temp.d(0), pg_temp.acct(tests.corp('A1'), 'share_capital')), '22023', null, 'an account named twice over is refused');
select throws_ok(format($f$select workflow.zz_post_free(%L, %L, 'not_registered', gen_random_uuid(), %L, '[{"system_key":"share_capital","credit":100},{"system_key":"opening_balance_equity","debit":100}]')$f$,
  tests.u('alice'), tests.corp('A1'), pg_temp.d(0)), '22023', null, 'a source type that is not in the registry cannot post');
select throws_ok(format($f$select workflow.zz_post_doc(%L, %L, %L)$f$, tests.u('alice'), tests.corp('A1'), md5('nonexistent')::uuid), 'P0002', null, 'a missing source row is "not found"');
select tests.logout();
select is((select count(*)::int from ledger.journal_lines where corporation_id = tests.corp('A1')), (select n::int from before_counts), 'none of the rejected payloads persisted a line');

-- ── 3. idempotency keys ────────────────────────────────────────────────────────────────────────────────────────────────
select tests.login_as_service();
create temp table m1 as select workflow.zz_post_manual(tests.u('alice'), tests.corp('A1'), md5('req1')::uuid, pg_temp.d(0),
  '[{"system_key":"share_capital","credit":500},{"system_key":"opening_balance_equity","debit":500}]') as id;
select is((select workflow.zz_post_manual(tests.u('alice'), tests.corp('A1'), md5('req1')::uuid, pg_temp.d(0),
  '[{"system_key":"share_capital","credit":"500.00"},{"system_key":"opening_balance_equity","debit":500.0}]')), (select id from m1),
  'the same request with the same content (different number formatting) is a replay');
select throws_ok(format($f$select workflow.zz_post_manual(%L, %L, %L, %L, '[{"system_key":"share_capital","credit":501},{"system_key":"opening_balance_equity","debit":501}]')$f$,
  tests.u('alice'), tests.corp('A1'), md5('req1')::uuid, pg_temp.d(0)), '23505', null, 'the same key with a different payload is rejected');
select throws_ok(format($f$select workflow.zz_post_manual(%L, %L, %L, %L, '[{"system_key":"share_capital","credit":500},{"system_key":"opening_balance_equity","debit":500}]')$f$,
  tests.u('alice'), tests.corp('A1'), md5('req1')::uuid, pg_temp.d(1)), '23505', null, 'a different entry date under the same key is a different payload');
select isnt((select workflow.zz_post_manual(tests.u('alice'), tests.corp('A1'), md5('req2')::uuid, pg_temp.d(0),
  '[{"system_key":"share_capital","credit":500},{"system_key":"opening_balance_equity","debit":500}]')), (select id from m1),
  'the same content on its own source row (a new request id) is a new, legitimate entry');
select tests.logout();
select is((select count(*)::int from ledger.journal_entries where source_type = 'manual' and corporation_id = tests.corp('A1')), 2, 'exactly two manual entries exist');

-- ── 4. restricted accounts, inactive accounts, shareholder loans ──────────────────────────────────────────────────────
select tests.login_as_service();
select throws_ok(format($f$select workflow.zz_post_manual(%L, %L, gen_random_uuid(), %L, '[{"system_key":"ar","debit":100},{"system_key":"revenue_services","credit":100}]')$f$,
  tests.u('alice'), tests.corp('A1'), pg_temp.d(0)), '42501', null, 'a free-form entry cannot touch accounts receivable');
select throws_ok(format($f$select workflow.zz_post_manual(%L, %L, gen_random_uuid(), %L, '[{"system_key":"gst_collected","credit":13},{"system_key":"revenue_services","debit":13}]')$f$,
  tests.u('alice'), tests.corp('A1'), pg_temp.d(0)), '42501', null, 'nor GST/HST collected');
select throws_ok(format($f$select workflow.zz_post_manual(%L, %L, gen_random_uuid(), %L, '[{"system_key":"dividends_declared","debit":13},{"system_key":"cash_missing","credit":13}]')$f$,
  tests.u('alice'), tests.corp('A1'), pg_temp.d(0)), '22023', null, 'a missing account is refused before the restriction question arises');
select throws_ok(format($f$select workflow.zz_post_free(%L, %L, 'zz_plain', gen_random_uuid(), %L, '[{"system_key":"ar","debit":100},{"system_key":"revenue_services","credit":100}]')$f$,
  tests.u('alice'), tests.corp('A1'), pg_temp.d(0)), '42501', null, 'a registered source that is not marked may_post_restricted cannot either: the registry row decides');
select lives_ok(format($f$select workflow.zz_post_free(%L, %L, 'zz_free', gen_random_uuid(), %L, '[{"system_key":"dividends_declared","debit":75},{"system_key":"dividends_payable","credit":75}]')$f$,
  tests.u('alice'), tests.corp('A1'), pg_temp.d(0)), 'a registered source marked may_post_restricted can (the dividend workflow of the future)');
select tests.logout();
-- Phase 3: journal_lines.shareholder_id now has a composite foreign key, so the shareholder must exist (fixture-only change).
insert into public.shareholders (id, corporation_id, name) values (md5('sam')::uuid, tests.corp('A1'), 'Sam');
select pg_temp.as_wf(format($f$insert into ledger.accounts (workspace_id, corporation_id, code, name, account_type, is_system, system_key, is_active)
  values (%L, %L, '7001', 'Retired', 'expense', true, 'zz_retired', false),
         (%L, %L, '2611', 'Loan: Sam', 'liability', true, 'shareholder_loan:%s', true)$f$,
  tests.ws('A'), tests.corp('A1'), tests.ws('A'), tests.corp('A1'), md5('sam')::uuid));
select tests.login_as_service();
select throws_ok(format($f$select workflow.zz_post_manual(%L, %L, gen_random_uuid(), %L, '[{"system_key":"zz_retired","debit":10},{"system_key":"share_capital","credit":10}]')$f$,
  tests.u('alice'), tests.corp('A1'), pg_temp.d(0)), '22023', null, 'an inactive account refuses postings');
select throws_ok(format($f$select workflow.zz_post_manual(%L, %L, gen_random_uuid(), %L, '[{"system_key":"shareholder_loan:%s","credit":10},{"system_key":"share_capital","debit":10}]')$f$,
  tests.u('alice'), tests.corp('A1'), pg_temp.d(0), md5('sam')::uuid), '22023', null, 'a shareholder loan line without shareholder_id is refused');
select lives_ok(format($f$select workflow.zz_post_manual(%L, %L, gen_random_uuid(), %L, '[{"system_key":"shareholder_loan:%s","credit":10,"shareholder_id":"%s"},{"system_key":"share_capital","debit":10}]')$f$,
  tests.u('alice'), tests.corp('A1'), pg_temp.d(0), md5('sam')::uuid, md5('sam')::uuid), 'and posts when it names the shareholder');
select tests.logout();

-- ── 5. reversal ────────────────────────────────────────────────────────────────────────────────────────────────────────
select tests.login_as_service();
create temp table v1 as select workflow.zz_void_doc(tests.u('alice'), tests.corp('A1'), md5('d1')::uuid, pg_temp.d(0)) as id;
select tests.logout();
select is((select kind from ledger.journal_entries where id = (select id from v1)), 'reversal', 'voiding posts a reversal entry');
select is((select reverses_entry_id from ledger.journal_entries where id = (select id from v1)), (select id from first_entry), 'which names the entry it reverses');
select is((select sum(l.debit - l.credit) from ledger.journal_lines l where l.journal_entry_id in ((select id from v1), (select id from first_entry))), 0.00,
  'issue and reversal net to zero');
select tests.login_as_service();
select is((select workflow.zz_void_doc(tests.u('alice'), tests.corp('A1'), md5('d1')::uuid, pg_temp.d(0))), (select id from v1), 'a repeated void is a replay');
select tests.logout();
select throws_ok(format($f$select pg_temp.as_wf($g$select ledger.post_entry(%L, %L, 'reversal', 'zz_doc', %L, 'void_again', %L,
  '[{"system_key":"ar","credit":100},{"system_key":"revenue_services","debit":100}]', null, null, null, %L)$g$)$f$,
  tests.corp('A1'), pg_temp.d(0), md5('d1')::uuid, tests.corp('A1')::text || ':zz_doc:' || md5('d1')::uuid::text || ':void_again', (select id from first_entry)),
  '23505', null, 'an entry can be reversed only once (the unique reversal key)');
select throws_ok(format($f$select pg_temp.as_wf($g$select ledger.post_entry(%L, %L, 'reversal', 'zz_doc', %L, 'void_wrong', %L,
  '[{"system_key":"ar","credit":99},{"system_key":"revenue_services","debit":99}]', null, null, null, %L)$g$)$f$,
  tests.corp('A1'), pg_temp.d(0), md5('d2')::uuid, tests.corp('A1')::text || ':zz_doc:' || md5('d2')::uuid::text || ':void_wrong',
  (select id from ledger.journal_entries where source_id = md5('d2')::uuid and source_event = 'issue')), '22023', null,
  'a reversal that does not mirror its target is refused');

-- reversals mirror every dimension (shareholder, tax code ...), and the ONE flipping function does it
select tests.login_as_service();
select lives_ok(format($f$select workflow.zz_post_free(%L, %L, 'zz_free', %L, %L, '[{"system_key":"shareholder_loan:%s","credit":10,"shareholder_id":"%s","tax_code":"T1"},{"system_key":"share_capital","debit":10}]')$f$,
  tests.u('alice'), tests.corp('A1'), md5('revsrc')::uuid, pg_temp.d(0), md5('sam')::uuid, md5('sam')::uuid), 'an entry with a shareholder and a tax code posts');
select tests.logout();
select throws_ok(format($f$select pg_temp.as_wf($g$select ledger.post_entry(%L, %L, 'reversal', 'zz_free', %L, 'post', %L,
  '[{"system_key":"shareholder_loan:%s","debit":10,"shareholder_id":"%s"},{"system_key":"share_capital","credit":10}]', null, null, null, %L)$g$)$f$,
  tests.corp('A1'), pg_temp.d(0), md5('revback1')::uuid, tests.corp('A1')::text || ':zz_free:' || md5('revback1')::uuid::text || ':post', md5('sam')::uuid, md5('sam')::uuid,
  (select id from ledger.journal_entries where source_id = md5('revsrc')::uuid)), '22023', null,
  'a reversal that drops the tax code is refused: every dimension must mirror, not only account and amount');
select throws_ok(format($f$select pg_temp.as_wf($g$select ledger.post_entry(%L, %L, 'reversal', 'zz_free', %L, 'post', %L,
  '[{"system_key":"shareholder_loan:%s","debit":10,"shareholder_id":"%s","tax_code":"T1"},{"system_key":"share_capital","credit":10}]', null, null, null, %L)$g$)$f$,
  tests.corp('A1'), pg_temp.d(0), md5('revback2')::uuid, tests.corp('A1')::text || ':zz_free:' || md5('revback2')::uuid::text || ':post', md5('other')::uuid, md5('other')::uuid,
  (select id from ledger.journal_entries where source_id = md5('revsrc')::uuid)), '22023', null,
  'a reversal that names a different shareholder is refused');
select lives_ok(format($f$select pg_temp.as_wf($g$select ledger.post_entry(%L, %L, 'reversal', 'zz_free', %L, 'post', %L,
  ledger.reversal_lines(%L, %L), null, null, null, %L)$g$)$f$,
  tests.corp('A1'), pg_temp.d(0), md5('revback3')::uuid, tests.corp('A1')::text || ':zz_free:' || md5('revback3')::uuid::text || ':post', tests.corp('A1'),
  (select id from ledger.journal_entries where source_id = md5('revsrc')::uuid), (select id from ledger.journal_entries where source_id = md5('revsrc')::uuid)),
  'ledger.reversal_lines builds the flipped lines with every dimension and post_entry accepts them');
select is((select count(*)::int from ledger.journal_lines where corporation_id = tests.corp('A1') and tax_code = 'T1'), 2, 'the tax code appears on both the entry and its reversal (so a report grouped by tax code nets to zero)');

-- ── 6. period locking: lifecycle, events, snapshots, gating ───────────────────────────────────────────────────────────
select tests.login_as_service();
create temp table lock1 as select workflow.lock_period(tests.u('alice'), tests.corp('A1'), pg_temp.period_of(tests.corp('A1'), pg_temp.d(1)), 'month reviewed') as id;
select tests.logout();
select is((select action || ':' || source from ledger.period_lock_events where id = (select id from lock1)), 'lock:manual', 'locking writes a lock event');
select is((select status from ledger.fiscal_periods where id = pg_temp.period_of(tests.corp('A1'), pg_temp.d(1))), 'locked', 'the period is locked');
select ok((select jsonb_typeof(trial_balance) = 'array' and total_debit = total_credit from ledger.period_lock_events where id = (select id from lock1)),
  'the lock event stores a trial-balance snapshot that balances');
select tests.login_as_service();
select throws_ok(format($f$select workflow.zz_post_doc(%L, %L, %L)$f$, tests.u('alice'), tests.corp('A1'), md5('d3')::uuid), 'NL010', null, 'nothing posts into a locked period');
select throws_ok(format($f$select workflow.zz_post_manual(%L, %L, gen_random_uuid(), %L, '[{"system_key":"share_capital","credit":5},{"system_key":"opening_balance_equity","debit":5}]')$f$,
  tests.u('alice'), tests.corp('A1'), pg_temp.d(1)), 'NL010', null, 'a free-form adjustment is refused in a locked period too (no exception for any kind)');
select throws_ok(format($f$select workflow.lock_period(%L, %L, %L)$f$, tests.u('alice'), tests.corp('A1'), pg_temp.period_of(tests.corp('A1'), pg_temp.d(1))), '23505', null, 'locking a locked period is a conflict');
select lives_ok(format($f$select workflow.zz_post_doc(%L, %L, %L)$f$, tests.u('alice'), tests.corp('A1'), md5('d5')::uuid), 'the next document posts in the open month');
select tests.logout();
select is((select number from public.zz_docs where id = md5('d3')::uuid), null, 'the refused document stayed a draft with no number');
select is((select number from public.zz_docs where id = md5('d5')::uuid), 3::bigint, 'and its number was not consumed: numbering stays gapless');

-- a retry of an already posted entry succeeds even after its period was locked; a new post does not
select tests.login_as_service();
select lives_ok(format($f$select workflow.lock_period(%L, %L, %L)$f$, tests.u('alice'), tests.corp('A1'), pg_temp.period_of(tests.corp('A1'), pg_temp.d(0))), 'the current month is locked');
select is((select workflow.zz_post_manual(tests.u('alice'), tests.corp('A1'), md5('req1')::uuid, pg_temp.d(0),
  '[{"system_key":"share_capital","credit":500},{"system_key":"opening_balance_equity","debit":500}]')), (select id from m1),
  'a retry of a posted entry returns it even though its period is now locked');
select throws_ok(format($f$select workflow.zz_post_manual(%L, %L, gen_random_uuid(), %L, '[{"system_key":"share_capital","credit":5},{"system_key":"opening_balance_equity","debit":5}]')$f$,
  tests.u('alice'), tests.corp('A1'), pg_temp.d(0)), 'NL010', null, 'but a new entry in that period is refused');

select tests.logout();
select throws_ok(format($f$select pg_temp.as_wf($g$select private.workflow_gate(%L, %L, 'report.read')$g$)$f$, tests.u('alice'), tests.corp('A1')), '22023', null,
  'the actor gate refuses a read capability (it would skip the read-only-state check)');
select tests.login_as_service();
-- unlock needs a reason, notifies the owner, is audited; post; relock; snapshots
select throws_ok(format($f$select workflow.unlock_period(%L, %L, %L, null)$f$, tests.u('alice'), tests.corp('A1'), pg_temp.period_of(tests.corp('A1'), pg_temp.d(0))), '22023', null, 'unlock without a reason is refused');
select throws_ok(format($f$select workflow.unlock_period(%L, %L, %L, 'oops')$f$, tests.u('alice'), tests.corp('A1'), pg_temp.period_of(tests.corp('A1'), pg_temp.d(0))), '22023', null, 'a too-short reason is refused');
select lives_ok(format($f$select workflow.unlock_period(%L, %L, %L, 'late supplier invoice')$f$, tests.u('alice'), tests.corp('A1'), pg_temp.period_of(tests.corp('A1'), pg_temp.d(0))), 'unlock with a reason works');
select throws_ok(format($f$select workflow.unlock_period(%L, %L, %L, 'again again')$f$, tests.u('alice'), tests.corp('A1'), pg_temp.period_of(tests.corp('A1'), pg_temp.d(0))), '23505', null, 'unlocking an open period is a conflict');
select lives_ok(format($f$select workflow.zz_post_manual(%L, %L, %L, %L, '[{"system_key":"share_capital","credit":7},{"system_key":"opening_balance_equity","debit":7}]')$f$,
  tests.u('alice'), tests.corp('A1'), md5('req3')::uuid, pg_temp.d(0)), 'posting works after the unlock');
select lives_ok(format($f$select workflow.relock_period(%L, %L, %L, 'done')$f$, tests.u('alice'), tests.corp('A1'), pg_temp.period_of(tests.corp('A1'), pg_temp.d(0))), 'relock works');
select tests.logout();
select is((select string_agg(action, ',' order by occurred_at, id::text) from ledger.period_lock_events where fiscal_period_id = pg_temp.period_of(tests.corp('A1'), pg_temp.d(0))),
  'lock,unlock,relock', 'the lock history records lock, unlock and relock; nothing was overwritten');
select is((select reason from ledger.period_lock_events where fiscal_period_id = pg_temp.period_of(tests.corp('A1'), pg_temp.d(0)) and action = 'unlock'), 'late supplier invoice',
  'the unlock reason is kept after relocking');
select ok((select (select sum((e ->> 'movement_debit')::numeric) from jsonb_array_elements(trial_balance) e) = (select coalesce(sum(l.debit), 0) from ledger.journal_lines l
            where l.corporation_id = tests.corp('A1') and l.entry_date between p.period_start and p.period_end)
          from ledger.period_lock_events ev join ledger.fiscal_periods p on p.corporation_id = ev.corporation_id and p.id = ev.fiscal_period_id
          where ev.fiscal_period_id = pg_temp.period_of(tests.corp('A1'), pg_temp.d(0)) and ev.action = 'relock'),
  'the relock snapshot equals the period''s ledger movement, including the entry posted while it was unlocked');
select is((select count(*)::int from public.notifications where kind = 'period.unlocked' and user_id = tests.u('alice') and corporation_id = tests.corp('A1')), 1, 'the Owner was notified of the unlock');
select is((select count(*)::int from audit.audit_logs where action in ('period.lock', 'period.unlock', 'period.relock') and corporation_id = tests.corp('A1')), 4, 'every lock event so far has an audit row');
select is((select status || ':' || coalesce(lock_source, '') from ledger.fiscal_periods where id = pg_temp.period_of(tests.corp('A1'), pg_temp.d(0))), 'locked:manual', 'the period ends locked again');

-- gating: who may lock and unlock, other tenants, other corporations, unknown ids, read-only workspaces
select tests.login_as_service();
select throws_ok(format($f$select workflow.lock_period(%L, %L, %L)$f$, tests.u('dave'), tests.corp('A1'), pg_temp.period_of(tests.corp('A1'), pg_temp.d(3))), '42501', null, 'a Bookkeeper cannot lock');
select throws_ok(format($f$select workflow.lock_period(%L, %L, %L)$f$, tests.u('carol'), tests.corp('A1'), pg_temp.period_of(tests.corp('A1'), pg_temp.d(3))), '42501', null, 'an Admin cannot lock (Owner and Accountant only)');
select throws_ok(format($f$select workflow.lock_period(%L, %L, %L)$f$, tests.u('erin'), tests.corp('A1'), pg_temp.period_of(tests.corp('A1'), pg_temp.d(3))), '42501', null, 'a Viewer cannot lock');
select throws_ok(format($f$select workflow.lock_period(%L, %L, %L)$f$, tests.u('mallory'), tests.corp('A1'), pg_temp.period_of(tests.corp('A1'), pg_temp.d(3))), 'P0002', null, 'a non-member gets "not found"');
select throws_ok(format($f$select workflow.lock_period(%L, %L, %L)$f$, tests.u('bob'), tests.corp('A1'), pg_temp.period_of(tests.corp('A1'), pg_temp.d(3))), 'P0002', null, 'the owner of another workspace gets "not found"');
select throws_ok(format($f$select workflow.lock_period(%L, %L, %L)$f$, tests.u('zed'), tests.corp('A2'), pg_temp.period_of(tests.corp('A2'), pg_temp.d(3))), 'P0002', null, 'a member scoped to A1 gets "not found" for A2');
select throws_ok(format($f$select workflow.lock_period(%L, %L, %L)$f$, tests.u('alice'), tests.corp('A1'), pg_temp.period_of(tests.corp('A2'), pg_temp.d(3))), 'P0002', null, 'a period of A2 cannot be locked through A1');
select throws_ok(format($f$select workflow.lock_period(%L, %L, %L)$f$, tests.u('alice'), tests.corp('A1'), md5('no period')::uuid), 'P0002', null, 'an unknown period is "not found"');
select lives_ok(format($f$select workflow.lock_period(%L, %L, %L)$f$, tests.u('frank'), tests.corp('A1'), pg_temp.period_of(tests.corp('A1'), pg_temp.d(3))), 'an Accountant can lock');
select throws_ok(format($f$select workflow.relock_period(%L, %L, %L)$f$, tests.u('frank'), tests.corp('A1'), pg_temp.period_of(tests.corp('A1'), pg_temp.d(3))), '22023', null, 'relock of a period that was never unlocked is refused');
select tests.logout();
update public.workspaces set status = 'suspended' where id = tests.ws('A');
select tests.login_as_service();
select throws_ok(format($f$select workflow.unlock_period(%L, %L, %L, 'workspace suspended')$f$, tests.u('alice'), tests.corp('A1'), pg_temp.period_of(tests.corp('A1'), pg_temp.d(3))), '42501', null, 'a suspended workspace is read-only for the workflows too');
select tests.logout();
update public.workspaces set status = 'active' where id = tests.ws('A');
select tests.login_as_service();
select throws_ok(format($f$select workflow.zz_post_manual(%L, %L, gen_random_uuid(), '2099-01-15', '[{"system_key":"share_capital","credit":5},{"system_key":"opening_balance_equity","debit":5}]')$f$,
  tests.u('alice'), tests.corp('A1')), 'NL012', null, 'a date with no fiscal period is refused (periods are never created silently)');
select tests.logout();

-- lock events and closing records are append-only even for the owner role, now that rows exist
select is(pg_temp.probe_owner('update ledger.period_lock_events set reason = ''x'''), '42501', 'lock events are append-only (owner update)');
select is(pg_temp.probe_owner('delete from ledger.period_lock_events'), '42501', 'lock events are append-only (owner delete)');

-- ── 7. the period guard on source tables ──────────────────────────────────────────────────────────────────────────────
select tests.login_as(tests.u('alice'));
select throws_ok(format($f$insert into public.zz_docs (corporation_id, doc_date, amount) values (%L, %L, 5)$f$, tests.corp('A1'), pg_temp.d(1)), 'NL010', null, 'a user cannot create a document dated in a locked month');
select lives_ok(format($f$insert into public.zz_docs (id, corporation_id, doc_date, amount) values (%L, %L, %L, 5)$f$, md5('open')::uuid, tests.corp('A1'), pg_temp.d(2)), 'but can in an open month');
select lives_ok(format($f$update public.zz_docs set amount = 6 where id = %L$f$, md5('open')::uuid), 'edit its amount in an open month');
select throws_ok(format($f$update public.zz_docs set doc_date = %L where id = %L$f$, pg_temp.d(1), md5('open')::uuid), 'NL010', null, 'moving a document into a locked month is refused');
select lives_ok(format($f$insert into public.zz_docs (corporation_id, doc_date, amount) values (%L, '2099-06-01', 5)$f$, tests.corp('A1')), 'a date with no period is not locked (it simply cannot post yet)');
select tests.logout();
select throws_ok(format($f$select pg_temp.as_wf($g$update public.zz_docs set amount = 1 where id = %L$g$)$f$, md5('d1')::uuid), 'NL010', null,
  'editing the amount of a posted document in a locked month is refused even for the workflow identity (the period guard is independent of the Data API guard)');
select throws_ok(format($f$select pg_temp.as_wf($g$update public.zz_docs set doc_date = %L where id = %L$g$)$f$, pg_temp.d(2), md5('d1')::uuid), 'NL010', null,
  'moving a document OUT of a locked month is refused (the old date is checked too)');
select tests.login_as_service();
select lives_ok(format($f$select workflow.lock_period(%L, %L, %L)$f$, tests.u('alice'), tests.corp('A1'), pg_temp.period_of(tests.corp('A1'), pg_temp.d(2))), 'month +2 is locked');
select tests.logout();
select tests.login_as(tests.u('alice'));
select throws_ok(format($f$update public.zz_docs set amount = 7 where id = %L$f$, md5('open')::uuid), 'NL010', null, 'a user cannot edit a draft whose month has since been locked');
select tests.logout();
select lives_ok(format($f$select pg_temp.as_wf($g$update public.zz_docs set number = number where id = %L$g$)$f$, md5('d1')::uuid),
  'a workflow-driven change to a column that is not a business column is allowed in a locked month');

-- DELETE: the guard checks the old date and returns OLD (a BEFORE DELETE trigger returning NULL would skip the delete silently)
insert into public.zz_docs (id, corporation_id, doc_date, amount) values (md5('del')::uuid, tests.corp('A1'), pg_temp.d(5), 9);
select throws_ok(format($f$select pg_temp.as_wf($g$delete from public.zz_docs where id = %L$g$)$f$, md5('d3')::uuid), 'NL010', null, 'deleting a document dated in a locked month is refused');
select is((select count(*)::int from public.zz_docs where id = md5('d3')::uuid), 1, 'and the refused delete removed nothing');
select lives_ok(format($f$select pg_temp.as_wf($g$delete from public.zz_docs where id = %L$g$)$f$, md5('del')::uuid), 'deleting a document in an open month works');
select is((select count(*)::int from public.zz_docs where id = md5('del')::uuid), 0, 'and the row is actually gone (the guard did not turn the delete into a silent no-op)');

-- ── 8. the trial balance ──────────────────────────────────────────────────────────────────────────────────────────────
select is((select sum(debit) - sum(credit) from ledger.trial_balance where corporation_id = tests.corp('A1')), 0.00, 'the trial balance of A1 sums to zero after the scripted sequence');
select is((select count(*)::int from (select journal_entry_id from ledger.journal_lines where corporation_id = tests.corp('A1')
           group by journal_entry_id having sum(debit) <> sum(credit) or count(*) < 2) x), 0, 'every posted entry balances and has at least two lines');
select is((select sum(debit) - sum(credit) from ledger.journal_lines), 0.00, 'and the whole ledger sums to zero');

select * from finish();
rollback;
