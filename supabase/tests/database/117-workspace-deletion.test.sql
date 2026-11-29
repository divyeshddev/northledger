-- Privacy operations: owner-initiated workspace deletion. Grace period and cancel, the retention rule for statutory records, the
-- daily job, the guards on the destructive step, and that erasure removes exactly one workspace and keeps the audit trail.
begin;
select no_plan();
select tests.build_world();
create function pg_temp.d(n integer) returns date language sql as $$ select (date_trunc('month', current_date) + n * interval '1 month')::date + 3 $$;
create function pg_temp.cat(p_name text) returns uuid language sql security definer as $$ select id from public.expense_categories where corporation_id = tests.corp('A1') and name = p_name $$;
grant execute on function pg_temp.d(integer), pg_temp.cat(text) to public;
select tests.add_mfa_factor(tests.u('alice'));
select tests.add_mfa_factor(tests.u('bob'));

-- a posted ledger entry in workspace A (so A holds statutory records); B holds none
insert into public.corporation_gst_registrations (workspace_id, corporation_id, registered, gst_hst_number, filing_frequency, effective_from)
  values (tests.ws('A'), tests.corp('A1'), true, '123456789RT0001', 'quarterly', date '2020-01-01');
insert into public.bank_accounts (id, corporation_id, name, account_type) values (md5('b1')::uuid, tests.corp('A1'), 'Chequing', 'chequing');
select tests.login_as_service();
select tests.post_expense(tests.u('alice'), tests.corp('A1'),
  workflow.save_expense_draft(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object('client_request_id', md5('e1')::uuid, 'expense_date', pg_temp.d(0),
    'description', 'e1', 'category_id', pg_temp.cat('Office supplies'), 'amount_before_tax', '100.00', 'tax_amount', '13.00', 'total_amount', '113.00', 'tax_code', 'gst_hst',
    'expense_amount', '100.00', 'itc_amount', '13.00', 'personal_amount', '0.00', 'paid_by_type', 'bank_account', 'paid_by_bank_account_id', md5('b1')::uuid)));
select tests.logout();

-- ── who may ask ───────────────────────────────────────────────────────────────────────────────
select tests.login_as(tests.u('carol'), 'aal2');
select throws_ok($$select public.request_workspace_deletion(tests.ws('A'), 'Workspace A', true)$$, '42501', null, 'an Admin cannot request deletion (Owner only)');
select tests.logout();
select tests.login_as(tests.u('alice'));
select throws_ok($$select public.request_workspace_deletion(tests.ws('A'), 'Workspace A', true)$$, 'NL001', null, 'it needs a recent MFA session');
select tests.logout();
select tests.login_as(tests.u('alice'), 'aal2');
select throws_ok($$select public.request_workspace_deletion(tests.ws('B'), 'Workspace B', true)$$, 'P0002', null, 'another tenant looks like it does not exist');
select throws_ok($$select public.request_workspace_deletion(tests.ws('A'), 'Workspace A', false)$$, '22023', null, 'the export prompt must be acknowledged');
select throws_ok($$select public.request_workspace_deletion(tests.ws('A'), 'workspace a', true)$$, '22023', null, 'the workspace name must be typed exactly');
select is(public.workspace_deletion_status(tests.ws('A')) ->> 'status', 'none', 'no request yet');
select ok((public.workspace_deletion_status(tests.ws('A')) ->> 'retention_until') is not null, 'the retention date is shown before asking (statutory records exist)');

-- ── request, grace, cancel ─────────────────────────────────────────────────────────────────────
select is(public.request_workspace_deletion(tests.ws('A'), 'Workspace A', true) ->> 'status', 'requested', 'the owner can request deletion');
select is((select status from public.workspaces where id = tests.ws('A')), 'closed', 'the workspace is read-only at once');
select throws_ok($$select public.request_workspace_deletion(tests.ws('A'), 'Workspace A', true)$$, '42501', null, 'a second request is refused');
select is(public.workspace_deletion_status(tests.ws('A')) ->> 'can_cancel', 'true', 'it can be cancelled during grace');
select lives_ok($$select public.cancel_workspace_deletion(tests.ws('A'))$$, 'the owner cancels');
select is((select status from public.workspaces where id = tests.ws('A')), 'active', 'the previous status is restored');
select throws_ok($$select public.cancel_workspace_deletion(tests.ws('A'))$$, 'P0002', null, 'nothing is left to cancel');
select lives_ok($$select public.request_workspace_deletion(tests.ws('A'), 'Workspace A', true)$$, 'it can be requested again after a cancel');
select tests.logout();
select tests.login_as(tests.u('bob'), 'aal2');
select lives_ok($$select public.request_workspace_deletion(tests.ws('B'), 'Workspace B', true)$$, 'workspace B (no ledger entries) is requested too');
select tests.logout();

-- ── the job: nothing moves during grace ───────────────────────────────────────────────────────
select tests.login_as_service();
select is(workflow.run_workspace_deletions() ->> 'sealed', '0', 'the job does nothing while grace runs');
select tests.logout();
update platform.workspace_deletions set grace_ends_at = now() - interval '1 minute';
select tests.login_as_service();
select is(workflow.run_workspace_deletions(), '{"sealed":1,"erasure_due":1}'::jsonb, 'after grace: A is sealed (records), B is due (nothing to retain)');
select tests.logout();
select is((select status from platform.workspace_deletions where workspace_id = tests.ws('A')), 'sealed', 'A is sealed');
select is((select status from platform.workspace_deletions where workspace_id = tests.ws('B')), 'erasure_due', 'B is erasure_due');
select ok((select retention_until > current_date + interval '5 years' from platform.workspace_deletions where workspace_id = tests.ws('A')),
  'A is kept for six years after its latest fiscal year end');
select tests.login_as(tests.u('alice'), 'aal2');
select throws_ok($$select public.cancel_workspace_deletion(tests.ws('A'))$$, 'P0002', null, 'a sealed deletion can no longer be cancelled');
select tests.logout();

-- ── the destructive step is guarded ────────────────────────────────────────────────────────────
select tests.login_as_service();
select throws_ok($$select workflow.erase_workspace(tests.ws('A'))$$, '42501', null, 'a sealed workspace cannot be erased');
select throws_ok($$select workflow.erase_workspace(tests.ws('B'))$$, '42501', null, 'B cannot be erased before its files are gone');
select throws_ok($$select workflow.workspace_storage_paths(tests.ws('A'), null, 10)$$, 'P0002', null, 'file paths are listed only for a due deletion');
select is(jsonb_array_length(workflow.workspace_storage_paths(tests.ws('B'), null, 10)), 1, 'B lists its stored file for deletion');
select is(workflow.workspace_erasure_due(), jsonb_build_array(tests.ws('B')), 'B is in the queue');
select lives_ok($$select workflow.mark_workspace_storage_purged(tests.ws('B'))$$, 'the server records that the files are gone');
select throws_ok($$select workflow.erase_workspace(tests.ws('A'))$$, '42501', null, 'A is still protected by the retention rule');
select is(workflow.erase_workspace(tests.ws('B')) ->> 'erased', 'true', 'B is erased');
select is(workflow.workspace_erasure_due(), '[]'::jsonb, 'B has left the queue');
select tests.logout();

-- ── erasure removed B and only B; the audit trail and the tombstone remain ─────────────────────
select is((select count(*)::int from public.workspaces where id = tests.ws('B')), 0, 'the workspace row is gone');
select is((select count(*)::int from public.corporations where workspace_id = tests.ws('B')), 0, 'its corporation is gone');
select is((select count(*)::int from public.documents where workspace_id = tests.ws('B')), 0, 'its documents are gone');
select is((select count(*)::int from public.workspace_members where workspace_id = tests.ws('B')), 0, 'its members are gone');
select is((select count(*)::int from public.workspaces where id = tests.ws('A')), 1, 'workspace A is untouched');
select ok((select count(*) > 0 from public.documents where workspace_id = tests.ws('A')), 'A keeps its documents');
select is((select status from platform.workspace_deletions where workspace_id = tests.ws('B')), 'erased', 'the tombstone says erased');
select is((select count(*)::int from audit.audit_logs where workspace_id = tests.ws('B') and action = 'workspace.erased'), 1, 'the erasure is audited');
select ok((select count(*) > 0 from audit.audit_logs where workspace_id = tests.ws('B') and action = 'workspace.deletion_requested'), 'the earlier audit rows remain');

-- ── the exemption is narrow: a flag naming another workspace does not unlock this one's ledger ─────────────────────
select ok((select count(*) > 0 from ledger.journal_lines where workspace_id = tests.ws('A')), 'A has ledger lines');
select set_config('nl.erasure_workspace', tests.ws('B')::text, true);
select throws_matching($$delete from ledger.journal_lines where workspace_id = tests.ws('A')$$, 'immutable', 'a flag for another workspace does not unlock the ledger');
select set_config('nl.erasure_workspace', '', true);
select throws_matching($$delete from ledger.journal_lines where workspace_id = tests.ws('A')$$, 'immutable', 'with no flag the ledger stays append-only');
-- every row-level trigger that fires on DELETE carries the exemption clause (a later migration that forgets it fails here)
select is_empty($$
  select g.tgrelid::regclass::text || '.' || g.tgname from pg_trigger g join pg_class c on c.oid = g.tgrelid
   where not g.tgisinternal and g.tgparentid = 0 and (g.tgtype & 1) = 1 and (g.tgtype & 8) = 8
     and c.relnamespace::regnamespace::text in ('public', 'ledger')
     and exists (select 1 from pg_attribute a where a.attrelid = g.tgrelid and a.attname in ('workspace_id') and not a.attisdropped)
     and (pg_get_triggerdef(g.oid) not like '%nl.erasure_workspace%' or pg_get_triggerdef(g.oid) not ilike '%current_user = ''postgres''%')
$$, 'every DELETE trigger on public and ledger carries the erasure exemption (workspace match and current_user = postgres)');

-- ── retention elapsed: A (with ledger entries) becomes due and is erased; nothing of it is left ──────────────────────
update platform.workspace_deletions set retention_until = current_date - 1 where workspace_id = tests.ws('A');
select tests.login_as_service();
select is(workflow.run_workspace_deletions() ->> 'erasure_due', '1', 'once the retention date has passed A is due');
select lives_ok($$select workflow.mark_workspace_storage_purged(tests.ws('A'))$$, 'files recorded as gone');
select is(workflow.erase_workspace(tests.ws('A')) ->> 'erased', 'true', 'A, with its posted ledger, is erased');
select tests.logout();
select is((select count(*)::int from ledger.journal_entries where workspace_id = tests.ws('A')), 0, 'its journal entries are gone');
select is((select count(*)::int from ledger.journal_lines where workspace_id = tests.ws('A')), 0, 'its journal lines are gone');
select is((select count(*)::int from ledger.accounts where workspace_id = tests.ws('A')), 0, 'its accounts are gone');
select is((select count(*)::int from public.workspaces where id in (tests.ws('A'), tests.ws('B'))), 0, 'both workspaces are gone');
select is((select count(*)::int from public.expenses where workspace_id = tests.ws('A')), 0, 'its expenses are gone');
select ok((select (metadata -> 'rows_by_table') ? 'ledger.journal_lines' from audit.audit_logs where workspace_id = tests.ws('A') and action = 'workspace.erased'),
  'the one surviving audit record carries row counts per table');
-- completeness: no catalogued tenant row of the erased workspaces remains
select is_empty($$
  select t.table_name from ref.table_classes t
   where t.class not in ('global_reference', 'audit') and t.table_name not in ('platform.workspace_deletions')
     and exists (select 1 from pg_attribute a where a.attrelid = t.table_name::regclass and a.attname = 'workspace_id' and not a.attisdropped)
     and case when exists (select 1 from pg_attribute a where a.attrelid = t.table_name::regclass and a.attname = 'workspace_id' and not a.attisdropped) then (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %s where workspace_id in (%L, %L)', t.table_name::regclass, tests.ws('A'), tests.ws('B')), false, true, '')))[1]::text::int else 0 end > 0
$$, 'no catalogued table holds a row of an erased workspace');
-- erasure leaves no sync tombstones behind: the delete triggers that write them are exempt while a workspace is erased (D-151)
select is_empty($$select 1 from ops.sync_deletions s where not exists (select 1 from public.corporations c where c.id = s.corporation_id)$$,
  'no sync tombstone is left for a corporation that was erased');
select is_empty($$
  select g.tgname from pg_trigger g join pg_class c on c.oid = g.tgrelid
   where not g.tgisinternal and g.tgparentid = 0 and (g.tgtype & 1) = 1 and (g.tgtype & 8) = 8
     and c.relnamespace::regnamespace::text in ('public', 'ledger')
     and exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'workspace_id' and not a.attisdropped)
     and pg_get_triggerdef(g.oid) not like '%nl.erasure_workspace%'
$$, 'every DELETE row trigger on a workspace table has the erasure exemption');
-- the table is closed to every API role
select tests.login_as(tests.u('alice'), 'aal2');
select throws_ok($$select * from platform.workspace_deletions$$, '42501', null, 'no API role can read the deletion table');
select tests.logout();
select * from finish();
rollback;
