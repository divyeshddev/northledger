-- Cross-tenant isolation (docs/security/TENANT-ISOLATION.md §4). Two workspaces, real roles and claims; every
-- statement runs as `authenticated` with a verified-token claim set, exactly as PostgREST would run it.
-- Bob owns workspace B. Alice owns workspace A. Mallory belongs to nothing.
begin;
select plan(77);
select tests.build_world();

-- ── 1. Reads: a user sees none of another workspace's rows in ANY table or view ─────────────────────────────
select tests.login_as(tests.u('bob'));
select results_eq($$select count(*)::int from public.workspaces where id = tests.ws('A')$$, array[0], 'bob cannot read workspace A');
select results_eq($$select count(*)::int from public.workspace_members where workspace_id = tests.ws('A')$$, array[0], 'bob cannot read A''s members');
select results_eq($$select count(*)::int from public.corporations where workspace_id = tests.ws('A')$$, array[0], 'bob cannot read A''s corporations');
select results_eq($$select count(*)::int from public.corporation_members where workspace_id = tests.ws('A')$$, array[0], 'bob cannot read A''s corporation_members');
select results_eq($$select count(*)::int from public.invitations where workspace_id = tests.ws('A')$$, array[0], 'bob cannot read A''s invitations');
select results_eq($$select count(*)::int from public.invitation_corporations where workspace_id = tests.ws('A')$$, array[0], 'bob cannot read A''s invitation_corporations');
select results_eq($$select count(*)::int from public.workspace_entitlements where workspace_id = tests.ws('A')$$, array[0], 'bob cannot read A''s entitlements');
select results_eq($$select count(*)::int from public.documents where workspace_id = tests.ws('A')$$, array[0], 'bob cannot read A''s documents');
select results_eq($$select count(*)::int from public.notifications where workspace_id = tests.ws('A')$$, array[0], 'bob cannot read A''s notifications');
select results_eq($$select count(*)::int from public.audit_log_view where workspace_id = tests.ws('A')$$, array[0], 'bob cannot read A''s audit rows');
select results_eq($$select count(*)::int from public.profiles where id = tests.u('alice')$$, array[0], 'bob cannot read alice''s profile');
select results_eq($$select count(*)::int from public.corporations$$, array[1], 'bob sees exactly his own corporation');
-- guessing a record id returns nothing, not an error that reveals existence
select results_eq(format($$select count(*)::int from public.documents where id = %L$$,
  (select id from public.documents where file_name = 'a1-sensitive.pdf')), array[0], 'bob guessing a document id from A gets no row');

-- ── 2. Writes: no direct DML anywhere; every path through a function is refused ─────────────────────────────
select throws_ok($$insert into public.corporations (workspace_id, legal_name, fiscal_year_end_month, fiscal_year_end_day) values (tests.ws('A'), 'x', 12, 31)$$, '42501', null, 'bob cannot insert a corporation into A');
select throws_ok($$insert into public.workspace_members (workspace_id, user_id, role) values (tests.ws('A'), tests.u('bob'), 'owner')$$, '42501', null, 'bob cannot make himself A''s owner');
select throws_ok($$insert into public.corporation_members (workspace_id, corporation_id, user_id, workspace_member_id, role) values (tests.ws('A'), tests.corp('A1'), tests.u('bob'), md5('x')::uuid, 'owner')$$, '42501', null, 'bob cannot grant himself corporation access');
select throws_ok($$insert into public.documents (corporation_id, file_name, content_type, file_size) values (tests.corp('A1'), 'x.pdf', 'application/pdf', 5)$$, '42501', null, 'bob cannot insert a document into A1');
select throws_ok($$insert into public.invitations (workspace_id, email, role, corporation_scope, token_hash, expires_at) values (tests.ws('A'), 'x@y.zz', 'owner', 'all', sha256('q'::bytea), now() + interval '1 day')$$, '42501', null, 'bob cannot create invitations directly');
select throws_ok($$update public.workspace_members set role = 'owner' where user_id = tests.u('bob')$$, '42501', null, 'bob cannot escalate his own role by UPDATE');
select throws_ok($$update public.corporation_members set role = 'owner' where user_id = tests.u('bob')$$, '42501', null, 'bob cannot escalate by updating corporation_members');
select throws_ok($$update public.corporations set legal_name = 'hacked' where id = tests.corp('A1')$$, '42501', null, 'bob cannot update A1');
select throws_ok($$update public.workspaces set status = 'closed' where id = tests.ws('A')$$, '42501', null, 'bob cannot update workspace A');
select throws_ok($$delete from public.corporations where id = tests.corp('A1')$$, '42501', null, 'bob cannot delete A1');
select throws_ok($$delete from public.workspace_members where workspace_id = tests.ws('A')$$, '42501', null, 'bob cannot delete A''s members');
select throws_ok($$delete from public.documents where corporation_id = tests.corp('A1')$$, '42501', null, 'bob cannot delete A''s documents');
select throws_ok($$truncate public.documents$$, '42501', null, 'bob cannot truncate');
select throws_ok($$delete from public.audit_log_view$$, '42501', null, 'bob cannot delete audit rows');
select throws_ok($$update audit.audit_logs set action = 'x'$$, '42501', null, 'bob cannot update audit rows');
select results_eq($$with u as (update public.profiles set full_name = 'Pwned' where id = tests.u('alice') returning 1) select count(*)::int from u$$, array[0], 'bob''s UPDATE of alice''s profile touches no row');
select results_eq($$with u as (update public.notifications set read_at = now() where user_id = tests.u('ivan') returning 1) select count(*)::int from u$$, array[0], 'bob cannot mark ivan''s notification read');
select lives_ok($$update public.profiles set full_name = 'Bob B.' where id = tests.u('bob')$$, 'bob can update his own profile');
select throws_ok($$update public.profiles set email = 'x@y.zz' where id = tests.u('bob')$$, '42501', null, 'bob cannot rewrite his display email');

-- function paths: swapping workspace / corporation / record ids always fails with "not found"
select throws_ok($$select public.create_corporation(tests.ws('A'), 'Evil Inc')$$, 'P0002', null, 'create_corporation in A is refused');
select throws_ok($$select public.create_document(tests.corp('A1'), 'x.pdf', 'application/pdf', 5)$$, 'P0002', null, 'create_document in A1 is refused');
select throws_ok($$select public.invite_member(tests.ws('A'), 'x@example.test', 'viewer')$$, 'P0002', null, 'invite_member in A is refused');
select throws_ok($$select public.update_corporation_settings(tests.corp('A1'), '{"legal_name":"x"}')$$, 'P0002', null, 'update_corporation_settings on A1 is refused');
select throws_ok($$select public.update_workspace(tests.ws('A'), 'x')$$, 'P0002', null, 'update_workspace on A is refused');
select throws_ok($$select public.change_member_role(tests.ws('A'), tests.u('carol'), 'viewer')$$, 'P0002', null, 'change_member_role in A is refused');
select throws_ok($$select public.remove_member(tests.ws('A'), tests.u('carol'))$$, 'P0002', null, 'remove_member in A is refused');
select throws_ok($$select public.set_member_scope(tests.ws('A'), tests.u('carol'), 'all')$$, 'P0002', null, 'set_member_scope in A is refused');
select throws_ok($$select public.transfer_ownership(tests.ws('A'), tests.u('bob'))$$, 'P0002', null, 'transfer_ownership of A to bob is refused');
select throws_ok($$select public.close_workspace(tests.ws('A'))$$, 'P0002', null, 'close_workspace on A is refused');
select throws_ok($$select public.revoke_invitation(md5('inv:A')::uuid)$$, 'P0002', null, 'revoke_invitation of A''s invitation is refused');
select throws_ok($$select public.leave_workspace(tests.ws('A'))$$, 'P0002', null, 'leave_workspace of a workspace he is not in is refused');
select throws_ok($$select public.approve_support_access(md5('grant')::uuid)$$, 'P0002', null, 'approve_support_access on an unknown grant is refused');
select throws_ok($$select public.accept_invitation(repeat('a', 64))$$, 'NL002', null, 'a guessed invitation token is refused');
select tests.logout();

-- ── 3. Mass assignment and parent/child mismatches are stopped by the database itself (as postgres) ───────
insert into public.documents (workspace_id, corporation_id, file_name, content_type, file_size)
  values (tests.ws('B'), tests.corp('A1'), 'sneaky.pdf', 'application/pdf', 5);
select is((select workspace_id from public.documents where file_name = 'sneaky.pdf'), tests.ws('A'),
  'a document inserted with the wrong workspace_id is re-keyed to its corporation''s workspace');
select throws_ok($$update public.documents set corporation_id = tests.corp('B1') where file_name = 'a1-open.pdf'$$, '42501', null, 'a document cannot be moved to another corporation');
select throws_ok($$update public.documents set storage_path = 'x/y/z' where file_name = 'a1-open.pdf'$$, '42501', null, 'a document''s storage path is immutable');
select throws_ok($$insert into public.invitation_corporations (invitation_id, workspace_id, corporation_id) values (md5('inv:B')::uuid, tests.ws('B'), tests.corp('A1'))$$, '23503', null, 'composite FK: an invitation of B cannot point at a corporation of A');
select throws_ok($$insert into public.corporation_members (workspace_id, corporation_id, user_id, workspace_member_id, role)
  select tests.ws('B'), tests.corp('A1'), user_id, id, role from public.workspace_members where user_id = tests.u('bob')$$, '23503', null, 'composite FK: a B member cannot get a row for A''s corporation');
select throws_ok($$insert into public.corporation_members (workspace_id, corporation_id, user_id, workspace_member_id, role)
  select tests.ws('A'), tests.corp('A2'), user_id, id, 'owner' from public.workspace_members where user_id = tests.u('dave')$$, '23503', null, 'composite FK: a corporation_members row cannot carry a role that differs from the member''s role');
select throws_ok($$insert into public.notifications (user_id, workspace_id, corporation_id, kind, title) values (tests.u('bob'), tests.ws('B'), tests.corp('A1'), 'x', 'x')$$, '23503', null, 'composite FK: a notification cannot name a corporation of another workspace');
select throws_ok($$update public.corporation_members set workspace_id = tests.ws('B') where user_id = tests.u('dave')$$, '23503', null, 'a corporation_members row cannot be re-keyed to another workspace');

-- ── 4. Access-table maintenance: no orphan access, exactly one owner ─────────────────────────────────────
select throws_ok($$set constraints all immediate; update public.workspace_members set status = 'removed', removed_at = now() where user_id = tests.u('dave') and workspace_id = tests.ws('A')$$, '23514', null, 'a member cannot be marked removed while corporation access remains');
select throws_ok($$set constraints all immediate; update public.workspace_members set role = 'admin' where user_id = tests.u('alice') and workspace_id = tests.ws('A')$$, '23514', null, 'a workspace cannot be left without an owner');
select throws_ok($$update public.workspace_members set role = 'owner' where user_id = tests.u('carol') and workspace_id = tests.ws('A')$$, '23505', null, 'a workspace cannot have two active owners');
select throws_ok($$insert into public.workspace_members (workspace_id, user_id, role, corporation_scope) values (tests.ws('A'), tests.u('mallory'), 'owner', 'selected')$$, '23514', null, 'an owner always has all-corporation scope');
select throws_ok($$insert into public.invitations (workspace_id, email, role, corporation_scope, token_hash, expires_at) values (tests.ws('A'), 'z@z.zz', 'owner', 'all', sha256('zz'::bytea), now() + interval '1 day')$$, '23514', null, 'an invitation can never grant ownership');
select throws_ok($$insert into public.invitations (workspace_id, email, role, corporation_scope, token_hash, expires_at) values (tests.ws('A'), 'z@z.zz', 'viewer', 'all', sha256('zz'::bytea), now() + interval '30 days')$$, '23514', null, 'an invitation expires within 7 days');

-- ── 5. A user in two workspaces: the database shows both; the API selects one (see integration tests) ─────
select tests.login_as(tests.u('ivan'));
select results_eq($$select count(*)::int from public.workspaces$$, array[2], 'ivan sees workspaces A and B');
select results_eq($$select count(*)::int from public.corporations$$, array[3], 'ivan sees A1, A2 and B1');
select results_eq($$select legal_name from public.corporations where workspace_id = tests.ws('B')$$, array['B1 Corp'], 'ivan sees only B1 when he asks for B');
select results_eq($$select count(*)::int from public.corporations where id = tests.corp('B1') and workspace_id = tests.ws('A')$$, array[0], 'a B corporation is never returned under A''s id');
select tests.logout();

-- ── 6. Anonymous and secret-key sessions reach nothing ──────────────────────────────────────────────────
select tests.login_as_anon();
select throws_ok($$select count(*) from public.workspaces$$, '42501', null, 'anon cannot read workspaces');
select throws_ok($$select count(*) from public.documents$$, '42501', null, 'anon cannot read documents');
select throws_ok($$select public.create_workspace('x')$$, '42501', null, 'anon cannot call create_workspace');
select tests.logout();
select tests.login_as_service();
select throws_ok($$select count(*) from public.workspaces$$, '42501', null, 'the secret key has no table grant: it cannot read workspaces');
select throws_ok($$select count(*) from public.corporation_members$$, '42501', null, 'the secret key cannot read corporation_members');
select throws_ok($$select public.create_workspace('x')$$, '42501', null, 'the secret key cannot call user RPCs');
select throws_ok($$select private.corporations_with('corporation.read')$$, '42501', null, 'the secret key cannot call policy helpers');
select tests.logout();

-- ── 7. Platform staff are not tenant members: a staff JWT reads zero tenant rows ────────────────────────
select tests.create_user('staffer');
insert into platform.platform_staff (user_id) values (tests.u('staffer'));
select tests.login_as(tests.u('staffer'), 'aal2');
select results_eq($$select (select count(*) from public.workspaces) + (select count(*) from public.corporations)
  + (select count(*) from public.documents) + (select count(*) from public.workspace_members)
  + (select count(*) from public.audit_log_view) + (select count(*) from public.invitations)$$, array[0::bigint], 'a platform staff JWT reads no tenant row');
select throws_ok($$select count(*) from platform.platform_staff$$, '42501', null, 'staff table is not readable through the API roles');
select tests.logout();

-- ── 8. SECURITY DEFINER functions give a stranger nothing ───────────────────────────────────────────────
select tests.login_as(tests.u('mallory'));
select throws_ok($$select public.update_corporation_settings(tests.corp('B1'), '{"operating_name":"x"}')$$, 'P0002', null, 'mallory cannot change B1 through a definer function');
select throws_ok($$select public.create_document(tests.corp('B1'), 'x.pdf', 'application/pdf', 5)$$, 'P0002', null, 'mallory cannot create a document in B1');
select is(private.my_workspaces(), '{}'::uuid[], 'mallory belongs to no workspace');
select is(private.corporations_with('corporation.read'), '{}'::uuid[], 'mallory holds no corporation capability');
select tests.logout();

select * from finish();
rollback;
