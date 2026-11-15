-- Catalog tests: the shape of the database, not its data. These fail the build when a new table, function,
-- view or default privilege weakens the security model (docs/security/RLS-POLICIES.md §6, TENANT-ISOLATION §4).
begin;
select plan(36);

-- Schemas that hold our objects. (auth, storage, extensions, realtime, graphql, vault belong to Supabase.)
create temp table our_schemas(s text) on commit drop;
insert into our_schemas values ('public'), ('private'), ('ref'), ('audit'), ('platform'), ('ops'), ('workflow'), ('ledger');

-- 1. RLS enabled and forced on every table (partitions of the audit log included) ---------------------------
select is_empty($$
  select c.oid::regclass::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'p') and n.nspname in (select s from our_schemas)
    and not (c.relrowsecurity and c.relforcerowsecurity)
$$, 'RLS is enabled and forced on every table in our schemas');

-- 2. every table is tagged (partitions inherit their parent's tag) ----------------------------------------------
select is_empty($$
  select c.oid::regclass::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'p') and not c.relispartition and n.nspname in (select s from our_schemas)
    and not exists (select 1 from ref.table_classes t where t.table_name = n.nspname || '.' || c.relname)
$$, 'every table has a ref.table_classes tag');
select is_empty($$
  select t.table_name from ref.table_classes t where to_regclass(t.table_name) is null
$$, 'every ref.table_classes row names a real table');

-- 3. anon holds no privilege on any of our tables, sequences or schemas' contents ------------------------------
select is_empty($$
  select c.oid::regclass::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'p', 'v', 'S') and n.nspname in (select s from our_schemas)
    and (has_table_privilege('anon', c.oid, 'select, insert, update, delete, truncate, references, trigger')
         or has_any_column_privilege('anon', c.oid, 'select, insert, update, references'))
$$, 'anon has no privilege on any table, view or column');

-- 4. service_role holds no table privilege either (the server reaches data only through workflow.* functions)
select is_empty($$
  select c.oid::regclass::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'p', 'v') and n.nspname in (select s from our_schemas)
    and (has_table_privilege('service_role', c.oid, 'select, insert, update, delete, truncate, references, trigger')
         or has_any_column_privilege('service_role', c.oid, 'select, insert, update, references'))
$$, 'service_role has no privilege on any table or view in our schemas');

-- 5. authenticated: SELECT only (plus two own-row column updates); nothing else, ever -------------------------
select is_empty($$
  select c.oid::regclass::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'p', 'v') and n.nspname in (select s from our_schemas)
    and has_table_privilege('authenticated', c.oid, 'insert, update, delete, truncate, references, trigger')
$$, 'authenticated has no table-level INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER anywhere');
select results_eq($$
  select (c.relname::text || '.' || a.attname::text) collate "default"
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
  where n.nspname in (select s from our_schemas) and c.relkind in ('r', 'p')
    and (has_column_privilege('authenticated', c.oid, a.attnum, 'update')
         or has_column_privilege('authenticated', c.oid, a.attnum, 'insert'))
  order by 1
$$, array['notifications.read_at', 'profiles.full_name', 'profiles.locale', 'profiles.timezone'],
  'the only writable columns for authenticated are the user''s own profile fields and notification read_at');
select is_empty($$
  select 'invitations.token_hash' where has_column_privilege('authenticated', 'public.invitations', 'token_hash', 'select')
$$, 'invitations.token_hash is not readable by authenticated');
select is_empty($$
  select p.relname::text from pg_class p join pg_namespace n on n.oid = p.relnamespace
  where p.relispartition and n.nspname = 'audit'
    and has_table_privilege('authenticated', p.oid, 'select')
$$, 'audit partitions are not directly readable by authenticated (parent only)');

-- 6. functions callable by anon / authenticated / service_role are exactly the allowlist ------------------------
create temp table callable as
  select p.oid, n.nspname || '.' || p.proname as fn,
         has_function_privilege('anon', p.oid, 'execute') as anon,
         has_function_privilege('authenticated', p.oid, 'execute') as auth,
         has_function_privilege('service_role', p.oid, 'execute') as svc
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in (select s from our_schemas) and p.prokind = 'f';
select is_empty($$select fn from callable where anon$$, 'no function in our schemas is callable by anon');
select results_eq($$select fn collate "default" from callable where auth order by 1$$, array[
  'private.corporations_with', 'private.current_user_id', 'private.is_valid_timezone', 'private.my_workspaces',
  'private.visible_user_ids', 'private.workspaces_with',
  'public.accept_invitation', 'public.approve_support_access', 'public.change_member_role', 'public.close_workspace',
  'public.create_corporation', 'public.create_document', 'public.create_workspace', 'public.invite_member',
  'public.leave_workspace', 'public.remove_member', 'public.revoke_invitation', 'public.revoke_support_access',
  'public.set_member_scope', 'public.transfer_ownership', 'public.update_corporation_settings', 'public.update_workspace'
], 'the functions callable by authenticated are exactly the allowlist (policy helpers + user RPCs)');
select results_eq($$select fn collate "default" from callable where svc order by 1$$, array[
  'workflow.close_fiscal_year', 'workflow.finalize_document', 'workflow.generate_fiscal_year', 'workflow.lock_period',
  'workflow.log_auth_event', 'workflow.rate_limit_hit', 'workflow.relock_period', 'workflow.reopen_fiscal_year',
  'workflow.unlock_period'
], 'the functions callable by service_role are exactly the allowlisted workflow functions (2a: 3, 2b: 6)');
select is_empty($$
  select c.fn from callable c join pg_proc p on p.oid = c.oid
  where c.auth and exists (select 1 from unnest(p.proargnames) a where a ilike '%actor%')
$$, 'no function with an actor parameter is executable by authenticated');

-- 7. every definer function: search_path pinned, owned by the least-privilege role -----------------------------
select is_empty($$
  select n.nspname || '.' || p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in (select s from our_schemas) and p.prosecdef
    and not coalesce('search_path=""' = any (p.proconfig), false)
$$, 'every SECURITY DEFINER function pins search_path to the empty string');
select results_eq($$
  select (n.nspname || '.' || p.proname) collate "default" from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in (select s from our_schemas) and p.prosecdef
    and pg_get_userbyid(p.proowner) not in ('nl_definer', 'nl_workflow') order by 1
$$, array['private.mfa_factor_state', 'private.verified_email_of'],
  'the only definer functions owned by postgres are the two single-purpose readers of auth.* (verified email, MFA factor age)');
select is_empty($$
  select r.rolname::text from pg_roles r where r.rolname in ('nl_definer', 'nl_workflow') and (r.rolbypassrls or r.rolsuper or r.rolcanlogin)
$$, 'nl_definer and nl_workflow are NOLOGIN, non-superuser and do not bypass RLS');
select is_empty($$
  select n.nspname from pg_namespace n where n.nspname in (select s from our_schemas)
    and (has_schema_privilege('nl_definer', n.oid, 'create') or has_schema_privilege('nl_workflow', n.oid, 'create'))
$$, 'the function-owner roles do not keep CREATE on any schema');

-- 8. default privileges: a new object in each of our schemas starts with NO execute for any API role ----------
create function pg_temp.default_privilege_probe() returns setof text language plpgsql as $$
declare s text;
begin
  for s in select * from our_schemas loop
    execute format('create function %I.zz_probe() returns int language sql as ''select 1''', s);
    if has_function_privilege('anon', format('%I.zz_probe()', s), 'execute')
       or has_function_privilege('authenticated', format('%I.zz_probe()', s), 'execute')
       or has_function_privilege('service_role', format('%I.zz_probe()', s), 'execute')
       or has_function_privilege('public', format('%I.zz_probe()', s), 'execute') then
      return next s;
    end if;
    execute format('drop function %I.zz_probe()', s);
  end loop;
end $$;
select is_empty($$select * from pg_temp.default_privilege_probe()$$,
  'a new function in any of our schemas is executable by no API role and not by PUBLIC (default EXECUTE revoked)');
create table public.zz_probe_table (id int);
select is_empty($$
  select 1 where has_table_privilege('anon', 'public.zz_probe_table', 'select, insert, update, delete, truncate')
              or has_table_privilege('authenticated', 'public.zz_probe_table', 'select, insert, update, delete, truncate')
              or has_table_privilege('service_role', 'public.zz_probe_table', 'select, insert, update, delete, truncate')
$$, 'a new table in public starts with no privilege for any API role');

-- 9. views are security_invoker ---------------------------------------------------------------------------------
select is_empty($$
  select c.oid::regclass::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('v', 'm') and n.nspname in (select s from our_schemas)
    and not coalesce('security_invoker=true' = any (c.reloptions), false)
$$, 'every view in our schemas is security_invoker');

-- 10. workflow-only tables carry no write grant; draftable tables carry the guard trigger ----------------------
select is_empty($$
  select t.table_name from ref.table_classes t
  where t.class = 'workflow_only' and has_any_column_privilege('authenticated', t.table_name::regclass, 'insert, update')
$$, 'workflow_only tables have no INSERT/UPDATE grant for authenticated');
select is_empty($$
  select t.table_name from ref.table_classes t
  where t.class = 'draftable' and not exists (
    select 1 from pg_trigger g where g.tgrelid = t.table_name::regclass and not g.tgisinternal
      and g.tgfoid = 'private.guard_financial_transition'::regproc)
$$, 'draftable tables carry private.guard_financial_transition');

-- 11. policy columns have a leading index ----------------------------------------------------------------------
select is_empty($$
  with needs(tbl, col) as (values
    ('public.corporation_members', 'user_id'), ('public.corporation_members', 'workspace_id'),
    ('public.workspace_members', 'user_id'), ('public.workspace_members', 'workspace_id'),
    ('public.invitations', 'workspace_id'), ('public.invitation_corporations', 'workspace_id'),
    ('public.notifications', 'user_id'), ('public.documents', 'corporation_id'),
    ('audit.audit_logs', 'workspace_id'), ('audit.audit_logs', 'corporation_id'), ('audit.audit_logs', 'actor_user_id'),
    ('ledger.accounts', 'corporation_id'), ('ledger.fiscal_years', 'corporation_id'), ('ledger.fiscal_periods', 'corporation_id'),
    ('ledger.period_lock_events', 'corporation_id'), ('ledger.fiscal_year_closings', 'corporation_id'),
    ('ledger.journal_entries', 'corporation_id'), ('ledger.journal_lines', 'corporation_id'))
  select tbl || '.' || col from needs n where not exists (
    select 1 from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
    where i.indrelid = n.tbl::regclass and a.attname = n.col)
$$, 'every column used by a policy is the leading column of an index');

-- 12. Realtime publishes none of our tables (spike 6; revisit table by table if Realtime is ever used) --------
select is_empty($$
  select schemaname || '.' || tablename from pg_publication_tables
  where pubname = 'supabase_realtime' and schemaname in (select s from our_schemas)
$$, 'no table in our schemas is in the supabase_realtime publication');

-- 13. storage: the documents bucket is private and only SELECT is granted to authenticated -----------------------
select results_eq($$
  select (polname::text || ':' || polcmd::text) collate "default" from pg_policy where polrelid = 'storage.objects'::regclass order by 1
$$, array['documents_bucket_read:r'], 'storage.objects has exactly one policy: SELECT for the documents bucket');
select results_eq($$
  select (public::text || ':' || file_size_limit::text || ':' || array_to_string(allowed_mime_types, ',')) collate "default"
  from storage.buckets where id = 'documents'
$$, array['false:10485760:application/pdf,image/jpeg,image/png'], 'the documents bucket is private with a size and MIME allowlist');

-- 14. ledger (Phase 2b): the single write path, immutability and the registry ---------------------------------------
-- every function in schema ledger, and every workflow function added in 2b, is owned by nl_workflow (the guard identity)
select is_empty($$
  select n.nspname || '.' || p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where (n.nspname = 'ledger' or p.proname in ('lock_period', 'unlock_period', 'relock_period', 'close_fiscal_year',
         'reopen_fiscal_year', 'generate_fiscal_year', 'guard_period_locked', 'current_actor'))
    and n.nspname in ('ledger', 'workflow', 'private') and pg_get_userbyid(p.proowner) <> 'nl_workflow'
$$, 'every ledger function and 2b workflow function is owned by nl_workflow');
-- nobody but the owner can execute anything in schema ledger
select is_empty($$
  select c.fn from callable c where c.fn like 'ledger.%' and (c.anon or c.auth or c.svc)
$$, 'no function in schema ledger is executable by an API role');
-- append-only tables: row triggers for update/delete AND a truncate trigger; nl_workflow holds no UPDATE/DELETE/TRUNCATE
select is_empty($$
  with t(tbl) as (values ('ledger.journal_entries'), ('ledger.journal_lines'), ('ledger.period_lock_events'), ('ledger.fiscal_year_closings'))
  select tbl from t where
    not exists (select 1 from pg_trigger g where g.tgrelid = tbl::regclass and not g.tgisinternal
                and g.tgfoid = 'ledger.block_mutation'::regproc and (g.tgtype & 16) = 16 and (g.tgtype & 8) = 8 and (g.tgtype & 1) = 1)
    or not exists (select 1 from pg_trigger g where g.tgrelid = tbl::regclass and not g.tgisinternal
                and g.tgfoid = 'ledger.block_mutation'::regproc and (g.tgtype & 32) = 32)
$$, 'journal entries, lines, lock events and closings have update/delete row triggers and a truncate trigger');
select is_empty($$
  with t(tbl) as (values ('ledger.journal_entries'), ('ledger.journal_lines'), ('ledger.period_lock_events'), ('ledger.fiscal_year_closings'))
  select tbl from t where has_table_privilege('nl_workflow', tbl, 'update, delete, truncate')
$$, 'nl_workflow cannot update, delete or truncate any append-only ledger table');
select is_empty($$
  select c.relname::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'ledger' and c.relkind = 'r'
    and has_table_privilege('nl_definer', c.oid, 'select, insert, update, delete, truncate')
$$, 'nl_definer (the membership functions) holds no privilege on any ledger table');
-- every workflow_only ledger table carries a write-identity guard
select is_empty($$
  select t.table_name from ref.table_classes t
  where t.table_name like 'ledger.%' and t.class = 'workflow_only' and not exists (
    select 1 from pg_trigger g where g.tgrelid = t.table_name::regclass and not g.tgisinternal
      and g.tgfoid = 'private.guard_workflow_only'::regproc)
$$, 'every workflow_only ledger table carries private.guard_workflow_only');
-- the registry: every source type has a verifier that exists, has the agreed signature, and is not callable by API roles
select is_empty($$
  select s.source_type from ledger.posting_sources s
  where s.verifier::oid is null
     or (select pg_get_function_identity_arguments(s.verifier::oid::regproc)) is distinct from
        'p_corporation uuid, p_source_id uuid, p_event text, p_entry_date date, p_kind text, p_lines jsonb'
     or (select p.prorettype from pg_proc p where p.oid = s.verifier::oid) <> 'void'::regtype
     or has_function_privilege('anon', s.verifier::oid, 'execute') or has_function_privilege('authenticated', s.verifier::oid, 'execute')
     or has_function_privilege('service_role', s.verifier::oid, 'execute')
$$, 'every registered source_type has a verifier with the agreed signature that no API role can execute');
select results_eq($$select source_type::text collate "default" from ledger.posting_sources order by 1$$,
  array['fiscal_year_closing'], 'the registry holds exactly the sources registered by migrations (2b: the year-end close)');
-- the only columns nl_workflow may update on the structural ledger tables (status moves; never dates or identity)
select results_eq($$
  select (c.relname::text || '.' || a.attname::text) collate "default"
  from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
  where c.relnamespace = 'ledger'::regnamespace and c.relkind = 'r' and has_column_privilege('nl_workflow', c.oid, a.attnum, 'update')
  order by 1
$$, array['fiscal_periods.lock_reason', 'fiscal_periods.lock_source', 'fiscal_periods.locked_at', 'fiscal_periods.locked_by',
          'fiscal_periods.status', 'fiscal_years.closed_at', 'fiscal_years.closed_by', 'fiscal_years.closing_entry_id', 'fiscal_years.status'],
  'nl_workflow can update only the lock and close columns of fiscal periods and years');

-- detective control for the one bypass that exists outside the model: the maintenance role can disable triggers (LEDGER-LIMITATIONS)
select is_empty($$
  select g.tgrelid::regclass::text || '.' || g.tgname from pg_trigger g join pg_class c on c.oid = g.tgrelid
  where c.relnamespace = 'ledger'::regnamespace and not g.tgisinternal and g.tgenabled <> 'O'
$$, 'every trigger on every ledger table is enabled (a disabled immutability or balance trigger fails the build)');

select * from finish();
rollback;
