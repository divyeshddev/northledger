-- Phase 3 business tables, as the Data API and the user RPCs see them: role matrix, cross-tenant and cross-corporation
-- references, mass assignment, the archive and time-entry rules, primary contact, GST/HST and payroll history, shareholdings,
-- opening balances, documents, audit and read-only workspaces. World: tests.build_world() (see 000-setup-helpers.sql).
begin;
select plan(225);
select tests.build_world();

-- ── fixtures (as postgres) ────────────────────────────────────────────────────────────────────────────────────────
insert into public.clients (id, corporation_id, name) values
  (md5('c1')::uuid, tests.corp('A1'), 'Acme'),
  (md5('c1b')::uuid, tests.corp('A1'), 'Beta'),
  (md5('c2')::uuid, tests.corp('A2'), 'A2 client'),
  (md5('cb')::uuid, tests.corp('B1'), 'B client');
insert into public.contracts (id, corporation_id, client_id, contract_number, title, contract_type, billing_model, hourly_rate, fixed_amount, daily_rate, status) values
  (md5('k-hours')::uuid, tests.corp('A1'), md5('c1')::uuid, 'C-0001', 'Hourly work', 'hourly', 'time_hours', 150, null, null, 'active'),
  (md5('k-days')::uuid, tests.corp('A1'), md5('c1')::uuid, 'C-0002', 'Daily work', 'daily', 'time_days', null, null, 1200, 'active'),
  (md5('k-fixed')::uuid, tests.corp('A1'), md5('c1')::uuid, 'C-0003', 'Fixed work', 'fixed', 'fixed', null, 9000, null, 'active'),
  (md5('k-a2')::uuid, tests.corp('A2'), md5('c2')::uuid, 'C-0001', 'A2 work', 'hourly', 'time_hours', 100, null, null, 'active'),
  (md5('k-b')::uuid, tests.corp('B1'), md5('cb')::uuid, 'C-0001', 'B work', 'hourly', 'time_hours', 100, null, null, 'active');
insert into public.suppliers (id, corporation_id, name) values (md5('s1')::uuid, tests.corp('A1'), 'Staples'), (md5('sb')::uuid, tests.corp('B1'), 'B supplier');
insert into public.bank_accounts (id, corporation_id, name, account_type, last_four) values
  (md5('ba1')::uuid, tests.corp('A1'), 'Chequing', 'chequing', '1234'), (md5('bab')::uuid, tests.corp('B1'), 'B bank', 'chequing', '9999');
insert into public.shareholders (id, corporation_id, name) values
  (md5('sh1')::uuid, tests.corp('A1'), 'Sam Owner'), (md5('shb')::uuid, tests.corp('B1'), 'B holder');
insert into public.time_entries (id, corporation_id, contract_id, entry_date, quantity, unit, is_billable) values
  (md5('t1')::uuid, tests.corp('A1'), md5('k-hours')::uuid, '2026-11-02', 7.5, 'hours', true);

-- ── 1. parent references cannot cross corporations (composite foreign keys), for every child table ────────────────
-- as postgres: the constraint itself, independent of RLS
select throws_ok($$insert into public.client_contacts (corporation_id, client_id, name) values (tests.corp('A1'), md5('c2')::uuid, 'X')$$,
  '23503', null, 'a contact cannot point at a client of another corporation');
select throws_ok($$insert into public.contracts (corporation_id, client_id, contract_number, title, contract_type, billing_model, hourly_rate)
  values (tests.corp('A1'), md5('cb')::uuid, 'C-9', 'X', 'hourly', 'time_hours', 1)$$, '23503', null, 'a contract cannot point at a client of another workspace');
select throws_ok($$insert into public.time_entries (corporation_id, contract_id, entry_date, quantity, unit)
  values (tests.corp('A1'), md5('k-a2')::uuid, '2026-11-02', 1, 'hours')$$, 'P0002', null, 'a time entry cannot point at a contract of another corporation (same workspace): not found');
select throws_ok($$insert into public.client_documents (corporation_id, client_id, document_id)
  values (tests.corp('A1'), md5('c1')::uuid, (select id from public.documents where file_name = 'a2-doc.pdf'))$$, '23503', null, 'a client document link cannot point at a document of another corporation');
select throws_ok($$insert into public.contract_documents (corporation_id, contract_id, document_id)
  values (tests.corp('A1'), md5('k-hours')::uuid, (select id from public.documents where file_name = 'b1-doc.pdf'))$$, '23503', null, 'a contract document link cannot point at a document of another workspace');
select throws_ok($$insert into public.shareholdings (workspace_id, corporation_id, shareholder_id, share_class, ownership_percentage, effective_from)
  values (tests.ws('A'), tests.corp('A1'), md5('shb')::uuid, 'Common', 50, '2026-01-01')$$, '23503', null, 'a shareholding cannot point at a shareholder of another corporation');
insert into public.opening_balance_sets (id, workspace_id, corporation_id, as_of_date) values (md5('obs')::uuid, tests.ws('A'), tests.corp('A1'), '2026-01-01');
select throws_ok($$insert into public.opening_balance_lines (corporation_id, opening_balance_set_id, line_type, amount, bank_account_id) values (tests.corp('A1'), md5('obs')::uuid, 'bank_balance', 5, md5('bab')::uuid)$$,
  '23503', null, 'an opening-balance line cannot point at a bank account of another corporation');
select throws_ok($$insert into public.opening_balance_lines (corporation_id, opening_balance_set_id, line_type, amount, shareholder_id)
  values (tests.corp('A1'), md5('obs')::uuid, 'shareholder_loan_owed_to_shareholder', 5, md5('shb')::uuid)$$, '23503', null, 'nor a shareholder of another corporation');
select throws_ok($$insert into public.contracts (corporation_id, client_id, contract_number, title, contract_type, billing_model, hourly_rate)
  values (tests.corp('A2'), md5('c1')::uuid, 'C-9', 'X', 'hourly', 'time_hours', 1)$$, '23503', null, 'a contract in A2 cannot use a client of A1');
select throws_ok($$update public.contracts set corporation_id = tests.corp('A2') where id = md5('k-hours')::uuid$$, '42501', null, 'a row cannot be moved to another corporation (tenant column guard)');
select throws_ok($$update public.clients set workspace_id = tests.ws('B') where id = md5('c1')::uuid$$, '42501', null, 'nor to another workspace');

-- the same through the user's session: the parent is in another corporation the user cannot even see
select tests.login_as(tests.u('alice'));
select throws_ok($$insert into public.client_contacts (corporation_id, client_id, name) values (tests.corp('A1'), md5('cb')::uuid, 'X')$$,
  '23503', null, 'as a user: a contact for a client of another workspace is refused by the foreign key, not by luck');
select throws_ok($$insert into public.time_entries (corporation_id, contract_id, entry_date, quantity, unit) values (tests.corp('A1'), md5('k-b')::uuid, '2026-11-02', 1, 'hours')$$,
  'P0002', null, 'as a user: time on a contract of another workspace is refused (not found)');
select tests.logout();

-- ── 2. who can read and write what (role matrix) ───────────────────────────────────────────────────────────────────
select tests.login_as(tests.u('dave'));   -- bookkeeper, A1 only
select lives_ok($$insert into public.clients (corporation_id, name) values (tests.corp('A1'), 'Dave client')$$, 'bookkeeper creates a client');
select lives_ok($$insert into public.client_contacts (corporation_id, client_id, name) values (tests.corp('A1'), md5('c1')::uuid, 'Pat')$$, 'bookkeeper creates a contact');
select lives_ok($$insert into public.suppliers (corporation_id, name) values (tests.corp('A1'), 'Dave supplier')$$, 'bookkeeper creates a supplier');
select lives_ok($$insert into public.time_entries (corporation_id, contract_id, entry_date, quantity, unit, is_billable) values (tests.corp('A1'), md5('k-hours')::uuid, '2026-11-03', 2, 'hours', true)$$, 'bookkeeper logs time');
select throws_ok($$insert into public.contracts (corporation_id, client_id, contract_number, title, contract_type, billing_model, hourly_rate) values (tests.corp('A1'), md5('c1')::uuid, 'C-77', 'X', 'hourly', 'time_hours', 1)$$,
  '42501', null, 'bookkeeper cannot create a contract (contract.write is Owner and Admin)');
select results_eq($$with u as (update public.contracts set title = 'x' where id = md5('k-hours')::uuid returning 1) select count(*)::int from u$$, array[0], 'nor edit one (the UPDATE policy hides the row: zero rows)');
select results_eq($$select count(*)::int from public.contracts$$, array[3], 'but reads the contracts of A1');
select throws_ok($$insert into public.shareholders (corporation_id, name) values (tests.corp('A1'), 'No')$$, '42501', null, 'bookkeeper cannot create a shareholder');
select results_eq($$select count(*)::int from public.shareholders$$, array[0], 'and cannot read shareholders (shareholder.read is Owner, Admin, Accountant)');
select results_eq($$select count(*)::int from public.bank_accounts$$, array[1], 'bookkeeper reads bank account records');
select throws_ok($$insert into public.bank_accounts (corporation_id, name, account_type) values (tests.corp('A1'), 'No', 'chequing')$$, '42501', null, 'but cannot write them (bank_account.write is Owner, Admin, Accountant)');
select throws_ok($$select public.save_opening_balances(tests.corp('A1'), '2026-01-01', false, '[]')$$, '42501', null, 'bookkeeper cannot save opening balances');
select throws_ok($$select public.set_gst_registration(tests.corp('A1'), true, '123456789RT0001', 'monthly', '2026-01-01')$$, '42501', null, 'nor GST/HST settings');
select throws_ok($$select public.set_shareholding(tests.corp('A1'), md5('sh1')::uuid, 'Common', true, 100, '2026-01-01')$$, '42501', null, 'nor shareholdings');
select throws_ok($$select public.set_onboarding_step(tests.corp('A1'), 'tax', 'done')$$, '42501', null, 'nor onboarding steps');
select lives_ok($$select public.update_document(tests.corp('A1'), (select id from public.documents where file_name = 'a1-open.pdf'), '{"tags":["x"]}')$$, 'bookkeeper edits document details (document.write)');
select tests.logout();

select tests.login_as(tests.u('erin'));   -- viewer
select results_eq($$select count(*)::int from public.clients where corporation_id = tests.corp('A1')$$, array[3], 'viewer reads clients');
select throws_ok($$insert into public.clients (corporation_id, name) values (tests.corp('A1'), 'No')$$, '42501', null, 'viewer cannot create a client');
select throws_ok($$insert into public.time_entries (corporation_id, contract_id, entry_date, quantity, unit) values (tests.corp('A1'), md5('k-hours')::uuid, '2026-11-02', 1, 'hours')$$, '42501', null, 'viewer cannot log time');
select results_eq($$with d as (delete from public.client_contacts where client_id = md5('c1')::uuid returning 1) select count(*)::int from d$$, array[0], 'viewer deletes zero contacts');
select results_eq($$select count(*)::int from public.bank_accounts$$, array[0], 'viewer cannot read bank account records');
select results_eq($$select count(*)::int from public.opening_balance_sets$$, array[0], 'viewer reads no opening balances');
select results_eq($$select count(*)::int from public.corporation_gst_registrations$$, array[0], 'viewer sees the (empty) GST history of a corporation they belong to');
select tests.logout();

select tests.login_as(tests.u('frank'));   -- accountant, all
select results_eq($$select count(*)::int from public.shareholders where corporation_id = tests.corp('A1')$$, array[1], 'accountant reads shareholders');
select lives_ok($$insert into public.shareholders (corporation_id, name) values (tests.corp('A1'), 'Frank holder')$$, 'accountant creates a shareholder');
select lives_ok($$insert into public.bank_accounts (corporation_id, name, account_type, last_four) values (tests.corp('A1'), 'Visa', 'credit_card', '4242')$$, 'accountant creates a bank account record');
select throws_ok($$insert into public.clients (corporation_id, name) values (tests.corp('A1'), 'No')$$, '42501', null, 'accountant cannot create a client (no new Accountant powers)');
select lives_ok($$select public.save_opening_balances(tests.corp('A1'), '2026-01-01', true, '[]')$$, 'accountant saves opening balances (deferred to the accountant)');
select tests.logout();

-- ── 3. tenants: another workspace sees nothing and writes nothing; client-supplied identity is refused ─────────────────
select tests.login_as(tests.u('bob'));
select results_eq($$select (select count(*) from public.clients where corporation_id <> tests.corp('B1'))::int$$, array[0], 'bob reads no client of workspace A');
select results_eq($$select count(*)::int from public.clients$$, array[1], 'bob reads his own client only');
select throws_ok($$insert into public.clients (corporation_id, name) values (tests.corp('A1'), 'Intruder')$$, '42501', null, 'bob cannot create a client in A1');
select throws_ok($$insert into public.time_entries (corporation_id, contract_id, entry_date, quantity, unit) values (tests.corp('A1'), md5('k-hours')::uuid, '2026-11-02', 1, 'hours')$$, 'P0002', null, 'bob cannot log time in A1 (the contract is not found for him)');
select results_eq($$with u as (update public.clients set name = 'hijack' where id = md5('c1')::uuid returning 1) select count(*)::int from u$$, array[0], 'bob updates zero rows of A1 clients (invisible)');
select results_eq($$with d as (delete from public.time_entries where id = md5('t1')::uuid returning 1) select count(*)::int from d$$, array[0], 'and deletes zero time entries of A1');
select throws_ok($$select public.update_document(tests.corp('A1'), (select id from public.documents where file_name = 'a1-open.pdf'), '{"tags":["x"]}')$$, 'P0002', null, 'bob cannot edit a document of A1');
select throws_ok($$select public.set_gst_registration(tests.corp('A1'), false, null, null, '2026-01-01')$$, 'P0002', null, 'bob cannot touch GST settings of A1');
select throws_ok($$insert into public.clients (corporation_id, workspace_id, name) values (tests.corp('B1'), tests.ws('A'), 'Forged')$$, '42501', null, 'a client cannot supply workspace_id (no column grant)');
select throws_ok($$insert into public.clients (corporation_id, name, created_by) values (tests.corp('B1'), 'Forged', tests.u('alice'))$$, '42501', null, 'nor created_by');
select throws_ok($$insert into public.clients (id, corporation_id, name) values (gen_random_uuid(), tests.corp('B1'), 'Forged')$$, '42501', null, 'nor an id');
select throws_ok($$update public.time_entries set status = 'invoiced' where id = md5('t1')::uuid$$, '42501', null, 'status of a time entry is not writable');
select tests.logout();

select tests.login_as(tests.u('mallory'));
select results_eq($$select ((select count(*) from public.clients) + (select count(*) from public.contracts) + (select count(*) from public.time_entries)
  + (select count(*) from public.suppliers) + (select count(*) from public.shareholders) + (select count(*) from public.bank_accounts)
  + (select count(*) from public.client_contacts) + (select count(*) from public.opening_balance_sets) + (select count(*) from public.corporation_gst_methods))::text$$, array['0'], 'a user in no workspace reads nothing');
select tests.logout();
select tests.login_as_anon();
select throws_ok($$select count(*) from public.clients$$, '42501', null, 'anon cannot read clients');
select tests.logout();

-- ── 4. mass assignment on update ───────────────────────────────────────────────────────────────────────────────────────
select tests.login_as(tests.u('carol'));   -- admin
select throws_ok($$update public.clients set corporation_id = tests.corp('A2') where id = md5('c1')::uuid$$, '42501', null, 'corporation_id is not writable on update');
select throws_ok($$update public.clients set created_by = tests.u('carol') where id = md5('c1')::uuid$$, '42501', null, 'created_by is not writable');
select throws_ok($$update public.clients set updated_at = now() - interval '1 year' where id = md5('c1')::uuid$$, '42501', null, 'updated_at is not writable');
select lives_ok($$update public.clients set notes = 'hello' where id = md5('c1')::uuid$$, 'a normal edit works');
select tests.logout();
select is((select updated_by from public.clients where id = md5('c1')::uuid), tests.u('carol'), 'updated_by is stamped from the session, not the request');

-- ── 5. archive is its own capability ────────────────────────────────────────────────────────────────────────────────────
select tests.login_as(tests.u('dave'));
select throws_ok($$update public.clients set status = 'archived' where id = md5('c1b')::uuid$$, '42501', null, 'a bookkeeper cannot archive a client');
select throws_ok($$insert into public.clients (corporation_id, name, status) values (tests.corp('A1'), 'Born archived', 'archived')$$, '42501', null, 'nor insert one already archived');
select throws_ok($$update public.suppliers set status = 'archived' where id = md5('s1')::uuid$$, '42501', null, 'nor archive a supplier');
select tests.logout();
select tests.login_as(tests.u('carol'));
select lives_ok($$update public.clients set status = 'archived' where id = md5('c1b')::uuid$$, 'an admin archives a client');
select lives_ok($$update public.suppliers set status = 'archived' where id = md5('s1')::uuid$$, 'and a supplier');
select lives_ok($$update public.contracts set status = 'archived' where id = md5('k-fixed')::uuid$$, 'and a contract');
select tests.logout();
select tests.login_as(tests.u('dave'));
select throws_ok($$update public.clients set status = 'active' where id = md5('c1b')::uuid$$, '42501', null, 'a bookkeeper cannot restore either');
select lives_ok($$update public.clients set notes = 'still editable' where id = md5('c1b')::uuid$$, 'but can edit an archived client''s other fields');
select tests.logout();

-- ── 6. primary contact is kept by the database ─────────────────────────────────────────────────────────────────────────
select tests.login_as(tests.u('alice'));
select lives_ok($$insert into public.client_contacts (corporation_id, client_id, name) values (tests.corp('A1'), md5('c1b')::uuid, 'First')$$, 'first contact');
select lives_ok($$insert into public.client_contacts (corporation_id, client_id, name) values (tests.corp('A1'), md5('c1b')::uuid, 'Second')$$, 'second contact');
select results_eq($$select name from public.client_contacts where client_id = md5('c1b')::uuid and is_primary$$, array['First'], 'the first contact of a client is primary');
select lives_ok($$update public.client_contacts set is_primary = true where client_id = md5('c1b')::uuid and name = 'Second'$$, 'marking another primary');
select results_eq($$select name from public.client_contacts where client_id = md5('c1b')::uuid and is_primary$$, array['Second'], 'moves the flag (exactly one primary)');
select lives_ok($$insert into public.client_contacts (corporation_id, client_id, name, is_primary) values (tests.corp('A1'), md5('c1b')::uuid, 'Third', true)$$, 'inserting a primary');
select results_eq($$select count(*)::int from public.client_contacts where client_id = md5('c1b')::uuid and is_primary$$, array[1], 'still exactly one primary');
select lives_ok($$delete from public.client_contacts where client_id = md5('c1b')::uuid and name = 'Third'$$, 'deleting the primary');
select results_eq($$select count(*)::int from public.client_contacts where client_id = md5('c1b')::uuid and is_primary$$, array[1], 'promotes a remaining contact (the oldest; rows of one transaction tie on created_at)');
select tests.logout();

-- ── 7. time entries ──────────────────────────────────────────────────────────────────────────────────────────────────────
select tests.login_as(tests.u('dave'));
select throws_ok($$insert into public.time_entries (corporation_id, contract_id, entry_date, quantity, unit) values (tests.corp('A1'), md5('k-hours')::uuid, '2026-11-02', 1, 'days')$$, '22023', null, 'an hourly contract takes hours only');
select throws_ok($$insert into public.time_entries (corporation_id, contract_id, entry_date, quantity, unit) values (tests.corp('A1'), md5('k-days')::uuid, '2026-11-02', 4, 'hours')$$, '22023', null, 'a daily contract takes days only');
select throws_ok($$insert into public.time_entries (corporation_id, contract_id, entry_date, quantity, unit, is_billable) values (tests.corp('A1'), md5('k-fixed')::uuid, '2026-11-02', 1, 'hours', true)$$, '22023', null, 'billable time on a fixed contract is refused');
select throws_ok($$insert into public.time_entries (corporation_id, contract_id, entry_date, quantity, unit, is_billable) values (tests.corp('A1'), md5('k-fixed')::uuid, '2026-11-02', 1, 'hours', false)$$, '22023', null, 'and so is any time on an archived contract');
select tests.logout();
update public.contracts set status = 'active' where id = md5('k-fixed')::uuid;
select tests.login_as(tests.u('dave'));
select lives_ok($$insert into public.time_entries (corporation_id, contract_id, entry_date, quantity, unit, is_billable, description) values (tests.corp('A1'), md5('k-fixed')::uuid, '2026-11-02', 1, 'hours', false, 'planning')$$, 'non-billable time on a fixed contract is allowed');
select results_eq($$select status from public.time_entries where description = 'planning'$$, array['non_billable'], 'its status is derived: non_billable');
select results_eq($$select status from public.time_entries where id = md5('t1')::uuid$$, array['unbilled'], 'a billable entry is unbilled');
select lives_ok($$update public.time_entries set is_billable = false where id = md5('t1')::uuid$$, 'toggling billable');
select results_eq($$select status from public.time_entries where id = md5('t1')::uuid$$, array['non_billable'], 'moves the derived status with it');
select throws_ok($$insert into public.time_entries (corporation_id, contract_id, entry_date, quantity, unit) values (tests.corp('A1'), md5('k-hours')::uuid, '2026-11-02', 0, 'hours')$$, '23514', null, 'zero quantity is refused');
select throws_ok($$insert into public.time_entries (corporation_id, contract_id, entry_date, quantity, unit) values (tests.corp('A1'), md5('k-hours')::uuid, '2026-11-02', 24.01, 'hours')$$, '23514', null, 'more than 24 hours in an entry is refused');
select throws_ok($$insert into public.time_entries (corporation_id, contract_id, entry_date, quantity, unit) values (tests.corp('A1'), md5('k-days')::uuid, '2026-11-02', 1.5, 'days')$$, '23514', null, 'more than one day in an entry is refused');
select lives_ok($$insert into public.time_entries (corporation_id, contract_id, entry_date, quantity, unit, client_request_id) values (tests.corp('A1'), md5('k-hours')::uuid, '2026-11-04', 3, 'hours', md5('req1')::uuid)$$, 'an entry with a client request id');
select throws_ok($$insert into public.time_entries (corporation_id, contract_id, entry_date, quantity, unit, client_request_id) values (tests.corp('A1'), md5('k-hours')::uuid, '2026-11-04', 3, 'hours', md5('req1')::uuid)$$, '23505', null, 'a replay with the same client request id is a unique violation (the API turns it into the existing row)');
select tests.logout();

-- an invoiced entry (set by the Phase 4 workflow, simulated here with a temporary grant) is frozen for everyone else
grant select, update on public.time_entries to nl_workflow;
create policy zz_workflow on public.time_entries for all to nl_workflow using (true) with check (true);
set local role nl_workflow;
update public.time_entries set status = 'invoiced', is_billable = true where id = md5('t1')::uuid;
reset role;
revoke select, update on public.time_entries from nl_workflow;
drop policy zz_workflow on public.time_entries;
select tests.login_as(tests.u('dave'));
select throws_ok($$update public.time_entries set quantity = 1 where id = md5('t1')::uuid$$, '42501', null, 'an invoiced time entry cannot be edited');
select throws_ok($$delete from public.time_entries where id = md5('t1')::uuid$$, '42501', null, 'nor deleted');
select tests.logout();
select throws_ok($$update public.time_entries set quantity = 1 where id = md5('t1')::uuid$$, '42501', null, 'not even by postgres');
select lives_ok($$delete from public.time_entries where description = 'planning'$$, 'an unbilled entry can be deleted (by its writer)');

-- ── 8. contract rules ──────────────────────────────────────────────────────────────────────────────────────────────────
select throws_ok($$insert into public.contracts (corporation_id, client_id, contract_number, title, contract_type, billing_model) values (tests.corp('A1'), md5('c1')::uuid, 'X1', 't', 'hourly', 'time_hours')$$, '23514', null, 'an hourly contract needs an hourly rate');
select throws_ok($$insert into public.contracts (corporation_id, client_id, contract_number, title, contract_type, billing_model, hourly_rate) values (tests.corp('A1'), md5('c1')::uuid, 'X2', 't', 'fixed', 'time_hours', 5)$$, '23514', null, 'type and billing model must agree');
select lives_ok($$insert into public.contracts (corporation_id, client_id, contract_number, title, contract_type, billing_model, hourly_rate) values (tests.corp('A1'), md5('c1')::uuid, 'X3', 't', 'custom', 'time_hours', 5)$$, 'a custom contract may use any model');
select throws_ok($$insert into public.contracts (corporation_id, client_id, contract_number, title, contract_type, billing_model, fixed_amount, hourly_rate) values (tests.corp('A1'), md5('c1')::uuid, 'X4', 't', 'fixed', 'fixed', 5, 5)$$, '23514', null, 'a rate the model does not use is not stored');
select throws_ok($$insert into public.contracts (corporation_id, client_id, contract_number, title, contract_type, billing_model, fixed_amount, start_date, end_date) values (tests.corp('A1'), md5('c1')::uuid, 'X5', 't', 'fixed', 'fixed', 5, '2026-05-01', '2026-04-01')$$, '23514', null, 'the end date cannot be before the start date');
select throws_ok($$insert into public.contracts (corporation_id, client_id, contract_number, title, contract_type, billing_model, fixed_amount, recurring_cadence) values (tests.corp('A1'), md5('c1')::uuid, 'X6', 't', 'fixed', 'fixed', 5, 'custom')$$, '23514', null, 'custom recurrence needs an interval');
select throws_ok($$insert into public.contracts (corporation_id, client_id, contract_number, title, contract_type, billing_model, fixed_amount, recurring_interval_days) values (tests.corp('A1'), md5('c1')::uuid, 'X7', 't', 'fixed', 'fixed', 5, 10)$$, '23514', null, 'an interval needs a custom cadence');
select throws_ok($$insert into public.contracts (corporation_id, client_id, contract_number, title, contract_type, billing_model, fixed_amount, renewal_reminder_days) values (tests.corp('A1'), md5('c1')::uuid, 'X8', 't', 'fixed', 'fixed', 5, 30)$$, '23514', null, 'a renewal reminder needs an end date');
select throws_ok($$insert into public.contracts (corporation_id, client_id, contract_number, title, contract_type, billing_model, fixed_amount) values (tests.corp('A1'), md5('c1')::uuid, 'C-0001', 't', 'fixed', 'fixed', 5)$$, '23505', null, 'contract numbers are unique per corporation');
select lives_ok($$insert into public.contracts (corporation_id, client_id, contract_number, title, contract_type, billing_model, fixed_amount) values (tests.corp('A2'), md5('c2')::uuid, 'C-0002', 't', 'fixed', 'fixed', 5)$$, 'and may repeat in another corporation');
select throws_ok($$insert into public.contracts (corporation_id, client_id, contract_number, title, contract_type, billing_model, hourly_rate) values (tests.corp('A1'), md5('c1')::uuid, 'X9', 't', 'hourly', 'time_hours', -1)$$, '23514', null, 'a negative rate is refused');

-- ── 9. read-only workspaces stop writes (the capability helper returns nothing) ────────────────────────────────────────
update public.workspaces set status = 'suspended' where id = tests.ws('A');
select tests.login_as(tests.u('alice'));
select results_eq($$select count(*)::int from public.clients where corporation_id = tests.corp('A1')$$, array[3], 'a suspended workspace is still readable');
select throws_ok($$insert into public.clients (corporation_id, name) values (tests.corp('A1'), 'While suspended')$$, '42501', null, 'but no client can be created in it');
select results_eq($$with u as (update public.clients set notes = 'x' where id = md5('c1')::uuid returning 1) select count(*)::int from u$$, array[0], 'or edited');
select results_eq($$with d as (delete from public.client_contacts where client_id = md5('c1')::uuid returning 1) select count(*)::int from d$$, array[0], 'or its contacts deleted');
select throws_ok($$select public.set_gst_registration(tests.corp('A1'), false, null, null, '2026-01-01')$$, '42501', null, 'nor GST settings changed');
select tests.logout();
update public.workspaces set status = 'active' where id = tests.ws('A');

-- ── 10. GST/HST registration, method and payroll history ───────────────────────────────────────────────────────────────
select tests.login_as(tests.u('alice'));
select lives_ok($$select public.set_gst_registration(tests.corp('A1'), true, '123456789rt0001', 'quarterly', '2026-02-15')$$, 'register for GST/HST (number is normalised)');
select results_eq($$select gst_hst_number from public.corporation_gst_registrations where corporation_id = tests.corp('A1')$$, array['123456789RT0001'], 'the number is stored upper-case');
select throws_ok($$select public.set_gst_registration(tests.corp('A1'), true, 'bad', 'monthly', '2026-03-01')$$, '23514', null, 'a malformed number is refused');
select throws_ok($$select public.set_gst_registration(tests.corp('A1'), true, '123456789RT0001', 'weekly', '2026-03-01')$$, '23514', null, 'an unknown frequency is refused');
select throws_ok($$select public.set_gst_registration(tests.corp('A1'), true, '123456789RT0001', 'monthly', '2026-01-01')$$, '22023', null, 'history is not rewritten: a start before the current record is refused');
select lives_ok($$select public.set_gst_registration(tests.corp('A1'), true, '123456789RT0001', 'monthly', '2026-07-01')$$, 'a later change closes the previous record');
select results_eq($$select effective_from::text || '..' || coalesce(effective_to::text, 'open') from public.corporation_gst_registrations where corporation_id = tests.corp('A1') order by effective_from$$,
  array['2026-02-15..2026-06-30', '2026-07-01..open'], 'the old record ends the day before the new one starts; one record is open');
select lives_ok($$select public.set_gst_registration(tests.corp('A1'), true, '123456789RT0001', 'annual', '2026-07-01')$$, 'the same start date corrects the open record in place');
select results_eq($$select count(*)::int from public.corporation_gst_registrations where corporation_id = tests.corp('A1')$$, array[2], 'without adding a row');
select lives_ok($$select public.set_gst_registration(tests.corp('A1'), true, '123456789RT0001', 'monthly', '2026-07-01')$$, 'back to monthly');
-- method
select throws_ok($$select public.set_gst_method(tests.corp('A1'), 'quick', '2026-01-01')$$, '22023', null, 'a method needs a registration in force on that date');
select throws_ok($$select public.set_gst_method(tests.corp('A1'), 'quick', '2026-07-15')$$, '22023', null, 'a monthly registration changes method only on the first of a month');
select lives_ok($$select public.set_gst_method(tests.corp('A1'), 'regular', '2026-07-01')$$, 'regular method from the first day of the registration record');
select lives_ok($$select public.set_gst_method(tests.corp('A1'), 'quick', '2026-09-01')$$, 'Quick Method from the first of a month');
select results_eq($$select method || ':' || effective_from::text || '..' || coalesce(effective_to::text, 'open') from public.corporation_gst_methods where corporation_id = tests.corp('A1') order by effective_from$$,
  array['regular:2026-07-01..2026-08-31', 'quick:2026-09-01..open'], 'the method is dated and looked up by document date');
select throws_ok($$select public.set_gst_method(tests.corp('A1'), 'regular', 'not-a-date')$$, '22007', null, 'a malformed date is refused');
select throws_ok($$select public.set_gst_registration(tests.corp('A1'), false, null, null, '2026-09-01')$$, '22023', null, 'deregistering on the very day a method starts is refused (it would leave the method open)');
select throws_ok($$select public.set_gst_registration(tests.corp('A1'), false, null, null, '2026-08-01')$$, '22023', null, 'and so is deregistering before a method that already started');
select lives_ok($$select public.set_gst_registration(tests.corp('A1'), false, null, null, '2026-12-01')$$, 'deregistering');
select results_eq($$select effective_to::text from public.corporation_gst_methods where method = 'quick' and corporation_id = tests.corp('A1')$$, array['2026-11-30'], 'ends the method with it');
select throws_ok($$select public.set_gst_registration(tests.corp('A1'), true, null, 'monthly', '2027-01-01')$$, '23514', null, 'a registered row needs a number');
-- exclusion constraints, independent of the function
select tests.logout();
select throws_ok($$insert into public.corporation_gst_registrations (workspace_id, corporation_id, registered, gst_hst_number, filing_frequency, effective_from, effective_to)
  values (tests.ws('A'), tests.corp('A1'), true, '123456789RT0001', 'monthly', '2026-09-01', '2026-10-01')$$, '23P01', null, 'overlapping registration ranges are refused by an exclusion constraint');
select lives_ok($$insert into public.corporation_gst_registrations (workspace_id, corporation_id, registered, gst_hst_number, filing_frequency, effective_from)
  values (tests.ws('A'), tests.corp('A2'), true, '123456789RT0001', 'monthly', '2026-09-01')$$, 'another corporation may hold the same dates');
-- quarterly periods follow the fiscal year: March year end, quarters start Apr, Jul, Oct, Jan
select tests.login_as(tests.u('alice'));
select lives_ok($$select public.update_corporation_settings(tests.corp('A2'), '{"fiscal_year_end_month":3,"fiscal_year_end_day":31}')$$, 'A2 gets a March 31 year end');
select lives_ok($$select public.set_gst_registration(tests.corp('A2'), true, '123456789RT0001', 'quarterly', '2026-09-01')$$, 'A2 re-registers as quarterly');
select throws_ok($$select public.set_gst_method(tests.corp('A2'), 'quick', '2026-11-01')$$, '22023', null, 'quarterly: November 1 is not a quarter start');
select lives_ok($$select public.set_gst_method(tests.corp('A2'), 'quick', '2027-01-01')$$, 'quarterly with a March year end: January 1 is');
select tests.logout();
select is(private.gst_period_start('quarterly', date '2026-11-20', 3, 31), date '2026-10-01', 'period start: quarterly, March year end, Nov 20 -> Oct 1');
select is(private.gst_period_start('quarterly', date '2026-04-01', 3, 31), date '2026-04-01', 'quarterly, first day of the fiscal year');
select is(private.gst_period_start('quarterly', date '2026-03-31', 3, 31), date '2026-01-01', 'quarterly, last day of the fiscal year');
select is(private.gst_period_start('annual', date '2026-11-20', 3, 31), date '2026-04-01', 'annual: the fiscal year start');
select is(private.gst_period_start('annual', date '2026-02-28', 2, 29), date '2025-03-01', 'annual with a February 29 year end in a common year');
select is(private.gst_period_start('monthly', date '2026-11-20', 3, 31), date '2026-11-01', 'monthly: the calendar month');
-- month-end year ends of every kind give clean quarters (a year end on the 29th to 31st that is NOT a month end is not supported: LEDGER/DECISIONS D-79)
select is(private.gst_period_start('quarterly', date '2026-11-20', 8, 31), date '2026-09-01', 'quarterly, August 31 year end: Nov 20 -> Sep 1');
select is(private.gst_period_start('quarterly', date '2026-08-31', 8, 31), date '2026-06-01', 'quarterly, August 31 year end: the last day of the year -> Jun 1');
select is(private.gst_period_start('quarterly', date '2026-06-01', 8, 31), date '2026-06-01', 'quarterly, August 31 year end: a quarter start -> itself');
select is(private.gst_period_start('quarterly', date '2026-05-31', 8, 31), date '2026-03-01', 'quarterly, August 31 year end: the day before a quarter start -> the previous quarter');
select is(private.gst_period_start('quarterly', date '2026-02-14', 11, 30), date '2025-12-01', 'quarterly, November 30 year end: Feb 14 -> Dec 1');
select is(private.gst_period_start('annual', date '2026-02-14', 11, 30), date '2025-12-01', 'annual, November 30 year end -> Dec 1');
-- the private helper agrees with the ledger calendar for every month end (postgres may SET ROLE to the ledger function owner)
set local role nl_workflow;
grant execute on function ledger.year_end_on_or_after(date, integer, integer), ledger.make_year_end(integer, integer, integer) to postgres;
reset role;
select is((select count(*)::int from generate_series(1, 12) m cross join generate_series(2024, 2028) y
  where private.year_end_in(y, m, 31) <> (select e from (select (make_date(y, m, 1) + interval '1 month' - interval '1 day')::date e) z)), 0,
  'year_end_in(31) is the last day of the month for every month and year');
select is((select count(*)::int from generate_series(date '2024-01-01', date '2028-12-31', interval '17 days') d
  cross join (values (12, 31), (3, 31), (2, 29), (6, 30), (9, 15)) ye(m, dd)
  where private.fiscal_year_start_for(d::date, ye.m, ye.dd) <> (ledger.make_year_end(extract(year from ledger.year_end_on_or_after(d::date, ye.m, ye.dd))::int - 1, ye.m, ye.dd) + 1)), 0,
  'the fiscal-year start agrees with ledger.year_end_on_or_after for 5 year ends over five years (leap day included)');
-- payroll
select tests.login_as(tests.u('alice'));
select lives_ok($$select public.set_payroll_settings(tests.corp('A1'), 'registered', 'quarterly', '2026-01-01')$$, 'payroll account status with a remitter type');
select throws_ok($$select public.set_payroll_settings(tests.corp('A1'), 'not_registered', 'regular', '2026-06-01')$$, '23514', null, 'a remitter type needs a registered payroll account');
select throws_ok($$select public.set_payroll_settings(tests.corp('A1'), 'registered', 'weekly', '2026-06-01')$$, '23514', null, 'an unknown remitter type is refused');
select lives_ok($$select public.set_payroll_settings(tests.corp('A1'), 'not_applicable', null, '2026-06-01')$$, 'status changes are dated');
select results_eq($$select payroll_account_status || ':' || coalesce(effective_to::text, 'open') from public.corporation_payroll_settings where corporation_id = tests.corp('A1') order by effective_from$$,
  array['registered:2026-05-31', 'not_applicable:open'], 'with the previous record closed');
select tests.logout();

-- ── 11. shareholdings ───────────────────────────────────────────────────────────────────────────────────────────────────
select tests.login_as(tests.u('carol'));
select lives_ok($$select public.set_shareholding(tests.corp('A1'), md5('sh1')::uuid, 'Class A', true, 60, '2026-01-01')$$, 'a holding');
select lives_ok($$select public.set_shareholding(tests.corp('A1'), md5('sh1')::uuid, 'Class A', true, 75, '2026-07-01')$$, 'a percentage change adds a row and closes the old one');
select results_eq($$select ownership_percentage::text || ':' || effective_from::text || '..' || coalesce(effective_to::text, 'open') from public.shareholdings where shareholder_id = md5('sh1')::uuid order by effective_from$$,
  array['60.0000:2026-01-01..2026-06-30', '75.0000:2026-07-01..open'], 'history of the holding');
select lives_ok($$select public.set_shareholding(tests.corp('A1'), md5('sh1')::uuid, 'Class B', false, 10, '2026-03-01')$$, 'a second class for the same shareholder');
select throws_ok($$select public.set_shareholding(tests.corp('A1'), md5('sh1')::uuid, 'Class A', true, 101, '2026-08-01')$$, '23514', null, 'a percentage over 100 is refused');
select throws_ok($$select public.set_shareholding(tests.corp('A1'), md5('sh1')::uuid, 'Class A', true, 0, '2026-08-01')$$, '23514', null, 'and zero');
select throws_ok($$select public.set_shareholding(tests.corp('A1'), md5('sh1')::uuid, 'class a', true, 50, '2026-02-01')$$, '22023', null, 'a start before the current holding of the class (case-insensitive) is refused');
select throws_ok($$select public.set_shareholding(tests.corp('A1'), md5('shb')::uuid, 'Common', true, 50, '2026-02-01')$$, 'P0002', null, 'a shareholder of another corporation is not found');
select tests.logout();
select throws_ok($$insert into public.shareholdings (workspace_id, corporation_id, shareholder_id, share_class, ownership_percentage, effective_from, effective_to)
  values (tests.ws('A'), tests.corp('A1'), md5('sh1')::uuid, 'CLASS A', 5, '2026-09-01', '2026-10-01')$$, '23P01', null, 'overlapping holdings of one class are refused by an exclusion constraint');

-- ── 12. opening balances (a draft; nothing is posted) ────────────────────────────────────────────────────────────────────
delete from public.opening_balance_lines where corporation_id in (tests.corp('A1'), tests.corp('A2'), tests.corp('B1'));
delete from public.opening_balance_sets where corporation_id in (tests.corp('A1'), tests.corp('A2'), tests.corp('B1'));
select tests.login_as(tests.u('alice'));
select lives_ok($$select public.save_opening_balances(tests.corp('A1'), '2026-01-01', false,
  ('[{"line_type":"bank_balance","amount":1250.50,"bank_account_id":"'||md5('ba1')||'"},{"line_type":"receivables","amount":300},{"line_type":"shareholder_loan_owed_to_shareholder","amount":50,"shareholder_id":"'||md5('sh1')||'"}]')::jsonb)$$,
  'owner saves a draft with three lines');
select results_eq($$select count(*)::int from public.opening_balance_lines where corporation_id = tests.corp('A1')$$, array[3], 'three lines');
select lives_ok($$select public.save_opening_balances(tests.corp('A1'), '2026-01-01', false, '[{"line_type":"receivables","amount":10}]')$$, 'saving again replaces the lines');
select results_eq($$select count(*)::int from public.opening_balance_lines where corporation_id = tests.corp('A1')$$, array[1], 'one line remains');
select results_eq($$select count(*)::int from public.opening_balance_sets where corporation_id = tests.corp('A1')$$, array[1], 'and there is still one draft set');
select throws_ok($$select public.save_opening_balances(tests.corp('A1'), '2026-01-01', false, '[{"line_type":"receivables","amount":-1}]')$$, '22023', null, 'a negative amount is refused');
select throws_ok($$select public.save_opening_balances(tests.corp('A1'), '2026-01-01', false, '[{"line_type":"receivables","amount":1.005}]')$$, '22023', null, 'a third decimal place is refused (no silent rounding)');
select throws_ok($$select public.save_opening_balances(tests.corp('A1'), '2026-01-01', false, '[{"line_type":"receivables","amount":"abc"}]')$$, '22P02', null, 'a non-numeric string amount is refused');
select lives_ok($$select public.save_opening_balances(tests.corp('A1'), '2026-01-01', false, '[{"line_type":"receivables","amount":"12345678901234567.89"}]')$$, 'a decimal string amount is accepted exactly');
select results_eq($$select amount::text from public.opening_balance_lines where corporation_id = tests.corp('A1')$$, array['12345678901234567.89'], 'with every digit preserved (no float on the way)');
select throws_ok($$select public.save_opening_balances(tests.corp('A1'), '2026-01-01', false, '[{"line_type":"receivables","amount":"1.005"}]')$$, '22023', null, 'and a string with three decimals is refused like a number');
select throws_ok($$select public.save_opening_balances(tests.corp('A1'), '2026-01-01', false, '[{"line_type":"receivables","amount":1,"extra":1}]')$$, '22023', null, 'an unknown field is refused');
select throws_ok($$select public.save_opening_balances(tests.corp('A1'), '2026-01-01', false, '[{"line_type":"bank_balance","amount":1}]')$$, '23514', null, 'a bank balance needs its bank account');
select throws_ok($$select public.save_opening_balances(tests.corp('A1'), '2026-01-01', false, '[{"line_type":"mystery","amount":1}]')$$, '23514', null, 'an unknown line type is refused');
select throws_ok($$select public.save_opening_balances(tests.corp('A1'), '2026-01-01', false, ('[{"line_type":"bank_balance","amount":1,"bank_account_id":"'||md5('bab')||'"}]')::jsonb)$$, '23503', null, 'a bank account of another corporation is refused');
select results_eq($$select count(*)::int from public.opening_balance_lines where corporation_id = tests.corp('A1')$$, array[1], 'a refused save changes nothing (one transaction)');
select tests.logout();
-- a locked period or closed year refuses an as-of date inside it (the registry guard works on the table, whoever writes)
select set_config('t.period', (select id::text from ledger.fiscal_periods where corporation_id = tests.corp('A1') and current_date between period_start and period_end), true);
select tests.login_as_service();
select lives_ok($$select workflow.lock_period(tests.u('alice'), tests.corp('A1'), current_setting('t.period')::uuid, 'test')$$, 'lock the current month of A1');
select tests.logout();
select tests.login_as(tests.u('alice'));
select throws_ok(format($f$select public.save_opening_balances(%L, %L, false, '[]')$f$, tests.corp('A1'), (select (date_trunc('month', now()))::date)), 'NL010', null, 'an opening-balance date in a locked period is refused');
select lives_ok($$select public.save_opening_balances(tests.corp('A1'), '2026-01-01', false, '[]')$$, 'a date in an open period still works');
select tests.logout();
-- a posted set is immutable (the Phase 4 workflow posts; simulated with a temporary grant)
select set_config('t.corp', tests.corp('A1')::text, true);
grant select, update on public.opening_balance_sets to nl_workflow;
create policy zz_workflow on public.opening_balance_sets for all to nl_workflow using (true) with check (true);
set local role nl_workflow;
update public.opening_balance_sets set status = 'posted' where corporation_id = current_setting('t.corp')::uuid;
reset role;
revoke select, update on public.opening_balance_sets from nl_workflow;
drop policy zz_workflow on public.opening_balance_sets;
select tests.login_as(tests.u('alice'));
select throws_ok($$select public.save_opening_balances(tests.corp('A1'), '2026-01-01', false, '[]')$$, '42501', null, 'a posted set cannot be replaced');
select tests.logout();
select throws_ok($$update public.opening_balance_sets set as_of_date = '2026-02-01' where corporation_id = tests.corp('A1')$$, '42501', null, 'nor edited by anyone else (draft guard)');
select throws_ok($$insert into public.opening_balance_lines (workspace_id, corporation_id, opening_balance_set_id, line_type, amount)
  select workspace_id, corporation_id, id, 'receivables', 1 from public.opening_balance_sets where corporation_id = tests.corp('A1')$$, '42501', null, 'nor can a line be added to it (draft guard on lines)');

-- ── 13. documents ───────────────────────────────────────────────────────────────────────────────────────────────────────
select tests.login_as(tests.u('carol'));
select lives_ok($$select public.update_document(tests.corp('A1'), (select id from public.documents where file_name = 'a1-open.pdf'),
  '{"file_name":"renamed.pdf","document_type":"insurance","tags":["Policy ","policy","2026"],"description":"hello"}')$$, 'rename, retype, tag');
select results_eq($$select file_name || ':' || document_type || ':' || array_to_string(tags, ',') from public.documents where file_name = 'renamed.pdf'$$, array['renamed.pdf:insurance:2026,policy'], 'tags are lower-cased, trimmed and de-duplicated');
select throws_ok($$select public.update_document(tests.corp('A1'), (select id from public.documents where file_name = 'renamed.pdf'), '{"tags":["bad,tag"]}')$$, '23514', null, 'a tag with a comma is refused');
select throws_ok($$select public.update_document(tests.corp('A1'), (select id from public.documents where file_name = 'renamed.pdf'), '{"document_type":"secret"}')$$, '23514', null, 'an unknown type is refused');
select throws_ok($$select public.update_document(tests.corp('A1'), (select id from public.documents where file_name = 'renamed.pdf'), '{"status":"available"}')$$, '22023', null, 'status and storage fields cannot be edited here');
select throws_ok($$select public.update_document(tests.corp('A1'), (select id from public.documents where file_name = 'renamed.pdf'), '{"file_name":"a/b.pdf"}')$$, '23514', null, 'a path in a file name is refused');
select lives_ok($$select public.update_document(tests.corp('A1'), (select id from public.documents where file_name = 'renamed.pdf'), '{"archived":true}')$$, 'archive a document');
select results_eq($$select status from public.documents where file_name = 'renamed.pdf'$$, array['archived'], 'status archived');
select lives_ok($$select public.update_document(tests.corp('A1'), (select id from public.documents where file_name = 'renamed.pdf'), '{"archived":false}')$$, 'and restore it');
select throws_ok($$select public.update_document(tests.corp('A1'), (select id from public.documents where file_name = 'a2-doc.pdf'), '{"tags":["x"]}')$$, 'P0002', null, 'a document of A2 is not found through A1');
select lives_ok($$insert into public.client_documents (corporation_id, client_id, document_id) values (tests.corp('A1'), md5('c1')::uuid, (select id from public.documents where file_name = 'a1-sensitive.pdf'))$$, 'link a document to a client');
select lives_ok($$insert into public.contract_documents (corporation_id, contract_id, document_id) values (tests.corp('A1'), md5('k-hours')::uuid, (select id from public.documents where file_name = 'a1-sensitive.pdf'))$$, 'and to a contract');
select throws_ok($$insert into public.client_documents (corporation_id, client_id, document_id) values (tests.corp('A1'), md5('c1')::uuid, (select id from public.documents where file_name = 'a1-sensitive.pdf'))$$, '23505', null, 'a link is unique');
select tests.logout();
select tests.login_as(tests.u('erin'));
select results_eq($$select count(*)::int from public.client_documents$$, array[0], 'a viewer does not see the link to a sensitive document');
select throws_ok($$insert into public.client_documents (corporation_id, client_id, document_id) values (tests.corp('A1'), md5('c1')::uuid, (select id from public.documents where file_name = 'renamed.pdf'))$$, '42501', null, 'and cannot link documents');
select tests.logout();
select tests.login_as(tests.u('dave'));
select results_eq($$select count(*)::int from public.client_documents$$, array[1], 'a bookkeeper (reads sensitive documents) sees it');
select lives_ok($$delete from public.client_documents where client_id = md5('c1')::uuid$$, 'and may unlink');
select tests.logout();

-- ── 14. corporation settings and onboarding ────────────────────────────────────────────────────────────────────────────
select tests.login_as(tests.u('alice'));
select lives_ok($$select public.update_corporation_settings(tests.corp('A1'), '{"address_line1":"1 Main St","city":"Toronto","postal_code":"M5V 1A1","industry":"Software","website":"https://example.test","reporting_preference":"cash","invoices_other_currencies":true}')$$, 'new profile keys');
select results_eq($$select city || ':' || reporting_preference || ':' || invoices_other_currencies::text from public.corporations where id = tests.corp('A1')$$, array['Toronto:cash:true'], 'are stored');
select throws_ok($$select public.update_corporation_settings(tests.corp('A1'), '{"reporting_preference":"weekly"}')$$, '23514', null, 'an unknown reporting preference is refused');
select throws_ok($$select public.update_corporation_settings(tests.corp('A1'), '{"website":"javascript:alert(1)"}')$$, '23514', null, 'a website must be http or https');
select throws_ok($$select public.update_corporation_settings(tests.corp('A1'), '{"onboarding_steps":{"tax":"done"}}')$$, '22023', null, 'onboarding steps cannot be set through the settings function');
select lives_ok($$select public.set_onboarding_step(tests.corp('A1'), 'tax', 'skipped')$$, 'an onboarding step is skipped');
select results_eq($$select onboarding_steps ->> 'tax' from public.corporations where id = tests.corp('A1')$$, array['skipped'], 'and recorded');
select lives_ok($$select public.set_onboarding_step(tests.corp('A1'), 'tax', 'open')$$, 'and reopened');
select throws_ok($$select public.set_onboarding_step(tests.corp('A1'), 'everything', 'done')$$, '22023', null, 'an unknown step is refused');
select tests.logout();

-- ── 15. audit: every write leaves a row, with the parent ids in metadata ─────────────────────────────────────────────────
select tests.login_as(tests.u('alice'));
select lives_ok($$insert into public.clients (corporation_id, name, notes) values (tests.corp('A1'), 'Audited', 'secret-ish notes')$$, 'create a client');
select lives_ok($$update public.clients set email = 'a@example.test' where name = 'Audited'$$, 'edit it');
select lives_ok($$insert into public.client_contacts (corporation_id, client_id, name) values (tests.corp('A1'), (select id from public.clients where name = 'Audited'), 'Contact')$$, 'add a contact');
select tests.logout();
select results_eq($$select action from audit.audit_logs where entity_type = 'client' and after ->> 'name' = 'Audited' or (entity_type = 'client' and after ? 'email' and entity_id = (select id::text from public.clients where name = 'Audited')) order by id$$,
  array['client.created', 'client.updated'], 'client.created and client.updated are audited');
select results_eq($$select (before ->> 'email') is null and after ->> 'email' = 'a@example.test' from audit.audit_logs where action = 'client.updated' and entity_id = (select id::text from public.clients where name = 'Audited')$$,
  array[true], 'an update records only the changed columns (before and after)');
select results_eq($$select count(*)::int from audit.audit_logs where metadata ->> 'client_id' = (select id::text from public.clients where name = 'Audited')$$, array[3], 'the contact event carries the client id, so the client activity includes it');
select results_eq($$select actor_user_id = tests.u('alice') and actor_kind = 'user' from audit.audit_logs where action = 'client.created' and after ->> 'name' = 'Audited'$$, array[true], 'the actor is the verified subject');
select tests.login_as(tests.u('dave'));
select results_eq($$select count(*)::int from public.audit_log_view where entity_type = 'client'$$, array[0], 'a bookkeeper cannot read the activity (audit.read is Owner, Admin, Accountant)');
select tests.logout();
select tests.login_as(tests.u('carol'));
select results_eq($$select count(*)::int > 0 from public.audit_log_view where entity_type = 'client_contact' and corporation_id = tests.corp('A1')$$, array[true], 'an admin reads it');
select tests.logout();
select tests.login_as(tests.u('bob'));
select results_eq($$select count(*)::int from public.audit_log_view where entity_type in ('client', 'client_contact') and corporation_id = tests.corp('A1')$$, array[0], 'and another workspace does not');
select tests.logout();
select is((select count(*)::int from audit.audit_logs where action like 'client%' and (after::text like '%secret-ish%' and char_length(after ->> 'notes') > 200)), 0, 'long text is shortened in audit rows');

select * from finish();
rollback;
