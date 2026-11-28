-- Phase 8: device tokens for push notifications: own rows only, the token is never readable through the Data API, writes only
-- through workflow.*, a token moves with its current user, at most 20 active devices, revoke is audited.
begin;
select no_plan();
select tests.build_world();

create temp table d1 as select workflow.register_device(tests.u('alice'), 'ios', 'token-alice-ios-0000000001', 'iPhone', '1.0.0') as id;
grant select on d1 to public;
select is((select count(*)::int from public.device_tokens where user_id = tests.u('alice')), 1, 'alice has one device');
select is(workflow.register_device(tests.u('alice'), 'ios', 'token-alice-ios-0000000001', 'iPhone 15', '1.0.1'), (select id from d1), 'the same token refreshes the same row');
select is((select device_name from public.device_tokens where id = (select id from d1)), 'iPhone 15', 'and updates its name');
select throws_ok($$select workflow.register_device(tests.u('alice'), 'windows', 'token-alice-ios-0000000002')$$, '23514', null, 'an unknown platform is refused');
select throws_ok($$select workflow.register_device(tests.u('alice'), 'ios', 'short')$$, '23514', null, 'a token that is too short is refused');
select throws_ok($$select workflow.register_device(md5('nobody')::uuid, 'ios', 'token-nobody-000000000001')$$, 'P0002', null, 'an unknown user is refused');

-- visibility and column privileges
select tests.login_as(tests.u('alice'));
select is((select count(*)::int from public.device_tokens), 1, 'alice sees her own device');
select throws_ok($$select token from public.device_tokens$$, '42501', null, 'the token column cannot be read through the Data API');
select throws_ok($$insert into public.device_tokens (user_id, platform, token) values (tests.u('alice'), 'ios', 'token-direct-insert-0001')$$, '42501', null, 'no direct insert');
select throws_ok($$update public.device_tokens set revoked_at = null$$, '42501', null, 'no direct update');
select tests.logout();
select tests.login_as(tests.u('bob'));
select is((select count(*)::int from public.device_tokens), 0, 'bob sees none of alice''s devices');
select tests.logout();
select tests.login_as_anon();
select throws_ok($$select id from public.device_tokens$$, '42501', null, 'anon has no access');
select tests.logout();

-- a shared device: the token moves to the user who signs in on it
select workflow.register_device(tests.u('bob'), 'ios', 'token-alice-ios-0000000001', 'iPhone 15', '1.0.1');
select is((select user_id from public.device_tokens where id = (select id from d1)), tests.u('bob'), 'the token now belongs to bob');
select is((select count(*)::int from public.device_tokens where user_id = tests.u('alice')), 0, 'and not to alice');

-- the cap of 20 active devices
select workflow.register_device(tests.u('alice'), 'android', 'token-alice-android-' || lpad(g::text, 4, '0')) from generate_series(1, 22) g;
select is((select count(*)::int from public.device_tokens where user_id = tests.u('alice') and revoked_at is null), 20, 'at most 20 active devices');
select is((select count(*)::int from public.device_tokens where user_id = tests.u('alice') and revoked_at is not null), 2, 'the oldest were revoked');

-- revoke
create temp table d2 as select id from public.device_tokens where user_id = tests.u('alice') and revoked_at is null limit 1;
select throws_ok($$select workflow.revoke_device(tests.u('bob'), (select id from d2))$$, 'P0002', null, 'bob cannot revoke alice''s device');
select lives_ok($$select workflow.revoke_device(tests.u('alice'), (select id from d2))$$, 'alice revokes her device');
select isnt((select revoked_at from public.device_tokens where id = (select id from d2)), null, 'it is marked revoked');
select is((select count(*)::int from audit.audit_logs where action = 'device.revoked' and actor_user_id = tests.u('alice')), 1, 'the revoke is audited');
select is((select count(*)::int from audit.audit_logs where action = 'device.registered'), 25, 'every registration is audited');
select tests.logout();
select * from finish();
rollback;
