-- The MFA gate (owner decision 2026-11-14): transfer_ownership and close_workspace need an aal2 session AND a verified factor
-- that is not new. "No verified factor younger than 24 hours", measured from its first successful verification.
begin;
select plan(14);
select tests.build_world();
select tests.create_user('olivia');
insert into public.workspaces (id, name, slug) values (md5('w-olivia')::uuid, 'Olivia', 'olivia-ws');
insert into public.workspace_entitlements (workspace_id) values (md5('w-olivia')::uuid);
insert into public.workspace_members (workspace_id, user_id, role) values (md5('w-olivia')::uuid, tests.u('olivia'), 'owner');
insert into public.workspace_members (workspace_id, user_id, role) values (md5('w-olivia')::uuid, tests.u('carol'), 'admin');

-- 1. no factor at all
select tests.login_as(tests.u('olivia'), 'aal1');
select throws_ok($$select public.transfer_ownership(md5('w-olivia')::uuid, tests.u('carol'))$$, 'NL001', null, 'no authenticator, password session: refused, and told to set one up');
select throws_like($$select public.close_workspace(md5('w-olivia')::uuid)$$, '%Set up an authenticator%', 'the message says what to do');
select tests.logout();
select tests.login_as(tests.u('olivia'), 'aal2');   -- an aal2 claim with no factor on record cannot be real; refuse anyway
select throws_ok($$select public.transfer_ownership(md5('w-olivia')::uuid, tests.u('carol'))$$, 'NL001', null, 'an aal2 claim without any verified factor is still refused');
select tests.logout();

-- 2. a factor added minutes ago (the attack: enrol, then pass the gate)
select tests.add_mfa_factor(tests.u('olivia'), interval '5 minutes');
select tests.login_as(tests.u('olivia'), 'aal2');
select throws_ok($$select public.transfer_ownership(md5('w-olivia')::uuid, tests.u('carol'))$$, 'NL003', null, 'a factor verified 5 minutes ago does not open the gate (transfer)');
select throws_ok($$select public.close_workspace(md5('w-olivia')::uuid)$$, 'NL003', null, 'nor does it close a workspace');
select tests.logout();

-- 3. 23 hours is still too new; 25 hours is enough
update auth.mfa_challenges set verified_at = now() - interval '23 hours' where factor_id in (select id from auth.mfa_factors where user_id = tests.u('olivia'));
select tests.login_as(tests.u('olivia'), 'aal2');
select throws_ok($$select public.transfer_ownership(md5('w-olivia')::uuid, tests.u('carol'))$$, 'NL003', null, '23 hours is still too new');
select tests.logout();
update auth.mfa_challenges set verified_at = now() - interval '25 hours' where factor_id in (select id from auth.mfa_factors where user_id = tests.u('olivia'));

-- 4. an old factor AND a new one beside it: the new one starts the clock (a thief adding a second factor)
select tests.add_mfa_factor(tests.u('olivia'), interval '1 minute');
select tests.login_as(tests.u('olivia'), 'aal2');
select throws_ok($$select public.transfer_ownership(md5('w-olivia')::uuid, tests.u('carol'))$$, 'NL003', null, 'an old factor does not help while a new one exists on the account');
select tests.logout();
delete from auth.mfa_factors where id in (select factor_id from auth.mfa_challenges where verified_at > now() - interval '1 hour');   -- remove the new one, keep the 25-hour-old one

-- 5. password-only session with an old factor: still needs the code
select tests.login_as(tests.u('olivia'), 'aal1');
select throws_ok($$select public.transfer_ownership(md5('w-olivia')::uuid, tests.u('carol'))$$, 'NL001', null, 'an old factor but only a password session: refused');
select tests.logout();

-- 6. old factor + aal2: allowed
select tests.login_as(tests.u('olivia'), 'aal2');
select lives_ok($$select public.close_workspace(md5('w-olivia')::uuid)$$, 'an aal2 session with a factor verified over 24 hours ago may close the workspace');
select results_eq($$select status from public.workspaces where id = md5('w-olivia')::uuid$$, array['closed'], 'and it is closed');
select tests.logout();

-- 7. the readers are not callable by users
select tests.login_as(tests.u('olivia'), 'aal2');
select throws_ok($$select private.mfa_factor_state(tests.u('olivia'))$$, '42501', null, 'users cannot call the factor-state reader');
select tests.logout();

-- 8. state function semantics
select is(private.mfa_factor_state(tests.u('mallory')), 'none', 'state: none');
select tests.add_mfa_factor(tests.u('mallory'), interval '2 hours');
select is(private.mfa_factor_state(tests.u('mallory')), 'recent', 'state: recent');
select tests.add_mfa_factor(tests.u('ivan'), interval '3 days');
select is(private.mfa_factor_state(tests.u('ivan')), 'ok', 'state: ok');

select * from finish();
rollback;
