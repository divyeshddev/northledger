-- Phase 9: delete tombstones for sync: recorded on delete, scoped to the corporation, readable only with corporation access.
begin;
select no_plan();
select tests.build_world();

select is((select count(*)::int from pg_trigger where tgname in ('invoices_record_deletion', 'expenses_record_deletion', 'time_entries_record_deletion') and not tgisinternal), 3,
  'invoices, expenses and time entries record their deletes');

-- the trigger function, exercised on a throw-away table that has the same columns it reads
create temp table zz_rows (id uuid primary key, corporation_id uuid not null);
create trigger zz_rows_record_deletion after delete on zz_rows for each row execute function private.record_deletion();
insert into zz_rows values (md5('z1')::uuid, tests.corp('A1'));
select throws_ok($$delete from zz_rows$$, '23514', null, 'the trigger records only invoices, expenses and time entries (another table name violates the allowlist check)');

select is(workflow.sync_deletions(tests.u('alice'), tests.corp('A1'), null)->'items', '[]'::jsonb, 'nothing deleted yet');
select throws_ok($$select workflow.sync_deletions(tests.u('bob'), tests.corp('A1'), null)$$, 'P0002', null, 'a user without access to the corporation gets not found');
select throws_ok($$select workflow.sync_deletions(null, tests.corp('A1'), null)$$, 'P0002', null, 'no actor is not found');

insert into ops.sync_deletions (corporation_id, table_name, row_id, deleted_at) values
  (tests.corp('A1'), 'invoices', md5('i1')::uuid, now() - interval '2 days'),
  (tests.corp('A1'), 'time_entries', md5('t1')::uuid, now() - interval '1 hour'),
  (tests.corp('B1'), 'expenses', md5('e1')::uuid, now() - interval '1 hour');
select is(jsonb_array_length(workflow.sync_deletions(tests.u('alice'), tests.corp('A1'), null)->'items'), 2, 'both of A1''s deletions are listed, not B1''s');
select is(jsonb_array_length(workflow.sync_deletions(tests.u('alice'), tests.corp('A1'), now() - interval '1 day')->'items'), 1, 'since filters');
select is(workflow.sync_deletions(tests.u('alice'), tests.corp('A1'), null)->'items'->0->>'table', 'invoices', 'oldest first');

select tests.login_as(tests.u('alice'));
select throws_ok($$select * from ops.sync_deletions$$, '42501', null, 'a signed-in user cannot read the table directly');
select tests.logout();
select * from finish();
rollback;
