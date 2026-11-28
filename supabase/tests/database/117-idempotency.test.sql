-- Phase 8: Idempotency-Key bookkeeping: new, replay, mismatch, in-progress, stale takeover, release on failure, no API access.
begin;
select no_plan();
select tests.build_world();
create function pg_temp.h(c text) returns text language sql immutable as $$ select repeat(c, 64) $$;
grant execute on function pg_temp.h(text) to public;

select is(workflow.idempotency_begin(tests.u('alice'), 'key-00000001', pg_temp.h('a'))->>'state', 'new', 'a first call is new');
select is(workflow.idempotency_begin(tests.u('alice'), 'key-00000001', pg_temp.h('a'))->>'state', 'in_progress', 'a twin while the first runs is in progress');
select is(workflow.idempotency_begin(tests.u('alice'), 'key-00000001', pg_temp.h('b'))->>'state', 'mismatch', 'the same key with another request is a mismatch');
select lives_ok($$select workflow.idempotency_finish(tests.u('alice'), 'key-00000001', 201, '{"id":"x"}'::jsonb)$$, 'finish stores a 2xx');
select is(workflow.idempotency_begin(tests.u('alice'), 'key-00000001', pg_temp.h('a')), '{"state":"replay","status":201,"body":{"id":"x"}}'::jsonb, 'the retry replays the stored response');
select is(workflow.idempotency_begin(tests.u('bob'), 'key-00000001', pg_temp.h('a'))->>'state', 'new', 'another user''s same key is independent');

-- a failure releases the key
select workflow.idempotency_begin(tests.u('alice'), 'key-00000002', pg_temp.h('c'));
select workflow.idempotency_finish(tests.u('alice'), 'key-00000002', 422, '{"code":"x"}'::jsonb);
select is((select count(*)::int from ops.idempotency_keys where user_id = tests.u('alice') and key = 'key-00000002'), 0, 'a non-2xx releases the key');
select is(workflow.idempotency_begin(tests.u('alice'), 'key-00000002', pg_temp.h('c'))->>'state', 'new', 'and the retry runs for real');

-- a crashed attempt (older than 2 minutes) is taken over
update ops.idempotency_keys set created_at = now() - interval '3 minutes' where user_id = tests.u('alice') and key = 'key-00000002';
select is(workflow.idempotency_begin(tests.u('alice'), 'key-00000002', pg_temp.h('c'))->>'state', 'new', 'a stale in-progress row is taken over');

-- validation and access
select throws_ok($$select workflow.idempotency_begin(tests.u('alice'), 'short', pg_temp.h('a'))$$, '22023', null, 'a short key is refused');
select throws_ok($$select workflow.idempotency_begin(tests.u('alice'), 'key-00000009', 'tooshort')$$, '22023', null, 'a bad hash is refused');
select tests.login_as(tests.u('alice'));
select throws_ok($$select * from ops.idempotency_keys$$, '42501', null, 'authenticated cannot read the table');
select tests.logout();
select tests.login_as_anon();
select throws_ok($$select * from ops.idempotency_keys$$, '42501', null, 'anon cannot read the table');
select tests.logout();
select * from finish();
rollback;
