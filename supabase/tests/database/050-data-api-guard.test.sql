-- The Data API guard pattern (Fable R1 C1 / R2 H2; docs/security/RLS-POLICIES.md §1.4). No financial table exists yet,
-- so the pattern is proven on throw-away tables created inside this transaction. Phase 3+ migrations apply the same
-- one-line trigger to each real draftable table; the catalog test (010) fails the build if a draftable table lacks it.
begin;
select plan(19);
select tests.build_world();

-- A "draftable" document table with a PERMISSIVE policy, so only the guard stands between a member and a status change.
create table public.zz_invoice (
  id uuid primary key default gen_random_uuid(), corporation_id uuid not null,
  status text not null default 'draft', invoice_number text, issued_at timestamptz);
alter table public.zz_invoice enable row level security;
grant select, insert, update on public.zz_invoice to authenticated;
grant select, update on public.zz_invoice to nl_workflow, nl_definer;
create policy zz_member on public.zz_invoice for all to authenticated using (true) with check (true);
create policy zz_defn on public.zz_invoice for all to nl_workflow, nl_definer using (true) with check (true);
create trigger zz_invoice_guard before insert or update on public.zz_invoice
  for each row execute function private.guard_financial_transition('invoice_number', 'issued_at');
insert into ref.table_classes values ('public.zz_invoice', 'draftable');

-- A "workflow-only" table: no grant for authenticated at all.
create table public.zz_payment (id uuid primary key default gen_random_uuid(), corporation_id uuid not null, amount numeric(19,2));
alter table public.zz_payment enable row level security;
create policy zz_pay on public.zz_payment for all to authenticated using (true) with check (true);
create trigger zz_payment_guard before insert or update or delete on public.zz_payment
  for each row execute function private.guard_workflow_only();
insert into ref.table_classes values ('public.zz_payment', 'workflow_only');

-- Functions owned by the two roles, to prove that identity is the owner and nothing else
grant create on schema public to nl_workflow, nl_definer;
create function public.zz_issue(p_id uuid) returns void language sql security definer set search_path = '' as
  $$ update public.zz_invoice set status = 'issued', invoice_number = 'INV-0001', issued_at = now() where id = p_id $$;
create function public.zz_issue_as_definer(p_id uuid) returns void language sql security definer set search_path = '' as
  $$ update public.zz_invoice set status = 'issued', invoice_number = 'INV-0002', issued_at = now() where id = p_id $$;
create function public.zz_pay() returns void language sql security definer set search_path = '' as
  $$ insert into public.zz_payment (corporation_id, amount) values (md5('x')::uuid, 10) $$;
grant insert on public.zz_payment to nl_workflow;
create policy zz_pay_wf on public.zz_payment for all to nl_workflow using (true) with check (true);
grant execute on function public.zz_issue(uuid), public.zz_issue_as_definer(uuid), public.zz_pay() to service_role, authenticated;
alter function public.zz_issue(uuid) owner to nl_workflow;
alter function public.zz_pay() owner to nl_workflow;
alter function public.zz_issue_as_definer(uuid) owner to nl_definer;
revoke create on schema public from nl_workflow, nl_definer;

-- 1–6: a member's own JWT can create drafts and nothing else ------------------------------------------------
select tests.login_as(tests.u('alice'));
select lives_ok($$insert into public.zz_invoice (id, corporation_id) values (md5('i1')::uuid, tests.corp('A1'))$$, 'a member can save a draft');
select throws_ok($$insert into public.zz_invoice (corporation_id, status) values (tests.corp('A1'), 'issued')$$, '42501', null, 'a member cannot insert a non-draft row');
select throws_ok($$insert into public.zz_invoice (corporation_id, invoice_number) values (tests.corp('A1'), 'INV-9')$$, '42501', null, 'a member cannot set an invoice number');
select throws_ok($$insert into public.zz_invoice (corporation_id, issued_at) values (tests.corp('A1'), now())$$, '42501', null, 'a member cannot set issued_at');
select throws_ok($$update public.zz_invoice set status = 'issued' where id = md5('i1')::uuid$$, '42501', null, 'a member cannot update a draft into an issued row');
select throws_ok($$update public.zz_invoice set invoice_number = 'INV-9' where id = md5('i1')::uuid$$, '42501', null, 'a member cannot number a draft');
select tests.logout();

-- 7–9: the same transition made by a function owned by nl_definer (membership code) is also refused -------
select tests.login_as(tests.u('alice'));
select throws_ok($$select public.zz_issue_as_definer(md5('i1')::uuid)$$, '42501', null, 'a function owned by nl_definer cannot pass the workflow guard');
select tests.logout();
select throws_ok($$update public.zz_invoice set status = 'issued' where id = md5('i1')::uuid$$, '42501', null, 'not even postgres can bypass the guard by UPDATE');
-- the workflow function, owned by nl_workflow, called with the secret key, can
select tests.login_as_service();
select lives_ok($$select public.zz_issue(md5('i1')::uuid)$$, 'the workflow-owned function issues the row');
select tests.logout();
select results_eq($$select status || ':' || invoice_number from public.zz_invoice where id = md5('i1')::uuid$$, array['issued:INV-0001'], 'and the row is issued and numbered');

-- 10–12: an issued row is immutable for members ---------------------------------------------------------------
select tests.login_as(tests.u('alice'));
select throws_ok($$update public.zz_invoice set status = 'draft' where id = md5('i1')::uuid$$, '42501', null, 'a member cannot revert an issued row to draft');
select throws_ok($$update public.zz_invoice set invoice_number = null where id = md5('i1')::uuid$$, '42501', null, 'a member cannot change an issued row''s number');
select throws_ok($$delete from public.zz_invoice where id = md5('i1')::uuid$$, '42501', null, 'a member cannot delete it (no DELETE grant)');
select tests.logout();

-- 13–16: workflow-only table -------------------------------------------------------------------------------
select tests.login_as(tests.u('alice'));
select throws_ok($$insert into public.zz_payment (corporation_id, amount) values (tests.corp('A1'), 1)$$, '42501', null, 'a member cannot write a workflow-only table (no grant)');
select tests.logout();
grant insert on public.zz_payment to authenticated;   -- mutation: even if someone granted it later…
select tests.login_as(tests.u('alice'));
select throws_ok($$insert into public.zz_payment (corporation_id, amount) values (tests.corp('A1'), 1)$$, '42501', null, '…the workflow-only trigger still refuses a user session');
select tests.logout();
select tests.login_as_service();
select lives_ok($$select public.zz_pay()$$, 'the workflow-owned function can write it');
select tests.logout();

-- 17–19: the catalog queries really catch a mis-tagged table -----------------------------------------------
drop trigger zz_invoice_guard on public.zz_invoice;
select results_eq($$
  select t.table_name::text collate "default" from ref.table_classes t
  where t.class = 'draftable' and not exists (
    select 1 from pg_trigger g where g.tgrelid = t.table_name::regclass and not g.tgisinternal
      and g.tgfoid = 'private.guard_financial_transition'::regproc)
$$, array['public.zz_invoice'], 'catalog test: a draftable table without the guard trigger is reported');
select results_eq($$
  select t.table_name::text collate "default" from ref.table_classes t
  where t.class = 'workflow_only' and has_any_column_privilege('authenticated', t.table_name::regclass, 'insert, update')
$$, array['public.zz_payment'], 'catalog test: a workflow-only table with an authenticated grant is reported');
select ok(current_setting('is_superuser') = 'off', 'the tests ran as a non-superuser (postgres on Supabase has BYPASSRLS, not superuser)');

select * from finish();
rollback;
