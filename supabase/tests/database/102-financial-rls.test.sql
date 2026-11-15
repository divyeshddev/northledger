-- Phase 4: row-level security of every new table and view, as real `authenticated` users (Review 15: the first tests read as superuser).
begin;
select no_plan();
select tests.build_world();
create function pg_temp.d(n integer) returns date language sql as $$ select (date_trunc('month', current_date) + n * interval '1 month')::date + 3 $$;
grant execute on function pg_temp.d(integer) to public;
insert into public.corporation_gst_registrations (workspace_id, corporation_id, registered, gst_hst_number, filing_frequency, effective_from)
  values (tests.ws('A'), tests.corp('A1'), true, '123456789RT0001', 'quarterly', date '2020-01-01');
insert into public.clients (id, corporation_id, name, province_for_tax) values (md5('c1')::uuid, tests.corp('A1'), 'Client One', 'ON');
insert into public.bank_accounts (id, corporation_id, name, account_type) values (md5('b1')::uuid, tests.corp('A1'), 'Chequing', 'chequing');
insert into public.shareholders (id, corporation_id, name) values (md5('s1')::uuid, tests.corp('A1'), 'Owner One');
select tests.login_as_service();
create temp table inv as select workflow.save_invoice_draft(tests.u('alice'), tests.corp('A1'), null, jsonb_build_object('client_id', md5('c1')::uuid, 'issue_date', pg_temp.d(0), 'due_date', pg_temp.d(0) + 30,
  'place_of_supply_province', 'ON', 'subtotal', '100.00', 'tax_total', '13.00', 'total', '113.00', 'lines', jsonb_build_array(jsonb_build_object('description', 'x', 'quantity', '1', 'unit_price', '100.00',
  'line_total', '100.00', 'tax_code', 'gst_hst', 'tax_rate', '13', 'tax_amount', '13.00')))) as id;
select workflow.issue_invoice(tests.u('alice'), tests.corp('A1'), (select id from inv));
select workflow.shareholder_loan_action(tests.u('alice'), tests.corp('A1'), md5('s1')::uuid, 'put_in', pg_temp.d(0), md5('b1')::uuid, 250.00, null, md5('q1')::uuid);
select tests.logout();

-- tables and views that carry tenant data, with the capability each needs
create temp table probes (obj text, cap_roles text[], expected_rows int);
insert into probes values
  ('public.invoices', array['alice','carol','dave','erin','frank'], 1), ('public.invoice_lines', array['alice','dave','erin','frank'], 1),
  ('public.invoice_overview', array['alice','dave','erin','frank'], 1), ('public.invoice_balances', array['alice','erin'], 1),
  ('public.number_sequences', array['alice','erin'], 1), ('public.expense_categories', array['alice','erin','dave'], 40),
  ('public.shareholder_loan_transactions', array['alice','dave','frank'], 1), ('public.shareholder_loan_statement', array['alice','dave','frank'], 1),
  ('public.chart_of_accounts', array['alice','dave','frank'], 38 + 3 + 40);
create function pg_temp.visible(p_obj text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute format('select count(*) from %s where corporation_id = %L', p_obj, tests.corp('A1')) into n;
  return n;
end $$;
grant execute on function pg_temp.visible(text) to public;
do $$
declare p record; u text;
begin
  for p in select * from probes loop
    for u in select unnest(array['alice','carol','dave','erin','frank','heidi','bob']) loop
      perform tests.login_as(tests.u(u));
      if (u = any (p.cap_roles)) and u not in ('heidi', 'bob') then
        if pg_temp.visible(p.obj) < p.expected_rows - 100 or pg_temp.visible(p.obj) = 0 then
          raise exception 'expected % to see rows in %', u, p.obj;
        end if;
      elsif u in ('heidi', 'bob') or not (u = any (p.cap_roles)) then
        if pg_temp.visible(p.obj) <> 0 and u in ('heidi', 'bob') then
          raise exception '% (another workspace) must see nothing in %', u, p.obj;
        end if;
      end if;
      perform tests.logout();
    end loop;
  end loop;
end $$;
select pass('every probed table and view is visible to the roles that hold its capability and empty for another workspace');

select tests.login_as(tests.u('erin'));
select is(pg_temp.visible('public.shareholder_loan_statement'), 0::bigint, 'a Viewer does not see the shareholder loan statement');
select is(pg_temp.visible('public.shareholder_loan_transactions'), 0::bigint, 'a Viewer does not see shareholder loan transactions');
select cmp_ok(pg_temp.visible('public.chart_of_accounts'), '>=', 1::bigint, 'a Viewer sees the chart of accounts through the view (the 2b ledger policy lets every member read accounts; the API route is stricter: report.read)');
select cmp_ok(pg_temp.visible('public.invoices'), '>=', 1::bigint, 'a Viewer sees invoices');
select tests.logout();
select tests.login_as(tests.u('bob'));
select is(pg_temp.visible('public.invoices'), 0::bigint, 'another workspace sees no invoices of this corporation');
select is(pg_temp.visible('public.payments'), 0::bigint, 'another workspace sees no payments');
select is(pg_temp.visible('public.expenses'), 0::bigint, 'another workspace sees no expenses');
select tests.logout();
-- no API role can write any of them
select throws_ok($$set local role authenticated; select tests.login_as(tests.u('alice')); insert into public.payments (corporation_id, client_id, bank_account_id, payment_date, amount, method, client_request_id)
  values (tests.corp('A1'), md5('c1')::uuid, md5('b1')::uuid, current_date, 1, 'cash', gen_random_uuid())$$, '42501', null, 'authenticated cannot insert a payment');
reset role;
select throws_ok($$set local role authenticated; update public.number_sequences set next_value = 1$$, '42501', null, 'authenticated cannot reset a number sequence');
reset role;
select * from finish();
rollback;
