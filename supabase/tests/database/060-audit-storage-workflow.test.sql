-- Audit log, storage policies, support grants, workflow functions (service_role only) and actor handling.
begin;
select plan(43);
select tests.build_world();

-- ── Audit: append-only, partitioned, partitions closed ───────────────────────────────────────────────────
select throws_ok($$update audit.audit_logs set action = 'x'$$, '42501', null, 'even the owner role cannot UPDATE an audit row');
select throws_ok($$delete from audit.audit_logs$$, '42501', null, 'even the owner role cannot DELETE an audit row');
select throws_ok($$truncate audit.audit_logs$$, '42501', null, 'TRUNCATE of the audit table is blocked');
select throws_ok($$truncate audit.audit_logs_default$$, '42501', null, 'TRUNCATE of a partition is blocked');
select throws_ok($$update audit.audit_logs_2026_11 set action = 'x'$$, '42501', null, 'UPDATE on a partition is blocked');
insert into audit.audit_logs (workspace_id, actor_kind, action, entity_type, created_at) values (tests.ws('A'), 'system', 'far.future', 'x', '2045-01-01 00:00:00+00');
select is((select tableoid::regclass::text from audit.audit_logs where action = 'far.future'), 'audit.audit_logs_default', 'a row outside every monthly partition lands in the default partition instead of failing');
select is((select audit.ensure_partitions(0)), 0, 'ensure_partitions is idempotent');
select tests.login_as(tests.u('alice'));
select throws_ok($$select count(*) from audit.audit_logs_2026_11$$, '42501', null, 'a partition cannot be read directly by a user');
select ok((select count(*) from public.audit_log_view where corporation_id = tests.corp('A1')) = 1, 'the owner reads A1''s audit row through the view');
select ok((select count(*) from public.audit_log_view where corporation_id is null and workspace_id = tests.ws('A')) >= 1, 'an all-scope owner also reads workspace-level rows');
select ok((select count(*) from public.audit_log_view where workspace_id is null) = 1, 'a user reads their own sign-in event');
select tests.logout();
select tests.login_as(tests.u('bob'));
select results_eq($$select count(*)::int from public.audit_log_view where actor_user_id = tests.u('alice')$$, array[0], 'bob cannot read alice''s audit rows, including her sign-in event');
select tests.logout();

-- ── Storage: a readable object is an AVAILABLE document the caller may read ──────────────────────────────
insert into public.documents (corporation_id, file_name, content_type, file_size, status, is_sensitive, uploaded_by)
  values (tests.corp('A1'), 'pending.pdf', 'application/pdf', 5, 'pending', false, tests.u('alice'));
insert into storage.objects (bucket_id, name, owner_id) select 'documents', storage_path, null from public.documents on conflict do nothing;  -- tolerant of objects left by integration runs
insert into storage.objects (bucket_id, name) values ('documents', tests.ws('A') || '/' || tests.corp('A1') || '/orphan/no-row.pdf');
select tests.login_as(tests.u('dave'));   -- bookkeeper, A1 only
select results_eq($$select count(*)::int from storage.objects where bucket_id = 'documents'$$, array[2], 'bookkeeper reads A1''s two available objects: not A2''s, B''s, the pending one or the orphan');
select results_eq($$select count(*)::int from storage.objects where name like tests.ws('B') || '%'$$, array[0], 'a path guessed from another workspace returns nothing');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('documents', tests.ws('A') || '/' || tests.corp('A1') || '/x/y.pdf')$$, '42501', null, 'a user cannot insert an object directly');
select results_eq($$with u as (update storage.objects set name = name || 'x' where bucket_id = 'documents' returning 1) select count(*)::int from u$$, array[0], 'a user cannot rename an object');
select throws_ok($$delete from storage.objects where bucket_id = 'documents'$$, null, null, 'a user cannot delete an object (Supabase blocks direct deletes outright)');
select tests.logout();
select tests.login_as(tests.u('erin'));   -- viewer
select results_eq($$select count(*)::int from storage.objects where bucket_id = 'documents'$$, array[1], 'a viewer reads only the object of the non-sensitive document');
select tests.logout();
select tests.login_as(tests.u('bob'));
select results_eq($$select count(*)::int from storage.objects where bucket_id = 'documents'$$, array[1], 'bob reads only B1''s object');
select tests.logout();
select tests.login_as(tests.u('mallory'));
select results_eq($$select count(*)::int from storage.objects where bucket_id = 'documents'$$, array[0], 'a stranger reads no object');
select tests.logout();
select tests.login_as_anon();
select results_eq($$select count(*)::int from storage.objects$$, array[0], 'anon lists no storage object (RLS)');
select tests.logout();

-- ── Support access grants: the Owner controls them; nobody else ─────────────────────────────────────────
select tests.create_user('staffer');
insert into platform.platform_staff (user_id) values (tests.u('staffer'));
insert into platform.support_access_grants (id, staff_user_id, workspace_id, scope, reason)
  values (md5('g1')::uuid, tests.u('staffer'), tests.ws('A'), 'read_metadata', 'investigating a ticket');
select tests.login_as(tests.u('carol'));
select throws_ok($$select public.approve_support_access(md5('g1')::uuid)$$, '42501', null, 'an admin cannot approve support access');
select tests.logout();
select tests.login_as(tests.u('bob'));
select throws_ok($$select public.approve_support_access(md5('g1')::uuid)$$, 'P0002', null, 'another workspace''s owner cannot see the grant');
select tests.logout();
select tests.login_as(tests.u('alice'));
select throws_ok($$select public.approve_support_access(md5('g1')::uuid, 600)$$, '22023', null, 'a grant longer than 8 hours is refused');
select lives_ok($$select public.approve_support_access(md5('g1')::uuid, 60)$$, 'the owner approves for an hour');
select lives_ok($$select public.revoke_support_access(md5('g1')::uuid)$$, 'and can revoke it at any time');
select tests.logout();
select ok((select revoked_at is not null and expires_at <= starts_at + interval '8 hours' from platform.support_access_grants where id = md5('g1')::uuid), 'the grant is revoked and was time-limited');
select throws_ok($$update platform.support_access_grants set expires_at = starts_at + interval '9 hours' where id = md5('g1')::uuid$$, '23514', null, 'the database refuses a grant over 8 hours');

-- ── workflow.* : secret key only, actor re-verified in SQL ────────────────────────────────────────────────
select tests.login_as(tests.u('alice'));
select throws_ok($$select workflow.rate_limit_hit('k', 5, 60)$$, '42501', null, 'a user session cannot call workflow functions');
select tests.logout();
select tests.login_as_service();
select ok(workflow.rate_limit_hit('login:1.2.3.4', 2, 60) and workflow.rate_limit_hit('login:1.2.3.4', 2, 60), 'the first two calls in a window are allowed');
select ok(not workflow.rate_limit_hit('login:1.2.3.4', 2, 60), 'the third is refused');
select ok(workflow.rate_limit_hit('login:5.6.7.8', 2, 60), 'another key is unaffected');
select throws_ok($$select workflow.rate_limit_hit('', 2, 60)$$, '22023', null, 'an invalid rate-limit call is refused');
select is(auth.uid(), null, 'under the secret key auth.uid() is NULL, so workflow functions take the actor as a parameter');
-- finalize_document
select tests.logout();
create temp table pend as select id from public.documents where file_name = 'pending.pdf';
grant select on pend to service_role;
select tests.login_as_service();
select throws_ok(format($$select workflow.finalize_document(%L, %L, %L, true, %L, 5)$$, tests.u('erin'), tests.corp('A1'), (select id from pend), repeat('a', 64)), 'P0002', null, 'a viewer cannot finalize an upload');
select throws_ok(format($$select workflow.finalize_document(%L, %L, %L, true, %L, 5)$$, tests.u('bob'), tests.corp('A1'), (select id from pend), repeat('a', 64)), 'P0002', null, 'a user of another workspace cannot finalize it');
select throws_ok(format($$select workflow.finalize_document(%L, %L, %L, true, %L, 5)$$, tests.u('dave'), tests.corp('A2'), (select id from pend), repeat('a', 64)), 'P0002', null, 'the document must belong to the corporation named');
select lives_ok(format($$select workflow.finalize_document(%L, %L, %L, true, %L, 5)$$, tests.u('dave'), tests.corp('A1'), (select id from pend), repeat('a', 64)), 'a bookkeeper of the corporation finalizes it');
select throws_ok(format($$select workflow.finalize_document(%L, %L, %L, true, %L, 5)$$, tests.u('dave'), tests.corp('A1'), (select id from pend), repeat('a', 64)), 'P0002', null, 'a finalized document cannot be finalized again');
select lives_ok($$select workflow.log_auth_event(tests.u('alice'), 'sign_in', '{"password":"hunter2","ip":"1.2.3.4"}')$$, 'a sign-in event is recorded');
select throws_ok($$select workflow.log_auth_event(tests.u('alice'), 'made_up_event')$$, '22023', null, 'an unknown event name is refused');
select tests.logout();
select ok(not exists (select 1 from audit.audit_logs where metadata::text like '%hunter2%'), 'credentials passed in metadata never reach the audit log');
select ok((select status from public.documents where id = (select id from pend)) = 'available', 'the document is now available');

select * from finish();
rollback;
