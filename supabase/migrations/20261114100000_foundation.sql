-- Phase 2a / 1 of 8: schemas, dedicated function-owner roles, default privileges.
-- See docs/database/SCHEMA.md §1.1 and docs/security/RLS-POLICIES.md §1.7, §2.
--
-- Verified against Supabase local (PostgreSQL 17.11) in the Phase 2a spikes (DECISIONS D-50 to D-57):
--  * `postgres` (the role that runs migrations and owns objects) has BYPASSRLS and is not a superuser,
--    so a SECURITY DEFINER function it owns reads every row regardless of RLS.
--  * Therefore every definer function in this project is owned by `nl_definer`, a NOLOGIN role
--    WITHOUT BYPASSRLS, and each table it touches carries explicit least-privilege grants and an
--    explicit policy for it. A bug in a definer function can reach only what is granted to that role.
--  * `nl_workflow` is reserved for the posting / workflow functions (Phase 2b onward). Guard triggers
--    test `current_user = 'nl_workflow'`, so membership code can never satisfy a workflow guard.

create extension if not exists pgcrypto with schema extensions;
create extension if not exists citext with schema extensions;

create schema if not exists private;   -- RLS helpers, guard and sync trigger functions. Not exposed.
create schema if not exists ref;       -- global reference data (role capabilities, table classes). Not exposed.
create schema if not exists audit;     -- append-only audit log. Not exposed.
create schema if not exists platform;  -- platform staff and support grants. Not exposed.
create schema if not exists ops;       -- rate limits, jobs. Not exposed.
create schema if not exists workflow;  -- server-called RPCs (service_role only, actor as parameter). Exposed.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'nl_definer') then
    create role nl_definer nologin nobypassrls;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'nl_workflow') then
    create role nl_workflow nologin nobypassrls;
  end if;
end $$;

-- postgres must be able to SET ROLE to them in order to hand over function ownership.
grant nl_definer to postgres with set true, inherit false;
grant nl_workflow to postgres with set true, inherit false;

-- ── Default privileges ───────────────────────────────────────────────────────────────────
-- Supabase gives anon / authenticated / service_role ALL on every new public table and EXECUTE on every
-- new function (and PUBLIC may execute any new function). That is unacceptable here, so every new
-- object starts with nothing and each grant is written out in the migration that creates the object.
-- Only the global form of REVOKE ... FROM PUBLIC removes PUBLIC's EXECUTE (spike 8).
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated, service_role;
alter default privileges for role postgres in schema storage revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema storage revoke all on functions from anon, authenticated, service_role;

-- Schema usage. `private` must be usable by authenticated because RLS policies call its helpers.
revoke all on schema private, ref, audit, platform, ops, workflow from public, anon, authenticated, service_role;
grant usage on schema private to authenticated, nl_definer, nl_workflow;
grant usage on schema ref to nl_definer, nl_workflow;
grant usage on schema audit to authenticated, nl_definer;
grant usage on schema platform to nl_definer;
grant usage on schema ops to nl_definer;
grant usage on schema workflow to service_role;
grant usage on schema public to nl_definer, nl_workflow;
grant usage on schema extensions to nl_definer;

-- Handing a function to nl_definer needs CREATE on its schema. Each migration grants it at the top and
-- revokes it at the end (see `private.assign_function_owner` pattern in later migrations); nl_definer
-- never keeps CREATE, so it cannot create new objects at run time.
