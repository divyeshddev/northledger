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


create or replace function tests.zz_set_workspace() returns trigger language plpgsql security definer as $$
begin
  select c.workspace_id into new.workspace_id from public.corporations c where c.id = new.corporation_id;
  return new;
end $$;

-- ── Phase 2b: the worked example workflow, used ONLY by tests ───────────────────────────────────────────────────────
-- Installs a throw-away source table (public.zz_docs, with the Data API guard and the period guard), a number sequence, a
-- registered source type 'zz_doc' with a control-total verifier, and three workflow functions that follow the production
-- pattern (gate, lock source row, number, post_entry, update source). pgTAP files call it inside their (rolled back)
-- transaction; the Node concurrency test installs it for real and calls tests.uninstall_ledger_example() afterwards.
create or replace function tests.install_ledger_example() returns void language plpgsql as $install$
begin
  perform tests.uninstall_ledger_example();
  grant create on schema workflow, ledger to nl_workflow;

  create table public.zz_docs (
    id uuid not null default gen_random_uuid(),
    workspace_id uuid not null,
    corporation_id uuid not null,
    doc_date date,
    amount numeric(19,2) not null default 0,
    status text not null default 'draft' check (status in ('draft', 'posted')),
    number bigint,
    primary key (corporation_id, id),
    foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id)
  );
  create table public.zz_numbers (corporation_id uuid primary key, next_value bigint not null default 1);
  alter table public.zz_docs enable row level security;
  alter table public.zz_numbers enable row level security;
  create policy zz_docs_workflow on public.zz_docs for all to nl_workflow using (true) with check (true);
  create policy zz_numbers_workflow on public.zz_numbers for all to nl_workflow using (true) with check (true);
  create policy zz_docs_member on public.zz_docs for all to authenticated
    using (corporation_id = any (((select private.corporations_with('invoice.write')))::uuid[]))
    with check (corporation_id = any (((select private.corporations_with('invoice.write')))::uuid[]));
  grant select, insert, update on public.zz_docs to authenticated;
  grant select, insert, update, delete on public.zz_docs to nl_workflow;
  grant select, insert, update on public.zz_numbers to nl_workflow;
  create trigger zz_docs_ws before insert on public.zz_docs for each row execute function tests.zz_set_workspace();
  create trigger zz_docs_guard before insert or update on public.zz_docs
    for each row execute function private.guard_financial_transition('number');
  create trigger zz_docs_period_guard before insert or update on public.zz_docs
    for each row execute function private.guard_period_locked('doc_date', 'doc_date', 'amount');
  create trigger zz_docs_period_guard_delete before delete on public.zz_docs
    for each row execute function private.guard_period_locked('doc_date', 'doc_date', 'amount');

  execute $q$
    create function ledger.zz_verify_doc(p_corporation uuid, p_source_id uuid, p_event text, p_entry_date date, p_kind text, p_lines jsonb)
    returns void language plpgsql set search_path = '' as $b$
    declare v_doc public.zz_docs;
    begin
      select * into v_doc from public.zz_docs d where d.corporation_id = p_corporation and d.id = p_source_id;
      if not found then raise exception 'source document not found in this corporation' using errcode = '22023'; end if;
      if p_event = 'issue' then
        if p_entry_date is distinct from v_doc.doc_date then
          raise exception 'entry date must equal the document date' using errcode = '22023';
        end if;
        if (select sum(x.debit) from pg_catalog.jsonb_to_recordset(p_lines) as x (debit numeric)) <> v_doc.amount then
          raise exception 'control total: debits must equal the document amount' using errcode = 'NL013';
        end if;
      end if;
    end $b$ $q$;
  insert into ledger.posting_sources (source_type, description, verifier, allowed_kinds, may_post_restricted)
    values ('zz_doc', 'test-only source', 'ledger.zz_verify_doc(uuid,uuid,text,date,text,jsonb)'::regprocedure,
            array['standard', 'reversal'], true);

  execute $q$
    create function workflow.zz_post_doc(p_actor_user_id uuid, p_corporation_id uuid, p_doc_id uuid) returns uuid
    language plpgsql security definer set search_path = '' as $b$
    declare v_ws uuid; v_doc public.zz_docs; v_number bigint; v_entry uuid;
    begin
      select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'invoice.write') g;
      select * into v_doc from public.zz_docs d where d.corporation_id = p_corporation_id and d.id = p_doc_id for update;
      if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
      if v_doc.status = 'draft' then
        insert into public.zz_numbers as n (corporation_id, next_value) values (p_corporation_id, 2)
          on conflict (corporation_id) do update set next_value = n.next_value + 1 returning n.next_value - 1 into v_number;
      end if;
      v_entry := ledger.post_entry(p_corporation_id, v_doc.doc_date, 'standard', 'zz_doc', p_doc_id, 'issue',
        p_corporation_id::text || ':zz_doc:' || p_doc_id::text || ':issue',
        pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object('system_key', 'ar', 'debit', v_doc.amount),
          pg_catalog.jsonb_build_object('system_key', 'revenue_services', 'credit', v_doc.amount)));
      if v_doc.status = 'draft' then
        update public.zz_docs set status = 'posted', number = v_number where corporation_id = p_corporation_id and id = p_doc_id;
      end if;
      return v_entry;
    end $b$ $q$;
  execute $q$
    create function workflow.zz_void_doc(p_actor_user_id uuid, p_corporation_id uuid, p_doc_id uuid, p_date date) returns uuid
    language plpgsql security definer set search_path = '' as $b$
    declare v_target uuid; v_lines jsonb;
    begin
      perform 1 from private.workflow_gate(p_actor_user_id, p_corporation_id, 'invoice.void');
      select e.id into v_target from ledger.journal_entries e where e.corporation_id = p_corporation_id
        and e.source_type = 'zz_doc' and e.source_id = p_doc_id and e.source_event = 'issue';
      v_lines := ledger.reversal_lines(p_corporation_id, v_target);
      return ledger.post_entry(p_corporation_id, p_date, 'reversal', 'zz_doc', p_doc_id, 'void',
        p_corporation_id::text || ':zz_doc:' || p_doc_id::text || ':void', v_lines, null, null, null, v_target);
    end $b$ $q$;
  execute $q$
    create function workflow.zz_post_manual(p_actor_user_id uuid, p_corporation_id uuid, p_request_id uuid, p_date date, p_lines jsonb)
    returns uuid language plpgsql security definer set search_path = '' as $b$
    begin
      perform 1 from private.workflow_gate(p_actor_user_id, p_corporation_id, 'journal.adjust');
      return ledger.post_entry(p_corporation_id, p_date, 'adjustment', 'manual', p_request_id, 'post',
        p_corporation_id::text || ':manual:' || p_request_id::text || ':post', p_lines, 'test adjustment');
    end $b$ $q$;

  -- a second registered source with no control total, allowed on restricted accounts: dividends, loans, closing-like entries
  execute $q$
    create function ledger.zz_verify_free(p_corporation uuid, p_source_id uuid, p_event text, p_entry_date date, p_kind text, p_lines jsonb)
    returns void language plpgsql set search_path = '' as $b$ begin null; end $b$ $q$;
  insert into ledger.posting_sources (source_type, description, verifier, allowed_kinds, may_post_restricted)
    values ('zz_free', 'test-only free source', 'ledger.zz_verify_free(uuid,uuid,text,date,text,jsonb)'::regprocedure,
            array['standard', 'adjustment', 'opening', 'reversal'], true);
  insert into ledger.posting_sources (source_type, description, verifier, allowed_kinds, may_post_restricted)
    values ('zz_plain', 'test-only source that may not post to restricted accounts',
            'ledger.zz_verify_free(uuid,uuid,text,date,text,jsonb)'::regprocedure, array['standard'], false);
  execute $q$
    create function workflow.zz_post_free(p_actor_user_id uuid, p_corporation_id uuid, p_source_type text, p_request_id uuid,
                                          p_date date, p_lines jsonb) returns uuid
    language plpgsql security definer set search_path = '' as $b$
    begin
      perform 1 from private.workflow_gate(p_actor_user_id, p_corporation_id, 'journal.adjust');
      return ledger.post_entry(p_corporation_id, p_date, 'standard', p_source_type, p_request_id, 'post',
        p_corporation_id::text || ':' || p_source_type || ':' || p_request_id::text || ':post', p_lines);
    end $b$ $q$;

  grant execute on function workflow.zz_post_free(uuid, uuid, text, uuid, date, jsonb) to service_role;
  grant execute on function workflow.zz_post_doc(uuid, uuid, uuid), workflow.zz_void_doc(uuid, uuid, uuid, date),
    workflow.zz_post_manual(uuid, uuid, uuid, date, jsonb) to service_role;
  alter function ledger.zz_verify_doc(uuid, uuid, text, date, text, jsonb) owner to nl_workflow;
  alter function ledger.zz_verify_free(uuid, uuid, text, date, text, jsonb) owner to nl_workflow;
  alter function workflow.zz_post_free(uuid, uuid, text, uuid, date, jsonb) owner to nl_workflow;
  alter function workflow.zz_post_doc(uuid, uuid, uuid) owner to nl_workflow;
  alter function workflow.zz_void_doc(uuid, uuid, uuid, date) owner to nl_workflow;
  alter function workflow.zz_post_manual(uuid, uuid, uuid, date, jsonb) owner to nl_workflow;
  revoke create on schema workflow, ledger from nl_workflow;
end $install$;

create or replace function tests.uninstall_ledger_example() returns void language plpgsql as $uninstall$
begin
  delete from ledger.posting_sources where source_type in ('zz_doc', 'zz_free', 'zz_plain');
  drop function if exists workflow.zz_post_free(uuid, uuid, text, uuid, date, jsonb);
  drop function if exists ledger.zz_verify_free(uuid, uuid, text, date, text, jsonb);
  drop function if exists workflow.zz_post_doc(uuid, uuid, uuid);
  drop function if exists workflow.zz_void_doc(uuid, uuid, uuid, date);
  drop function if exists workflow.zz_post_manual(uuid, uuid, uuid, date, jsonb);
  drop function if exists ledger.zz_verify_doc(uuid, uuid, text, date, text, jsonb);
  drop table if exists public.zz_docs cascade;
  drop table if exists public.zz_numbers cascade;
end $uninstall$;

grant usage on schema tests to anon, authenticated, service_role;
grant execute on all functions in schema tests to anon, authenticated, service_role;

select plan(1);
select ok(tests.u('alice') = tests.u('alice'), 'test helpers installed');
select * from finish();
