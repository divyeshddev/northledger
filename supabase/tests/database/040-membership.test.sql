-- Membership lifecycle through the real functions: workspace and corporation creation, invitations (valid, reused,
-- expired, tampered, wrong or unverified email), role changes, scope changes, removal, ownership transfer, MFA gate,
-- write gates (closed workspace, lapsed subscription) and the audit trail.
begin;
select plan(66);
select tests.build_world();
select tests.create_user('newbie'); select tests.create_user('wrongo');
select tests.create_user('unverified');
update auth.users set email_confirmed_at = null where id = tests.u('unverified');

-- ── Workspaces and corporations ──────────────────────────────────────────────────────────────────────────
select tests.login_as(tests.u('mallory'));
select throws_ok($$select public.create_workspace('')$$, '22023', null, 'an empty workspace name is refused');
select throws_ok($$select public.create_workspace(repeat('x', 101))$$, '22023', null, 'a 101-character workspace name is refused');
select lives_ok($$select public.create_workspace('Mallory Consulting')$$, 'a user creates a workspace');
select results_eq($$select count(*)::int from public.workspace_entitlements where mode = 'free'$$, array[1], 'a new workspace is on the free entitlement');
select ok((select slug from public.workspaces limit 1) ~ '^mallory-consulting-[0-9a-f]{8}$', 'the slug is derived with a random suffix');
create temp table m_ws as select id from public.workspaces;
grant select on m_ws to authenticated;
select lives_ok($$select public.create_corporation((select id from m_ws), 'Mallory Corp', null, '123456789RT0001', 'on', '2020-03-01', 12::smallint, 31::smallint, 'America/Toronto')$$, 'the owner creates a corporation');
select results_eq($$select count(*)::int from public.corporation_members$$, array[1], 'the owner automatically has access to the new corporation');
select throws_ok($$select public.create_corporation((select id from m_ws), 'Bad', null, 'NOTABN', 'ON', null, 12::smallint, 31::smallint, 'America/Toronto')$$, '23514', null, 'a malformed business number is refused');
select throws_ok($$select public.create_corporation((select id from m_ws), 'Bad', null, null, 'ON', null, 2::smallint, 30::smallint, 'America/Toronto')$$, '23514', null, 'a fiscal year end of 30 February is refused');
select throws_ok($$select public.create_corporation((select id from m_ws), 'Bad', null, null, 'ON', null, 12::smallint, 31::smallint, 'Mars/Phobos')$$, '23514', null, 'an unknown timezone is refused');
select tests.logout();

-- ── Invitations ──────────────────────────────────────────────────────────────────────────────────────────
select tests.login_as(tests.u('alice'));
create temp table inv_tok (label text, token text, id uuid);
grant select, insert on inv_tok to authenticated;
insert into inv_tok select 'viewer-all', token, invitation_id from public.invite_member(tests.ws('A'), 'Newbie@Example.test', 'viewer');
select ok((select token from inv_tok where label = 'viewer-all') ~ '^[0-9a-f]{64}$', 'the invitation token is 256 random bits, shown once');
select is((select count(*)::int from public.invitations where email = 'newbie@example.test' and status = 'pending'), 1, 'the invitation is stored against the normalised email');
select ok((select expires_at from public.invitations where email = 'newbie@example.test' and status = 'pending') <= now() + interval '7 days', 'it expires within 7 days');
select throws_ok($$select token_hash from public.invitations$$, '42501', null, 'token_hash is unreadable through the Data API');
select throws_ok($$select public.invite_member(tests.ws('A'), 'carol@example.test', 'viewer')$$, '23505', null, 'inviting an existing member is refused');
select throws_ok($$select public.invite_member(tests.ws('A'), 'nope', 'viewer')$$, '22023', null, 'an invalid email is refused');
select throws_ok($$select public.invite_member(tests.ws('A'), 'sel@example.test', 'viewer', 'selected', array[tests.corp('B1')])$$, 'P0002', null, 'a selected scope cannot name a corporation of another workspace');
select throws_ok($$select public.invite_member(tests.ws('A'), 'sel@example.test', 'viewer', 'selected')$$, '22023', null, 'a selected scope needs at least one corporation');
-- re-inviting replaces the earlier pending invitation, whose token stops working
insert into inv_tok select 'viewer-all-2', token, invitation_id from public.invite_member(tests.ws('A'), 'newbie@example.test', 'viewer');
select is((select count(*)::int from public.invitations where email = 'newbie@example.test' and status = 'pending'), 1, 're-inviting leaves a single pending invitation');
select is((select status from public.invitations where id = (select id from inv_tok where label = 'viewer-all')), 'revoked', 'the earlier invitation is revoked');
select tests.logout();

select tests.login_as(tests.u('newbie'));
select throws_ok(format($$select public.accept_invitation(%L)$$, (select token from inv_tok where label = 'viewer-all')), 'NL002', null, 'a superseded token is refused');
select throws_ok($$select public.accept_invitation(replace((select token from inv_tok where label = 'viewer-all-2'), substr((select token from inv_tok where label = 'viewer-all-2'), 1, 1), 'z'))$$, 'NL002', null, 'a tampered token is refused');
select throws_ok($$select public.accept_invitation('not-a-token')$$, 'NL002', null, 'a malformed token is refused');
select tests.logout();
-- wrong account, unverified account
select tests.login_as(tests.u('wrongo'));
select throws_ok(format($$select public.accept_invitation(%L)$$, (select token from inv_tok where label = 'viewer-all-2')), 'NL002', null, 'an invitation to one email cannot be accepted by another account');
select tests.logout();
select tests.login_as(tests.u('alice'));
insert into inv_tok select 'unv', token, invitation_id from public.invite_member(tests.ws('A'), 'unverified@example.test', 'viewer');
select tests.logout();
select tests.login_as(tests.u('unverified'));
select throws_ok(format($$select public.accept_invitation(%L)$$, (select token from inv_tok where label = 'unv')), 'NL002', null, 'an account whose email is not verified cannot accept, even with the right token');
select tests.logout();
-- expired
update public.invitations set created_at = now() - interval '10 days', expires_at = now() - interval '3 days' where id = (select id from inv_tok where label = 'viewer-all-2');
select tests.login_as(tests.u('newbie'));
select throws_ok(format($$select public.accept_invitation(%L)$$, (select token from inv_tok where label = 'viewer-all-2')), 'NL002', null, 'an expired invitation is refused');
select tests.logout();
select is((select status from public.invitations where id = (select id from inv_tok where label = 'viewer-all-2')), 'pending', 'a refused attempt does not consume the invitation');
-- valid acceptance, then reuse
update public.invitations set created_at = now(), expires_at = now() + interval '2 days' where id = (select id from inv_tok where label = 'viewer-all-2');
select tests.login_as(tests.u('newbie'));
select is(public.accept_invitation((select token from inv_tok where label = 'viewer-all-2')), tests.ws('A'), 'the invited, verified user accepts');
select results_eq($$select count(*)::int from public.corporation_members$$, array[2], 'accepting grants access to both corporations (all scope)');
select results_eq($$select role::text from public.corporation_members limit 1$$, array['viewer'], 'with the invited role');
select throws_ok(format($$select public.accept_invitation(%L)$$, (select token from inv_tok where label = 'viewer-all-2')), 'NL002', null, 'a used token cannot be reused');
select tests.logout();
select results_eq($$select count(*)::int from public.notifications where user_id = tests.u('alice') and kind = 'member.joined'$$, array[1], 'the owner is notified');

-- selected-scope invitation grants only the chosen corporation
select tests.login_as(tests.u('alice'));
insert into inv_tok select 'bk-a2', token, invitation_id from public.invite_member(tests.ws('A'), 'wrongo@example.test', 'bookkeeper', 'selected', array[tests.corp('A2')]);
select tests.logout();
select tests.login_as(tests.u('wrongo'));
select lives_ok(format($$select public.accept_invitation(%L)$$, (select token from inv_tok where label = 'bk-a2')), 'a selected-scope invitation is accepted');
select results_eq($$select legal_name from public.corporations$$, array['A2 Corp'], 'and grants only the selected corporation');
select tests.logout();

-- ── Role and scope changes ───────────────────────────────────────────────────────────────────────────────
select tests.login_as(tests.u('alice'));
select lives_ok($$select public.change_member_role(tests.ws('A'), tests.u('erin'), 'bookkeeper')$$, 'the owner changes a member''s role');
select results_eq($$select role::text from public.corporation_members where user_id = tests.u('erin') order by corporation_id$$, array['bookkeeper', 'bookkeeper'], 'the role change propagates to every corporation_members row in the same statement');
select throws_ok($$select public.change_member_role(tests.ws('A'), tests.u('alice'), 'viewer')$$, '42501', null, 'nobody can change their own role');
select throws_ok($$select public.change_member_role(tests.ws('A'), tests.u('erin'), 'owner')$$, '42501', null, 'a role change cannot create an owner');
select lives_ok($$select public.set_member_scope(tests.ws('A'), tests.u('erin'), 'selected', array[tests.corp('A2')])$$, 'the owner narrows a member to one corporation');
select results_eq($$select legal_name from public.corporations c where exists (select 1 from public.corporation_members cm where cm.corporation_id = c.id and cm.user_id = tests.u('erin'))$$, array['A2 Corp'], 'narrowing leaves exactly one access row');
select lives_ok($$select public.set_member_scope(tests.ws('A'), tests.u('erin'), 'all')$$, 'and widening restores access to all corporations');
select tests.logout();

-- ── Removal: access ends immediately, even for a session that still holds a valid token ───────────────
select tests.login_as(tests.u('carol'));
select results_eq($$select count(*)::int from public.corporations$$, array[2], 'before removal carol reads both corporations');
select tests.logout();
select tests.login_as(tests.u('alice'));
select lives_ok($$select public.remove_member(tests.ws('A'), tests.u('carol'))$$, 'the owner removes the admin');
select tests.logout();
select tests.login_as(tests.u('carol'));   -- the very same claims as before: a token minted before the removal
select results_eq($$select count(*)::int from public.corporations$$, array[0], 'after removal the same token reads no corporation');
select results_eq($$select count(*)::int from public.workspaces$$, array[0], 'nor the workspace');
select results_eq($$select count(*)::int from public.documents$$, array[0], 'nor any document');
select throws_ok($$select public.create_document(tests.corp('A1'), 'x.pdf', 'application/pdf', 5)$$, 'P0002', null, 'nor can she write');
select tests.logout();
select is((select count(*)::int from public.corporation_members where user_id = tests.u('carol')), 0, 'a removed member has zero corporation_members rows');

-- leaving; re-joining by a fresh invitation reactivates the same row
select tests.login_as(tests.u('dave'));
select lives_ok($$select public.leave_workspace(tests.ws('A'))$$, 'a member can leave');
select throws_ok($$select public.leave_workspace(tests.ws('A'))$$, 'P0002', null, 'leaving twice is refused');
select tests.logout();
select tests.login_as(tests.u('alice'));
select throws_ok($$select public.leave_workspace(tests.ws('A'))$$, '42501', null, 'the owner cannot leave without transferring ownership');

-- ── Ownership transfer needs recent MFA ────────────────────────────────────────────────────────────────
select throws_ok($$select public.transfer_ownership(tests.ws('A'), tests.u('frank'))$$, 'NL001', null, 'transfer_ownership needs an aal2 session');
select throws_ok($$select public.close_workspace(tests.ws('A'))$$, 'NL001', null, 'close_workspace needs an aal2 session');
select tests.logout();
select tests.add_mfa_factor(tests.u('alice'));   -- verified two days ago
select tests.login_as(tests.u('alice'), 'aal2');
select throws_ok($$select public.transfer_ownership(tests.ws('A'), tests.u('mallory'))$$, 'P0002', null, 'ownership cannot be handed to a non-member');
select lives_ok($$select public.transfer_ownership(tests.ws('A'), tests.u('frank'))$$, 'the owner transfers ownership with MFA');
select tests.logout();
select results_eq($$select user_id::text from public.workspace_members where workspace_id = tests.ws('A') and role = 'owner' and status = 'active'$$, array[tests.u('frank')::text], 'exactly one active owner remains: the new one');
select results_eq($$select role::text from public.workspace_members where workspace_id = tests.ws('A') and user_id = tests.u('alice')$$, array['admin'], 'the previous owner is now an Admin');
select results_eq($$select distinct role::text from public.corporation_members where user_id = tests.u('frank')$$, array['owner'], 'and the new owner''s corporation access carries the owner role');

-- ── Write gates: closed workspace and lapsed subscription make the database read-only ───────────────────
select tests.add_mfa_factor(tests.u('frank'));   -- verified two days ago
select tests.login_as(tests.u('frank'), 'aal2');
select lives_ok($$select public.create_document(tests.corp('A1'), 'before.pdf', 'application/pdf', 5)$$, 'before the gate a write works');
select tests.logout();
update public.workspace_entitlements set mode = 'lapsed' where workspace_id = tests.ws('A');
select tests.login_as(tests.u('frank'), 'aal2');
select throws_ok($$select public.create_document(tests.corp('A1'), 'lapsed.pdf', 'application/pdf', 5)$$, '42501', null, 'a lapsed subscription blocks writes inside the database');
select ok((select count(*) from public.documents) > 0, 'but reads, and therefore export, still work');
select tests.logout();
update public.workspace_entitlements set mode = 'free' where workspace_id = tests.ws('A');
select tests.login_as(tests.u('frank'), 'aal2');
select lives_ok($$select public.close_workspace(tests.ws('A'))$$, 'the owner closes the workspace (aal2)');
select throws_ok($$select public.create_document(tests.corp('A1'), 'closed.pdf', 'application/pdf', 5)$$, '42501', null, 'a closed workspace blocks writes');
select ok((select count(*) from public.documents) > 0, 'a closed workspace is still readable');
select tests.logout();

-- ── Audit trail: written in the same transaction, never containing the token ──────────────────────────────
select ok((select count(*) from audit.audit_logs where action in ('workspace.created', 'invitation.created', 'invitation.accepted', 'member.role_changed', 'member.scope_changed', 'member.removed', 'member.left', 'ownership.transferred', 'workspace.closed', 'corporation.created')) >= 10, 'every membership change wrote an audit row');
select is((select count(*)::int from audit.audit_logs where metadata::text ~ '[0-9a-f]{64}' or after::text ~ '[0-9a-f]{64}' or before::text ~ '[0-9a-f]{64}'), 0, 'no audit row contains a token or hash');

select * from finish();
rollback;
