-- Phase 7: platform staff reach a tenant only through an Owner-approved, time-limited, audited grant.
begin;
select no_plan();
select tests.build_world();
select tests.create_user('staffer');
insert into platform.platform_staff (user_id) values (tests.u('staffer'));

select tests.login_as_service();
select is(workflow.staff_identity(tests.u('staffer')), 'support', 'a staff member is recognised from platform_staff');
select throws_ok($$select workflow.staff_identity(tests.u('alice'))$$, 'P0002', null, 'a workspace Owner is not staff');
select throws_ok($$select workflow.staff_request_support_access(tests.u('alice'), tests.ws('A'), 'read_metadata', 'checking a billing issue')$$, 'P0002', null, 'a non-staff user cannot request access');
select throws_ok($$select workflow.staff_request_support_access(tests.u('staffer'), tests.ws('A'), 'read_financial', 'checking a billing issue')$$, '22023', null, 'financial access cannot be requested yet');
select throws_ok($$select workflow.staff_request_support_access(tests.u('staffer'), tests.ws('A'), 'read_metadata', 'no')$$, '22023', null, 'a request needs a real reason');
select throws_ok($$select workflow.staff_request_support_access(tests.u('staffer'), gen_random_uuid(), 'read_metadata', 'checking a billing issue')$$, 'P0002', null, 'an unknown workspace is not found');

create temp table req as select workflow.staff_request_support_access(tests.u('staffer'), tests.ws('A'), 'read_metadata', 'checking a billing issue') as id;
grant select on req to public;
select is(workflow.staff_request_support_access(tests.u('staffer'), tests.ws('A'), 'read_metadata', 'checking a billing issue again'), (select id from req), 'a second request while one is open returns the same one');
select throws_ok($$select workflow.support_workspace_summary(tests.u('staffer'), tests.ws('A'))$$, '42501', null, 'no read without an approved grant');

-- the Owner approves
select tests.logout();
select tests.login_as(tests.u('alice'));
select is((select state from public.workspace_support_access(tests.ws('A'))), 'pending', 'the owner sees the pending request');
select lives_ok(format($$select public.approve_support_access(%L, 30)$$, (select id from req)), 'the owner approves for 30 minutes');
select is((select state from public.workspace_support_access(tests.ws('A'))), 'active', 'the grant is now active');
select tests.logout();

select tests.login_as(tests.u('bob'));
select throws_ok($$select * from public.workspace_support_access(tests.ws('A'))$$, 'P0002', null, 'another tenant cannot list this workspace''s grants');
select tests.logout();
select tests.login_as(tests.u('erin'));
select throws_ok($$select * from public.workspace_support_access(tests.ws('A'))$$, '42501', null, 'a viewer cannot read the grants');
select tests.logout();

-- while active, staff can read the summary and nothing else
select tests.login_as_service();
create temp table sum1 as select workflow.support_workspace_summary(tests.u('staffer'), tests.ws('A')) as j;
grant select on sum1 to public;
select is((select array(select k from jsonb_object_keys(j) k order by 1)::text from sum1), '{corporations,members_by_role,subscription,workspace}', 'the summary is metadata only');
select tests.logout();
select tests.login_as(tests.u('alice'));
select ok((select count(*) from public.audit_log_view where workspace_id = tests.ws('A') and action = 'support_access.read') >= 1, 'the owner can read each look in the audit log');
select ok((select count(*) from public.audit_log_view where workspace_id = tests.ws('A') and action = 'support_access.requested') = 1, 'and the request');
select lives_ok(format($$select public.revoke_support_access(%L)$$, (select id from req)), 'the owner ends the access');
select tests.logout();
select tests.login_as_service();
select throws_ok($$select workflow.support_workspace_summary(tests.u('staffer'), tests.ws('A'))$$, '42501', null, 'after revoking, the read is refused again');

-- expiry
select tests.logout();
insert into platform.support_access_grants (staff_user_id, workspace_id, scope, reason, granted_by_owner_user_id, approved_at, starts_at, expires_at)
  values (tests.u('staffer'), tests.ws('A'), 'read_metadata', 'an expired grant', tests.u('alice'), now() - interval '2 hours', now() - interval '2 hours', now() - interval '1 hour');
select tests.login_as_service();
select throws_ok($$select workflow.support_workspace_summary(tests.u('staffer'), tests.ws('A'))$$, '42501', null, 'an expired grant gives no access');
select throws_ok($$select workflow.support_workspace_summary(tests.u('staffer'), tests.ws('B'))$$, '42501', null, 'a grant for one workspace gives no access to another');

-- tenant list
select ok((select count(*) from workflow.admin_tenants(tests.u('staffer'), 50, 0)) >= 2, 'staff list tenants (name, state, counts)');
select throws_ok($$select * from workflow.admin_tenants(tests.u('alice'), 50, 0)$$, 'P0002', null, 'a non-staff user cannot list tenants');
select throws_ok($$select * from workflow.admin_tenants(tests.u('staffer'), 500, 0)$$, '22023', null, 'an oversize page is refused');

-- direct calls
select tests.logout();
select tests.login_as(tests.u('alice'));
select throws_ok($$select workflow.staff_identity(tests.u('alice'))$$, '42501', null, 'a signed-in user cannot call the staff functions directly');
-- scheduled-job record (staff only)
select tests.logout();
select private.run_lapse_overdue_job();
select tests.login_as_service();
select ok((select count(*) from workflow.admin_job_runs(tests.u('staffer'), 10)) >= 1, 'staff can read the job record');
select throws_ok($$select * from workflow.admin_job_runs(tests.u('alice'), 10)$$, 'P0002', null, 'a non-staff user cannot read the job record');
select throws_ok($$select * from workflow.admin_job_runs(tests.u('staffer'), 0)$$, '22023', null, 'a page size outside 1 to 200 is refused');
select tests.logout();
select * from finish();
rollback;
