-- Review fixes (Fable, Phase 2a): access reduction survives read-only states; an invitation dies with its inviter's
-- authority; a re-invite cannot cancel someone else's invitation; a corporation-scoped Accountant sees one corporation;
-- callers who manage nobody learn nothing about membership; the helper agrees with auth.uid().
begin;
select plan(35);
select tests.build_world();
select tests.create_user('x1'); select tests.create_user('x2'); select tests.create_user('x3'); select tests.create_user('x4');
create temp table tok (label text, token text, id uuid);
grant select, insert on tok to authenticated;

-- ── Corporation-scoped Accountant (zed, A1 only) ─────────────────────────────────────────────────────────
select tests.login_as(tests.u('zed'));
select results_eq($$select legal_name from public.corporations$$, array['A1 Corp'], 'a scoped accountant sees only A1');
select results_eq($$select count(*)::int from public.documents$$, array[2], 'and only A1''s documents');
select results_eq($$select count(*)::int from public.audit_log_view where corporation_id is distinct from tests.corp('A1')$$, array[0], 'reads no audit row of another corporation or at workspace level');
select ok((select count(*) from public.audit_log_view where corporation_id = tests.corp('A1')) = 1, 'but reads A1''s');
select results_eq($$select count(*)::int from public.notifications$$, array[0], 'has no notifications');
select lives_ok($$select public.create_document(tests.corp('A1'), 'z.pdf', 'application/pdf', 5)$$, 'can upload to A1');
select throws_ok($$select public.create_document(tests.corp('A2'), 'z.pdf', 'application/pdf', 5)$$, 'P0002', null, 'cannot upload to A2');
select results_eq($$select count(*)::int from public.invitations$$, array[0], 'sees no invitations');
select tests.logout();

-- ── The claim helper agrees with auth.uid() ─────────────────────────────────────────────────────────────
select tests.login_as(tests.u('alice'));
select is(private.current_user_id(), auth.uid(), 'private.current_user_id() equals auth.uid() under a verified claim set');
select tests.logout();
select tests.login_as_service();
select is(auth.uid(), null, 'auth.uid() is NULL under the secret key');
select tests.logout();

-- ── Callers who manage nobody learn nothing about membership ─────────────────────────────────────────────
select tests.login_as(tests.u('dave'));
select throws_ok($$select public.change_member_role(tests.ws('A'), tests.u('erin'), 'viewer')$$, '42501', null, 'a bookkeeper gets "not allowed" for a real member…');
select throws_ok($$select public.change_member_role(tests.ws('A'), md5('nobody')::uuid, 'viewer')$$, '42501', null, '…and the same answer for someone who is not a member');
select throws_ok($$select public.remove_member(tests.ws('A'), md5('nobody')::uuid)$$, '42501', null, 'likewise for remove_member');
select tests.logout();

-- ── Re-invite and revoke ceilings ────────────────────────────────────────────────────────────────────────
select tests.login_as(tests.u('alice'));
insert into tok select 'owner-admin-inv', token, invitation_id from public.invite_member(tests.ws('A'), 'adm@example.test', 'admin');
insert into tok select 'x1', token, invitation_id from public.invite_member(tests.ws('A'), 'x1@example.test', 'viewer');
select tests.logout();
select tests.login_as(tests.u('carol'));
select throws_ok($$select public.invite_member(tests.ws('A'), 'adm@example.test', 'viewer')$$, '42501', null, 'an admin cannot replace the owner''s pending admin invitation');
select is((select role::text from public.invitations where email = 'adm@example.test' and status = 'pending'), 'admin', 'which stays pending as an admin invitation');
select throws_ok(format($$select public.revoke_invitation(%L)$$, (select id from tok where label = 'owner-admin-inv')), '42501', null, 'an admin cannot revoke an admin invitation');
select lives_ok(format($$select public.revoke_invitation(%L)$$, (select id from tok where label = 'x1')), 'an admin can revoke a viewer invitation');
select is((select status from public.invitations where id = (select id from tok where label = 'x1')), 'revoked', 'and it is revoked');
select tests.logout();
select tests.login_as(tests.u('erin'));
select throws_ok(format($$select public.revoke_invitation(%L)$$, (select id from tok where label = 'owner-admin-inv')), '42501', null, 'a viewer cannot revoke invitations');
select tests.logout();

-- ── An invitation dies with its inviter's authority ──────────────────────────────────────────────────────
select tests.login_as(tests.u('carol'));
insert into tok select 'x2', token, invitation_id from public.invite_member(tests.ws('A'), 'x2@example.test', 'viewer');
insert into tok select 'x3', token, invitation_id from public.invite_member(tests.ws('A'), 'x3@example.test', 'viewer');
select tests.logout();
select tests.login_as(tests.u('alice'));
select lives_ok($$select public.remove_member(tests.ws('A'), tests.u('carol'))$$, 'the owner removes the admin who issued two invitations');
select is((select count(*)::int from public.invitations where invited_by = tests.u('carol') and status = 'pending'), 0, 'her pending invitations are revoked in the same transaction');
select tests.logout();
select tests.login_as(tests.u('x2'));
select throws_ok(format($$select public.accept_invitation(%L)$$, (select token from tok where label = 'x2')), 'NL002', null, 'a removed inviter''s invitation cannot be accepted');
select tests.logout();
-- belt and braces: an invitation whose inviter lost authority by some other route is refused at acceptance
select tests.create_user('x5');
insert into public.invitations (id, workspace_id, email, role, corporation_scope, token_hash, expires_at, invited_by)
  values (md5('inv-by-dave')::uuid, tests.ws('A'), 'x5@example.test', 'viewer', 'all', sha256(convert_to(repeat('b', 64), 'utf8')), now() + interval '2 days', tests.u('dave'));
select tests.login_as(tests.u('x5'));
select throws_ok($$select public.accept_invitation(repeat('b', 64))$$, 'NL002', null, 'an invitation issued by a bookkeeper (no such authority) is refused at acceptance');
select tests.logout();
-- demotion revokes too
select tests.login_as(tests.u('alice'));
select lives_ok($$select public.change_member_role(tests.ws('A'), tests.u('gus'), 'bookkeeper')$$, 'the owner demotes an admin');
select tests.logout();

-- ── Read-only states never block reducing access ─────────────────────────────────────────────────────────
select tests.login_as(tests.u('alice'));
insert into tok select 'pending-viewer', token, invitation_id from public.invite_member(tests.ws('A'), 'x4@example.test', 'viewer');
select tests.logout();
update public.workspace_entitlements set mode = 'lapsed' where workspace_id = tests.ws('A');
select tests.create_user('staffer');
insert into platform.platform_staff (user_id) values (tests.u('staffer'));
insert into platform.support_access_grants (id, staff_user_id, workspace_id, scope, reason, approved_at, starts_at, expires_at, granted_by_owner_user_id)
  values (md5('g2')::uuid, tests.u('staffer'), tests.ws('A'), 'read_metadata', 'a ticket reason', now(), now(), now() + interval '1 hour', tests.u('alice'));
insert into platform.support_access_grants (id, staff_user_id, workspace_id, scope, reason)
  values (md5('g3')::uuid, tests.u('staffer'), tests.ws('A'), 'read_metadata', 'second ticket reason');
select tests.login_as(tests.u('alice'));
select throws_ok($$select public.invite_member(tests.ws('A'), 'late@example.test', 'viewer')$$, '42501', null, 'lapsed: inviting is blocked');
select throws_ok($$select public.change_member_role(tests.ws('A'), tests.u('erin'), 'bookkeeper')$$, '42501', null, 'lapsed: changing a role is blocked');
select throws_ok($$select public.approve_support_access(md5('g3')::uuid)$$, '42501', null, 'lapsed: approving new support access is blocked');
select ok(tests.ws('A') = any (private.workspaces_with('billing.manage')), 'lapsed: the owner can still manage billing (to resubscribe)');
select lives_ok($$select public.revoke_support_access(md5('g2')::uuid)$$, 'lapsed: the owner can revoke support access');
select lives_ok(format($$select public.revoke_invitation(%L)$$, (select id from tok where label = 'pending-viewer')), 'lapsed: the owner can revoke an invitation');
select lives_ok($$select public.remove_member(tests.ws('A'), tests.u('erin'))$$, 'lapsed: the owner can remove a member');
select tests.logout();
select tests.login_as(tests.u('x4'));
select throws_ok(format($$select public.accept_invitation(%L)$$, (select token from tok where label = 'pending-viewer')), 'NL002', null, 'lapsed: no one can join');
select tests.logout();
update public.workspace_entitlements set mode = 'free' where workspace_id = tests.ws('A');
update public.workspaces set status = 'closed' where id = tests.ws('A');
select tests.login_as(tests.u('alice'));
select lives_ok($$select public.remove_member(tests.ws('A'), tests.u('frank'))$$, 'closed: the owner can still remove a member');
select throws_ok($$select public.invite_member(tests.ws('A'), 'late2@example.test', 'viewer')$$, '42501', null, 'closed: inviting is blocked');
select throws_ok($$select public.update_corporation_settings(tests.corp('A1'), '{"operating_name":"x"}')$$, '42501', null, 'closed: settings are read-only');
select tests.logout();

select * from finish();
rollback;
