-- Test-only helpers (NOT a migration: never shipped to staging or production). Committed on purpose, runs first,
-- and is idempotent. It creates the `tests` schema used by every later file.
create extension if not exists pgtap with schema extensions;
create schema if not exists tests;

-- Deterministic ids from names, so a test can say tests.u('alice') without keeping a lookup table.
create or replace function tests.u(p_name text) returns uuid language sql immutable as $$ select md5('user:' || p_name)::uuid $$;
create or replace function tests.ws(p_name text) returns uuid language sql immutable as $$ select md5('workspace:' || p_name)::uuid $$;
create or replace function tests.corp(p_name text) returns uuid language sql immutable as $$ select md5('corporation:' || p_name)::uuid $$;

create or replace function tests.create_user(p_name text) returns uuid language plpgsql as $$
declare v_id uuid := tests.u(p_name);
begin
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_name || '@example.test',
          '', now(), '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', initcap(p_name)), now(), now())
  on conflict (id) do nothing;
  return v_id;
end $$;

-- Becomes `authenticated` with the claims PostgREST would set for a verified token.
create or replace function tests.login_as(p_user uuid, p_aal text default 'aal1') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object(
    'sub', p_user, 'role', 'authenticated', 'aud', 'authenticated', 'aal', p_aal,
    'email', (select email from auth.users where id = p_user), 'is_anonymous', false)::text, true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

create or replace function tests.login_as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('role', 'anon', true);
end $$;

-- The secret key: role service_role, no subject.
create or replace function tests.login_as_service() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('role', 'service_role', true);
end $$;

create or replace function tests.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
end $$;

-- A verified TOTP factor whose first successful verification was `p_age` ago (the MFA gate looks at that, not at the JWT alone).
create or replace function tests.add_mfa_factor(p_user uuid, p_age interval default interval '2 days') returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.mfa_factors (id, user_id, factor_type, status, created_at, updated_at, friendly_name)
    values (v_id, p_user, 'totp', 'verified', now() - p_age, now() - p_age, 'test-' || substr(v_id::text, 1, 8));
  insert into auth.mfa_challenges (id, factor_id, created_at, verified_at, ip_address)
    values (gen_random_uuid(), v_id, now() - p_age, now() - p_age, '127.0.0.1');
  return v_id;
end $$;

-- Two workspaces, five roles, one corporation-scoped Admin and Bookkeeper, one user in both workspaces:
--   Workspace A: corporations A1, A2    Workspace B: corporation B1
--   alice owner(all) · carol admin(all) · gus admin(A1 only) · dave bookkeeper(A1 only) · erin viewer(all)
--   frank accountant(all) · zed accountant(A1 only) · ivan accountant(all) in A and bookkeeper(all) in B
--   bob owner(all) of B · heidi bookkeeper(all) in B     · mallory: member of nothing
-- Built as postgres (trusted setup). The membership FUNCTIONS are exercised in 040-membership.
create or replace function tests.build_world() returns void language plpgsql as $$
declare r record;
begin
  perform tests.create_user(n) from unnest(array['alice','bob','carol','dave','erin','frank','gus','heidi','ivan','mallory','zed']) n;
  insert into public.workspaces (id, name, slug) values (tests.ws('A'), 'Workspace A', 'workspace-a'), (tests.ws('B'), 'Workspace B', 'workspace-b');
  insert into public.workspace_entitlements (workspace_id) values (tests.ws('A')), (tests.ws('B'));
  insert into public.workspace_members (workspace_id, user_id, role, corporation_scope) values
    (tests.ws('A'), tests.u('alice'), 'owner', 'all'),
    (tests.ws('A'), tests.u('carol'), 'admin', 'all'),
    (tests.ws('A'), tests.u('gus'), 'admin', 'selected'),
    (tests.ws('A'), tests.u('dave'), 'bookkeeper', 'selected'),
    (tests.ws('A'), tests.u('erin'), 'viewer', 'all'),
    (tests.ws('A'), tests.u('frank'), 'accountant', 'all'),
    (tests.ws('A'), tests.u('ivan'), 'accountant', 'all'),
    (tests.ws('A'), tests.u('zed'), 'accountant', 'selected'),
    (tests.ws('B'), tests.u('bob'), 'owner', 'all'),
    (tests.ws('B'), tests.u('heidi'), 'bookkeeper', 'all'),
    (tests.ws('B'), tests.u('ivan'), 'bookkeeper', 'all');
  insert into public.corporations (id, workspace_id, legal_name, fiscal_year_end_month, fiscal_year_end_day) values
    (tests.corp('A1'), tests.ws('A'), 'A1 Corp', 12, 31),
    (tests.corp('A2'), tests.ws('A'), 'A2 Corp', 12, 31),
    (tests.corp('B1'), tests.ws('B'), 'B1 Corp', 12, 31);   -- trigger grants every all-scope member
  insert into public.corporation_members (workspace_id, corporation_id, user_id, workspace_member_id, role)
    select wm.workspace_id, tests.corp('A1'), wm.user_id, wm.id, wm.role from public.workspace_members wm
    where wm.workspace_id = tests.ws('A') and wm.corporation_scope = 'selected';
  insert into public.documents (corporation_id, file_name, content_type, file_size, status, is_sensitive, uploaded_by, document_type) values
    (tests.corp('A1'), 'a1-sensitive.pdf', 'application/pdf', 1000, 'available', true,  tests.u('alice'), 'contract'),
    (tests.corp('A1'), 'a1-open.pdf',      'application/pdf', 1000, 'available', false, tests.u('alice'), 'other'),
    (tests.corp('A2'), 'a2-doc.pdf',       'application/pdf', 1000, 'available', true,  tests.u('alice'), 'other'),
    (tests.corp('B1'), 'b1-doc.pdf',       'application/pdf', 1000, 'available', true,  tests.u('bob'), 'other');
  insert into public.notifications (user_id, workspace_id, corporation_id, kind, title) values
    (tests.u('ivan'), tests.ws('A'), tests.corp('A1'), 'test', 'A1 note for ivan'),
    (tests.u('ivan'), tests.ws('B'), tests.corp('B1'), 'test', 'B1 note for ivan'),
    (tests.u('dave'), tests.ws('A'), tests.corp('A2'), 'test', 'A2 note for dave'),
    (tests.u('dave'), tests.ws('A'), null, 'test', 'workspace note for dave');
  insert into audit.audit_logs (workspace_id, corporation_id, actor_user_id, actor_kind, action, entity_type, entity_id) values
    (tests.ws('A'), tests.corp('A1'), tests.u('alice'), 'user', 'test.a1', 'corporation', 'a1'),
    (tests.ws('A'), tests.corp('A2'), tests.u('alice'), 'user', 'test.a2', 'corporation', 'a2'),
    (tests.ws('A'), null, tests.u('alice'), 'user', 'test.a.workspace', 'invitation', 'x'),
    (tests.ws('B'), tests.corp('B1'), tests.u('bob'), 'user', 'test.b1', 'corporation', 'b1'),
    (null, null, tests.u('alice'), 'user', 'auth.sign_in', 'session', 'alice');
  insert into public.invitations (id, workspace_id, email, role, corporation_scope, token_hash, expires_at, invited_by) values
    (md5('inv:A')::uuid, tests.ws('A'), 'newbie@example.test', 'viewer', 'all', sha256('a'::bytea), now() + interval '3 days', tests.u('alice')),
    (md5('inv:B')::uuid, tests.ws('B'), 'other@example.test', 'viewer', 'all', sha256('b'::bytea), now() + interval '3 days', tests.u('bob'));
end $$;

grant usage on schema tests to anon, authenticated, service_role;
grant execute on all functions in schema tests to anon, authenticated, service_role;

select plan(1);
select ok(tests.u('alice') = tests.u('alice'), 'test helpers installed');
select * from finish();
