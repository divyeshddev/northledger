-- The permission matrix enforced by the database (docs/security/RLS-POLICIES.md §3), role by role, in workspace A.
-- alice owner · carol admin(all) · gus admin(A1 only) · dave bookkeeper(A1 only) · erin viewer · frank accountant
begin;
select plan(56);
select tests.build_world();

-- ── Viewer: read only, non-sensitive documents only ────────────────────────────────────────────────────────
select tests.login_as(tests.u('erin'));
select results_eq($$select count(*)::int from public.corporations$$, array[2], 'viewer reads both corporations');
select results_eq($$select file_name from public.documents order by 1$$, array['a1-open.pdf'], 'viewer sees only the document not marked sensitive');
select throws_ok($$select public.create_document(tests.corp('A1'), 'v.pdf', 'application/pdf', 5)$$, '42501', null, 'viewer cannot upload');
select throws_ok($$select public.create_corporation(tests.ws('A'), 'V Corp')$$, '42501', null, 'viewer cannot create a corporation');
select throws_ok($$select public.invite_member(tests.ws('A'), 'v@example.test', 'viewer')$$, '42501', null, 'viewer cannot invite');
select throws_ok($$select public.update_corporation_settings(tests.corp('A1'), '{"operating_name":"V"}')$$, '42501', null, 'viewer cannot change settings');
select throws_ok($$select public.update_workspace(tests.ws('A'), 'V')$$, '42501', null, 'viewer cannot rename the workspace');
select results_eq($$select count(*)::int from public.audit_log_view$$, array[0], 'viewer reads no audit rows');
select results_eq($$select count(*)::int from public.workspace_members$$, array[1], 'viewer sees only his own membership row');
select results_eq($$select count(*)::int from public.invitations$$, array[0], 'viewer sees no invitations');
select tests.logout();

-- ── Bookkeeper (A1 only): works in A1, blind to A2, cannot change roles or settings ─────────────────────
select tests.login_as(tests.u('dave'));
select results_eq($$select count(*)::int from public.documents where corporation_id = tests.corp('A1')$$, array[2], 'bookkeeper reads sensitive and open documents of A1');
select results_eq($$select count(*)::int from public.documents where corporation_id = tests.corp('A2')$$, array[0], 'bookkeeper cannot see A2 documents');
select lives_ok($$select public.create_document(tests.corp('A1'), 'ok.pdf', 'application/pdf', 5)$$, 'bookkeeper can upload to A1');
select throws_ok($$select public.create_document(tests.corp('A2'), 'no.pdf', 'application/pdf', 5)$$, 'P0002', null, 'bookkeeper cannot upload to A2 (no access row: not found)');
select throws_ok($$select public.change_member_role(tests.ws('A'), tests.u('erin'), 'bookkeeper')$$, '42501', null, 'bookkeeper cannot change roles');
select throws_ok($$select public.remove_member(tests.ws('A'), tests.u('erin'))$$, '42501', null, 'bookkeeper cannot remove members');
select throws_ok($$select public.invite_member(tests.ws('A'), 'b@example.test', 'viewer')$$, '42501', null, 'bookkeeper cannot invite');
select throws_ok($$select public.update_corporation_settings(tests.corp('A1'), '{"legal_name":"B"}')$$, '42501', null, 'bookkeeper cannot change legal settings');
select throws_ok($$select public.update_corporation_settings(tests.corp('A1'), '{"operating_name":"B"}')$$, '42501', null, 'bookkeeper cannot change operational settings');
select throws_ok($$select public.close_workspace(tests.ws('A'))$$, '42501', null, 'bookkeeper cannot close the workspace');
select results_eq($$select count(*)::int from public.audit_log_view$$, array[0], 'bookkeeper reads no audit rows');
select results_eq($$select count(*)::int from public.notifications where corporation_id = tests.corp('A2')$$, array[0], 'bookkeeper no longer sees a notification of A2 (no access to A2)');
select results_eq($$select count(*)::int from public.notifications$$, array[1], 'bookkeeper still sees the workspace-level notification');
select tests.logout();

-- ── Admin (all): runs the business, but cannot touch ownership, billing or higher roles ───────────────────
select tests.login_as(tests.u('carol'));
select lives_ok($$select public.update_corporation_settings(tests.corp('A1'), '{"operating_name":"Carol Ops","province":"qc"}')$$, 'admin changes corporation settings');
select results_eq($$select province from public.corporations where id = tests.corp('A1')$$, array['QC'], 'the admin''s change is stored (normalised)');
select throws_ok($$select public.update_corporation_settings(tests.corp('A1'), '{"id":"x"}')$$, '22023', null, 'unknown setting keys are refused');
select lives_ok($$select public.update_workspace(tests.ws('A'), p_settings => '{"theme":"x"}')$$, 'admin can change display settings');
select throws_ok($$select public.update_workspace(tests.ws('A'), 'Renamed')$$, '42501', null, 'admin cannot rename the workspace');
select lives_ok($$select public.invite_member(tests.ws('A'), 'v1@example.test', 'viewer')$$, 'admin can invite a viewer');
select lives_ok($$select public.invite_member(tests.ws('A'), 'b1@example.test', 'bookkeeper', 'selected', array[tests.corp('A1')])$$, 'admin can invite a bookkeeper for one corporation');
select throws_ok($$select public.invite_member(tests.ws('A'), 'a1@example.test', 'admin')$$, '42501', null, 'admin cannot invite an admin');
select throws_ok($$select public.invite_member(tests.ws('A'), 'c1@example.test', 'accountant')$$, '42501', null, 'admin cannot invite an accountant');
select throws_ok($$select public.invite_member(tests.ws('A'), 'o1@example.test', 'owner')$$, '42501', null, 'nobody can invite an owner');
select throws_ok($$select public.change_member_role(tests.ws('A'), tests.u('alice'), 'viewer')$$, '42501', null, 'admin cannot demote the owner');
select throws_ok($$select public.change_member_role(tests.ws('A'), tests.u('gus'), 'viewer')$$, '42501', null, 'admin cannot change another admin');
select throws_ok($$select public.change_member_role(tests.ws('A'), tests.u('erin'), 'admin')$$, '42501', null, 'admin cannot promote a viewer to admin');
select throws_ok($$select public.remove_member(tests.ws('A'), tests.u('frank'))$$, '42501', null, 'admin cannot remove an accountant');
select throws_ok($$select public.transfer_ownership(tests.ws('A'), tests.u('carol'))$$, '42501', null, 'admin cannot transfer ownership');
select throws_ok($$select public.close_workspace(tests.ws('A'))$$, '42501', null, 'admin cannot close the workspace');
select throws_ok($$select public.approve_support_access(md5('grant')::uuid)$$, 'P0002', null, 'admin cannot approve support access (unknown grant)');
select tests.logout();

-- ── Corporation-scoped Admin (gus, A1 only) ─────────────────────────────────────────────────────────────
select tests.login_as(tests.u('gus'));
select results_eq($$select legal_name from public.corporations$$, array['A1 Corp'], 'scoped admin sees only A1');
select ok((select count(*) from public.audit_log_view where corporation_id = tests.corp('A1')) >= 1, 'scoped admin reads A1''s audit rows');
select results_eq($$select count(*)::int from public.audit_log_view where corporation_id is distinct from tests.corp('A1')$$, array[0], 'scoped admin reads no audit row of A2, B1 or a workspace-level row');
select results_eq($$select count(*)::int from public.invitations$$, array[0], 'scoped admin cannot read invitations');
select results_eq($$select count(*)::int from public.workspace_members$$, array[1], 'scoped admin cannot list the team');
select throws_ok($$select public.invite_member(tests.ws('A'), 'g@example.test', 'viewer')$$, '42501', null, 'scoped admin cannot invite (team management needs all-corporation scope)');
select throws_ok($$select public.create_corporation(tests.ws('A'), 'G Corp')$$, '42501', null, 'scoped admin cannot create a corporation');
select lives_ok($$select public.update_corporation_settings(tests.corp('A1'), '{"operating_name":"Gus"}')$$, 'scoped admin can change settings of A1');
select throws_ok($$select public.update_corporation_settings(tests.corp('A2'), '{"operating_name":"Gus"}')$$, 'P0002', null, 'scoped admin cannot change settings of A2');
select tests.logout();

-- ── Accountant (all): reads and audits everything, manages nothing ─────────────────────────────────────
select tests.login_as(tests.u('frank'));
select ok((select count(*) from public.audit_log_view where corporation_id = tests.corp('A1')) >= 1
       and (select count(*) from public.audit_log_view where corporation_id = tests.corp('A2')) >= 1, 'accountant reads both corporations'' audit rows');
select results_eq($$select count(*)::int from public.audit_log_view where corporation_id is null or workspace_id <> tests.ws('A')$$, array[0], 'accountant reads no workspace-level audit row and nothing of workspace B');
select throws_ok($$select public.invite_member(tests.ws('A'), 'f@example.test', 'viewer')$$, '42501', null, 'accountant cannot manage the team');
select throws_ok($$select public.change_member_role(tests.ws('A'), tests.u('erin'), 'bookkeeper')$$, '42501', null, 'accountant cannot change roles');
select throws_ok($$select public.update_corporation_settings(tests.corp('A1'), '{"legal_name":"F"}')$$, '42501', null, 'accountant cannot change corporation legal settings');
select throws_ok($$select public.close_workspace(tests.ws('A'))$$, '42501', null, 'accountant cannot close the workspace');
select lives_ok($$select public.create_document(tests.corp('A2'), 'acct.pdf', 'application/pdf', 5)$$, 'accountant can upload documents');
select tests.logout();

select * from finish();
rollback;
