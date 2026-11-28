-- Phase 7 slice 2: Stripe subscription sync. Claim and complete, duplicates, superseded syncs, the status mapping, the grace
-- function, the customer mapping, usage, and who can read or write what.
begin;
select no_plan();
select tests.build_world();

create function pg_temp.ent(p_ws uuid) returns text language sql security definer as $$
  select mode || '/' || plan_key from public.workspace_entitlements where workspace_id = p_ws $$;
create function pg_temp.sub(p_sub text, p_col text) returns text language plpgsql security definer as $$
declare v text;
begin execute format('select %I::text from public.subscriptions where stripe_subscription_id = %L', p_col, p_sub) into v; return v; end $$;
create function pg_temp.done(p_event text, p_sub text, p_status text, p_plan text default 'professional', p_token uuid default null)
returns text language plpgsql security definer as $$
begin
  return workflow.complete_subscription_sync(p_event, 'customer.subscription.updated',
    coalesce(p_token, (select sync_token from public.subscriptions where stripe_subscription_id = p_sub)),
    p_sub, p_status, 'price_test_1', p_plan, 'month', now() + interval '30 days', null, false);
end $$;
create function pg_temp.audits(p_action text, p_ws uuid) returns integer language sql security definer as $$
  select count(*)::int from audit.audit_logs where action = p_action and workspace_id = p_ws $$;
create function pg_temp.sql(p_sql text) returns void language plpgsql security definer as $$ begin execute p_sql; end $$;
grant execute on function pg_temp.sql(text), pg_temp.audits(text, uuid), pg_temp.ent(uuid), pg_temp.sub(text, text), pg_temp.done(text, text, text, text, uuid) to public;

select tests.login_as_service();

-- ── claim ──
create temp table t1 as select workflow.claim_subscription_sync('sub_one', tests.ws('A')) as token;
select ok((select token is not null from t1), 'a claim returns a token');
select is(pg_temp.sub('sub_one', 'workspace_id'), tests.ws('A')::text, 'the row exists and belongs to the workspace');
select is(pg_temp.sub('sub_one', 'stripe_status'), null, 'an unsynced row has no status yet');
select is(pg_temp.ent(tests.ws('A')), 'free/free', 'a claim alone changes no entitlement');
select throws_ok($$select workflow.claim_subscription_sync('sub_one', tests.ws('B'))$$, '22023', null, 'a subscription cannot be claimed for a second workspace');
select throws_ok($$select workflow.claim_subscription_sync('not-a-sub', tests.ws('A'))$$, '22023', null, 'a malformed subscription id is refused');
select throws_ok($$select workflow.claim_subscription_sync('sub_x', gen_random_uuid())$$, 'P0002', null, 'an unknown workspace is refused');

-- ── complete: applied, then duplicate ──
select is(pg_temp.done('evt_1', 'sub_one', 'active'), 'applied', 'the first completion applies');
select is(pg_temp.ent(tests.ws('A')), 'active/professional', 'the workspace is active on the plan');
select is(pg_temp.audits('billing.subscription_synced', tests.ws('A')), 1, 'the sync is audited');
select is(pg_temp.done('evt_1', 'sub_one', 'canceled'), 'duplicate', 'the same event id again is a duplicate');
select is(pg_temp.ent(tests.ws('A')), 'active/professional', 'and changed nothing');
select is(pg_temp.sub('sub_one', 'stripe_status'), 'active', 'the stored status is unchanged by a duplicate');
select ok(workflow.stripe_event_processed('evt_1'), 'the event is recorded');
select ok(not workflow.stripe_event_processed('evt_nope'), 'an unknown event is not');

-- ── superseded: a newer claim wins; the older completion writes nothing ──
create temp table t_old as select workflow.claim_subscription_sync('sub_one', tests.ws('A')) as token;
create temp table t_new as select workflow.claim_subscription_sync('sub_one', tests.ws('A')) as token;
select is(pg_temp.done('evt_old', 'sub_one', 'canceled', 'professional', (select token from t_old)), 'superseded', 'a stale token is superseded');
select is(pg_temp.ent(tests.ws('A')), 'active/professional', 'a superseded sync wrote no state');
select is(pg_temp.sub('sub_one', 'stripe_status'), 'active', 'nor a subscription row');
select ok(workflow.stripe_event_processed('evt_old'), 'but its event id is recorded');
select is(pg_temp.done('evt_old', 'sub_one', 'canceled', 'professional', (select token from t_new)), 'duplicate', 'a recorded superseded event is a duplicate afterwards');
select is(pg_temp.done('evt_new', 'sub_one', 'canceled', 'professional', (select token from t_new)), 'applied', 'the current token applies');
select is(pg_temp.ent(tests.ws('A')), 'lapsed/professional', 'canceled lapses the workspace');
select is(pg_temp.done('evt_bad', 'sub_zzz', 'active', 'professional', gen_random_uuid()), 'superseded', 'an unclaimed subscription never applies');

-- ── mapping ──
create temp table m(status text, expected text);
insert into m values ('trialing', 'active'), ('active', 'active'), ('past_due', 'active'), ('unpaid', 'lapsed'), ('canceled', 'lapsed'),
  ('incomplete_expired', 'lapsed'), ('paused', 'lapsed');
select tests.logout();
create function pg_temp.run_map() returns void language plpgsql security definer as $$
declare r record; v_ws uuid; v_i integer := 0; v_res text;
begin
  for r in select * from m loop
    v_i := v_i + 1;
    v_ws := tests.ws('B');
    update public.workspace_entitlements set mode = 'free', plan_key = 'free' where workspace_id = v_ws;
    delete from public.subscriptions where workspace_id = v_ws;
    perform workflow.claim_subscription_sync('sub_map' || v_i, v_ws);
    v_res := workflow.complete_subscription_sync('evt_map' || v_i, 't', (select sync_token from public.subscriptions where stripe_subscription_id = 'sub_map' || v_i),
      'sub_map' || v_i, r.status, 'price_test_1', 'starter', 'year', null, null, false);
    perform set_config('nl.map_' || v_i, (select mode from public.workspace_entitlements where workspace_id = v_ws), true);
  end loop;
end $$;
grant execute on function pg_temp.run_map() to public;
select tests.login_as_service();
select pg_temp.run_map();
select is(current_setting('nl.map_1'), 'active', 'trialing maps to active');
select is(current_setting('nl.map_2'), 'active', 'active maps to active');
select is(current_setting('nl.map_3'), 'active', 'past_due maps to active (grace)');
select is(current_setting('nl.map_4'), 'lapsed', 'unpaid maps to lapsed');
select is(current_setting('nl.map_5'), 'lapsed', 'canceled maps to lapsed');
select is(current_setting('nl.map_6'), 'lapsed', 'incomplete_expired maps to lapsed');
select is(current_setting('nl.map_7'), 'lapsed', 'paused maps to lapsed');

-- incomplete changes nothing (workspace B back to free first)
select pg_temp.sql($q$update public.workspace_entitlements set mode = 'free', plan_key = 'free' where workspace_id = tests.ws('B')$q$);
select pg_temp.sql($q$delete from public.subscriptions where workspace_id = tests.ws('B')$q$);
select workflow.claim_subscription_sync('sub_inc', tests.ws('B'));
select is(pg_temp.done('evt_inc', 'sub_inc', 'incomplete', 'starter'), 'applied', 'an incomplete snapshot is recorded');
select is(pg_temp.ent(tests.ws('B')), 'free/free', 'but changes no entitlement');

-- ── past_due_since and the grace function ──
select pg_temp.sql($q$update public.workspace_entitlements set mode = 'free', plan_key = 'free' where workspace_id = tests.ws('B')$q$);
select pg_temp.sql($q$delete from public.subscriptions where workspace_id = tests.ws('B')$q$);
select workflow.claim_subscription_sync('sub_pd', tests.ws('B'));
select pg_temp.done('evt_pd1', 'sub_pd', 'past_due', 'business');
select ok(pg_temp.sub('sub_pd', 'past_due_since') is not null, 'past_due_since is set when the status becomes past_due');
select pg_temp.sql($q$update public.subscriptions set past_due_since = now() - interval '3 days' where stripe_subscription_id = 'sub_pd'$q$);
select workflow.claim_subscription_sync('sub_pd', tests.ws('B'));
select pg_temp.done('evt_pd2', 'sub_pd', 'past_due', 'business');
select ok(pg_temp.sub('sub_pd', 'past_due_since')::timestamptz < now() - interval '2 days', 'past_due_since is kept while it stays past_due');
select is(workflow.lapse_overdue_subscriptions(interval '7 days'), 0, 'inside the grace period nothing lapses');
select is(pg_temp.ent(tests.ws('B')), 'active/business', 'the workspace stays active');
select pg_temp.sql($q$update public.subscriptions set past_due_since = now() - interval '8 days' where stripe_subscription_id = 'sub_pd'$q$);
select is(workflow.lapse_overdue_subscriptions(interval '7 days'), 1, 'past the grace period one workspace lapses');
select is(pg_temp.ent(tests.ws('B')), 'lapsed/business', 'and is lapsed');
select is(workflow.lapse_overdue_subscriptions(interval '7 days'), 0, 'running it again changes nothing');
select is(pg_temp.audits('billing.subscription_lapsed', tests.ws('B')), 1, 'the lapse is audited once');
select throws_ok($$select workflow.lapse_overdue_subscriptions(interval '200 days')$$, '22023', null, 'an absurd grace period is refused');
select workflow.claim_subscription_sync('sub_pd', tests.ws('B'));
select pg_temp.done('evt_pd3', 'sub_pd', 'active', 'business');
select is(pg_temp.ent(tests.ws('B')), 'active/business', 'a payment that succeeds restores active');
select is(pg_temp.sub('sub_pd', 'past_due_since'), null, 'and clears past_due_since');

-- an old cancelled subscription cannot lapse a workspace that has a newer active one
select workflow.claim_subscription_sync('sub_new', tests.ws('B'));
select pg_temp.done('evt_n1', 'sub_new', 'active', 'accountant');
select workflow.claim_subscription_sync('sub_pd', tests.ws('B'));
select pg_temp.done('evt_pd4', 'sub_pd', 'canceled', 'business');
select is(pg_temp.ent(tests.ws('B')), 'active/accountant', 'a cancelled old subscription does not lapse a workspace with an active one');

-- ── customers ──
select is(workflow.get_stripe_customer(tests.ws('A')), null, 'no customer yet');
select is(workflow.save_stripe_customer(tests.ws('A'), 'cus_first'), 'cus_first', 'a customer is saved');
select is(workflow.save_stripe_customer(tests.ws('A'), 'cus_second'), 'cus_first', 'a second save returns the stored one');
select is(workflow.stripe_customer_workspace('cus_first'), tests.ws('A'), 'the customer resolves to its workspace');
select is(workflow.stripe_customer_workspace('cus_unknown'), null, 'an unknown customer resolves to nothing');
select throws_ok($$select workflow.save_stripe_customer(tests.ws('B'), 'cus_first')$$, '23505', null, 'a customer id cannot serve two workspaces');
select throws_ok($$select workflow.save_stripe_customer(tests.ws('B'), 'bad')$$, '22023', null, 'a malformed customer id is refused');

-- ── usage ──
create temp table u as select workflow.workspace_billing_usage(tests.ws('A')) as j;
select is((select j ->> 'mode' from u), 'lapsed', 'usage reports the mode');
select ok((select jsonb_array_length(j -> 'roles') >= 5 from u), 'and the roles of the members');
select is((select (j ->> 'corporations')::int from u), 2, 'and the corporations');
select throws_ok($$select workflow.workspace_billing_usage(gen_random_uuid())$$, 'P0002', null, 'an unknown workspace is not found');

-- ── who can read and write ──
select tests.logout();
select tests.login_as(tests.u('alice'));
select is((select count(*)::int from public.subscriptions), 1, 'the Owner reads their own workspace subscription');
select throws_ok($$select sync_token from public.subscriptions$$, '42501', null, 'the sync token is not readable');
select throws_ok($$update public.subscriptions set plan_key = 'business'$$, '42501', null, 'the Owner cannot write a subscription');
select throws_ok($$insert into public.subscriptions (workspace_id, stripe_subscription_id) values (tests.ws('A'), 'sub_evil')$$, '42501', null, 'nor insert one');
select throws_ok($$delete from public.subscriptions$$, '42501', null, 'nor delete one');
select throws_ok($$update public.workspace_entitlements set mode = 'active'$$, '42501', null, 'nor change the entitlement');
select throws_ok($$select * from platform.stripe_events$$, '42501', null, 'processed events are not readable');
select throws_ok($$select * from platform.stripe_customers$$, '42501', null, 'customer ids are not readable');
select throws_ok($$select workflow.claim_subscription_sync('sub_x', tests.ws('A'))$$, '42501', null, 'the sync functions are not callable by a user');
select tests.logout();
select tests.login_as(tests.u('erin'));
select is((select count(*)::int from public.subscriptions), 0, 'a Viewer reads no subscription');
select tests.logout();
select tests.login_as(tests.u('carol'));
select is((select count(*)::int from public.subscriptions), 0, 'an Admin reads no subscription (billing.manage is the Owner)');
select tests.logout();
select tests.login_as(tests.u('bob'));
select is((select count(*)::int from public.subscriptions where workspace_id = tests.ws('A')), 0, 'another workspace Owner cannot read it');
select is((select count(*)::int from public.subscriptions where workspace_id = tests.ws('B')), 2, 'but reads their own');
select tests.logout();
select tests.login_as_anon();
select throws_ok($$select * from public.subscriptions$$, '42501', null, 'anon reads nothing');
select tests.logout();
select tests.login_as_service();
select throws_ok($$select * from public.subscriptions$$, '42501', null, 'the secret key has no table privilege either');
select throws_ok($$select * from platform.stripe_events$$, '42501', null, 'not even on processed events');
select tests.logout();

select * from finish();
rollback;
