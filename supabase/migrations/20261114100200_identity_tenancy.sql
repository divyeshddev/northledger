-- Phase 2a / 3 of 8: identity, workspaces, membership, corporations, invitations, entitlements,
-- notifications, documents, the RLS helpers and every policy on them.
-- Design: docs/database/SCHEMA.md §3, docs/security/RLS-POLICIES.md §1, §2, §5.
--
-- Rules applied to every table in this file:
--  * RLS is enabled (and forced, as hygiene: postgres owns the tables and has BYPASSRLS, so FORCE gives
--    no protection against postgres; nothing in the application runs as postgres).
--  * `authenticated` gets SELECT only (plus two own-row column updates). The access tables have no DML
--    grant for any API role: rows change only inside the SECURITY DEFINER functions of the next migration.
--  * `anon` has no grant on anything here.
--  * `nl_definer` (owner of every definer function) has least-privilege grants and its own policy.

grant create on schema private to nl_definer;

-- ── Small utility functions ──────────────────────────────────────────────────────────────
create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

create function private.is_valid_timezone(tz text) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from pg_catalog.pg_timezone_names where name = tz)
$$;

-- The caller's user id from the verified request claims. One implementation, used everywhere (auth.uid()
-- is a function in the `auth` schema, to which nl_definer has no USAGE). Spike 4 checks that the secret
-- key yields NULL here.
create function private.current_user_id() returns uuid
language sql stable set search_path = '' as $$
  select coalesce(
    nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), ''),
    nullif(pg_catalog.current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
  )::uuid
$$;

create function private.jwt_claim(p_name text) returns text
language sql stable set search_path = '' as $$
  select nullif(pg_catalog.current_setting('request.jwt.claims', true), '')::jsonb ->> p_name
$$;

-- ── profiles ─────────────────────────────────────────────────────────────────────────────
create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  full_name  text not null default '' check (char_length(full_name) <= 120),
  email      text,  -- display copy kept by trigger; NEVER used for authorization
  timezone   text not null default 'America/Toronto' check (private.is_valid_timezone(timezone)),
  locale     text not null default 'en-CA' check (locale ~ '^[a-z]{2}(-[A-Z]{2})?$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_touch before update on public.profiles
  for each row execute function private.touch_updated_at();

-- ── workspaces ───────────────────────────────────────────────────────────────────────────
create table public.workspaces (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(btrim(name)) between 1 and 100),
  slug       text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{2,62}$'),
  status     text not null default 'active' check (status in ('active', 'suspended', 'closed')),
  settings   jsonb not null default '{}'::jsonb
             check (jsonb_typeof(settings) = 'object' and pg_column_size(settings) < 8192),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger workspaces_touch before update on public.workspaces
  for each row execute function private.touch_updated_at();

-- ── workspace_members ────────────────────────────────────────────────────────────────────
-- No invitation state here. `removed` rows are kept for audit; data access depends on corporation_members.
create table public.workspace_members (
  id                uuid primary key default gen_random_uuid(),
  workspace_id      uuid not null references public.workspaces (id) on delete cascade,
  user_id           uuid not null references auth.users (id) on delete restrict,
  role              public.member_role not null,
  corporation_scope text not null default 'all' check (corporation_scope in ('all', 'selected')),
  status            text not null default 'active' check (status in ('active', 'removed')),
  joined_at         timestamptz not null default now(),
  removed_at        timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (workspace_id, user_id),
  unique (id, workspace_id, user_id, role),            -- target of the composite FK from corporation_members
  check (role <> 'owner' or corporation_scope = 'all'),
  check ((status = 'removed') = (removed_at is not null))
);
create unique index workspace_members_one_active_owner on public.workspace_members (workspace_id)
  where role = 'owner' and status = 'active';
create index workspace_members_user_idx on public.workspace_members (user_id, workspace_id) where status = 'active';
create trigger workspace_members_touch before update on public.workspace_members
  for each row execute function private.touch_updated_at();

-- ── corporations ─────────────────────────────────────────────────────────────────────────
create table public.corporations (
  id                    uuid primary key default gen_random_uuid(),
  workspace_id          uuid not null references public.workspaces (id) on delete restrict,
  legal_name            text not null check (char_length(btrim(legal_name)) between 1 and 200),
  operating_name        text check (operating_name is null or char_length(operating_name) <= 200),
  business_number       text check (business_number is null or business_number ~ '^[0-9]{9}([A-Z]{2}[0-9]{4})?$'),
  province              text not null default 'ON'
                        check (province in ('AB','BC','MB','NB','NL','NS','NT','NU','ON','PE','QC','SK','YT')),
  incorporation_date    date,
  fiscal_year_end_month smallint not null check (fiscal_year_end_month between 1 and 12),
  fiscal_year_end_day   smallint not null check (fiscal_year_end_day between 1 and 31),
  timezone              text not null default 'America/Toronto' check (private.is_valid_timezone(timezone)),
  functional_currency   text not null default 'CAD' check (functional_currency ~ '^[A-Z]{3}$'),
  status                text not null default 'active' check (status in ('active', 'archived')),
  settings              jsonb not null default '{}'::jsonb
                        check (jsonb_typeof(settings) = 'object' and pg_column_size(settings) < 8192),
  created_by            uuid references auth.users (id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (workspace_id, id),                            -- composite-FK target for every tenant table
  check (fiscal_year_end_day <= case fiscal_year_end_month
           when 2 then 29 when 4 then 30 when 6 then 30 when 9 then 30 when 11 then 30 else 31 end)
);
create trigger corporations_touch before update on public.corporations
  for each row execute function private.touch_updated_at();

-- ── corporation_members: the effective-access table (RLS reads only this) ────────────────
create table public.corporation_members (
  id                  uuid primary key default gen_random_uuid(),
  workspace_id        uuid not null,
  corporation_id      uuid not null,
  user_id             uuid not null,
  workspace_member_id uuid not null,
  role                public.member_role not null,
  created_at          timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id) on delete cascade,
  -- ON UPDATE CASCADE: a role change on workspace_members rewrites this row in the same statement.
  foreign key (workspace_member_id, workspace_id, user_id, role)
    references public.workspace_members (id, workspace_id, user_id, role) on update cascade on delete cascade,
  unique (corporation_id, user_id)
);
create index corporation_members_user_idx on public.corporation_members (user_id, corporation_id);
create index corporation_members_member_idx on public.corporation_members (workspace_member_id);
create index corporation_members_workspace_idx on public.corporation_members (workspace_id, user_id);

-- ── invitations ──────────────────────────────────────────────────────────────────────────
create table public.invitations (
  id                uuid primary key default gen_random_uuid(),
  workspace_id      uuid not null references public.workspaces (id) on delete cascade,
  email             extensions.citext not null check (char_length(email::text) between 3 and 254),
  role              public.member_role not null check (role <> 'owner'),
  corporation_scope text not null check (corporation_scope in ('all', 'selected')),
  token_hash        bytea not null unique check (octet_length(token_hash) = 32),  -- SHA-256 of a 256-bit token
  status            text not null default 'pending' check (status in ('pending', 'accepted', 'revoked')),
  expires_at        timestamptz not null,
  invited_by        uuid references auth.users (id) on delete set null,
  accepted_by       uuid references auth.users (id) on delete set null,
  accepted_at       timestamptz,
  revoked_at        timestamptz,
  created_at        timestamptz not null default now(),
  check (expires_at > created_at and expires_at <= created_at + interval '7 days'),
  unique (id, workspace_id)
);
create unique index invitations_one_pending_per_email on public.invitations (workspace_id, email) where status = 'pending';
create index invitations_workspace_idx on public.invitations (workspace_id, created_at desc);

create table public.invitation_corporations (
  invitation_id  uuid not null,
  workspace_id   uuid not null,
  corporation_id uuid not null,
  primary key (invitation_id, corporation_id),
  foreign key (invitation_id, workspace_id) references public.invitations (id, workspace_id) on delete cascade,
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id) on delete cascade
);
create index invitation_corporations_workspace_idx on public.invitation_corporations (workspace_id);

-- ── entitlements (everything is free for now; spec Part 21) ──────────────────────────────
create table public.workspace_entitlements (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  mode         text not null default 'free' check (mode in ('free', 'active', 'lapsed')),
  plan_key     text not null default 'free' check (char_length(plan_key) between 1 and 60),
  entitlements jsonb not null default '{}'::jsonb check (jsonb_typeof(entitlements) = 'object'),
  updated_at   timestamptz not null default now()
);
create trigger workspace_entitlements_touch before update on public.workspace_entitlements
  for each row execute function private.touch_updated_at();

-- ── notifications ────────────────────────────────────────────────────────────────────────
create table public.notifications (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  workspace_id   uuid not null references public.workspaces (id) on delete cascade,
  corporation_id uuid,
  kind           text not null check (char_length(kind) between 1 and 60),
  title          text not null check (char_length(title) between 1 and 200),
  body           text check (body is null or char_length(body) <= 1000),
  read_at        timestamptz,
  created_at     timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id) on delete cascade
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

-- ── documents (metadata; the files live in the private `documents` bucket) ───────────────
create table public.documents (
  id                uuid primary key default gen_random_uuid(),
  workspace_id      uuid not null,
  corporation_id    uuid not null,
  document_type     text not null default 'other'
                    check (document_type in ('receipt', 'contract', 'invoice', 'statement', 'other')),
  file_name         text not null check (char_length(file_name) between 1 and 200 and file_name !~ '[\\/[:cntrl:]]'),
  storage_path      text not null unique,
  content_type      text not null check (content_type in ('application/pdf', 'image/jpeg', 'image/png')),
  file_size         bigint not null check (file_size between 1 and 10485760),
  sha256            text check (sha256 ~ '^[0-9a-f]{64}$'),
  status            text not null default 'pending' check (status in ('pending', 'available', 'rejected', 'archived')),
  is_sensitive      boolean not null default true,
  uploaded_by       uuid references auth.users (id) on delete set null,
  client_request_id uuid,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  unique (corporation_id, id),
  -- the path always starts with this row's own ids (Fable M3); a trigger generates it
  check (starts_with(storage_path, workspace_id::text || '/' || corporation_id::text || '/' || id::text || '/'))
);
create unique index documents_client_request_idx on public.documents (corporation_id, client_request_id)
  where client_request_id is not null;
create index documents_corporation_created_idx on public.documents (corporation_id, created_at desc);

-- ── Tenant guards (generic, reused by every tenant table) ────────────────────────────────
-- workspace_id is never trusted from the client: overwritten from the corporation (Fable, RLS-POLICIES §1.4).
create function private.set_workspace_from_corporation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select c.workspace_id into new.workspace_id from public.corporations c where c.id = new.corporation_id;
  if new.workspace_id is null then
    raise exception 'corporation not found' using errcode = 'P0002';
  end if;
  return new;
end $$;

create function private.reject_tenant_column_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  if to_jsonb(new) ->> 'workspace_id' is distinct from to_jsonb(old) ->> 'workspace_id'
     or to_jsonb(new) ->> 'corporation_id' is distinct from to_jsonb(old) ->> 'corporation_id'
     or to_jsonb(new) ->> 'id' is distinct from to_jsonb(old) ->> 'id' then
    raise exception 'workspace_id, corporation_id and id cannot be changed' using errcode = '42501';
  end if;
  return new;
end $$;

create function private.documents_generate_path() returns trigger
language plpgsql set search_path = '' as $$
declare ext text;
begin
  new.id := coalesce(new.id, gen_random_uuid());
  ext := case new.content_type when 'application/pdf' then 'pdf' when 'image/jpeg' then 'jpg' when 'image/png' then 'png' end;
  new.storage_path := new.workspace_id::text || '/' || new.corporation_id::text || '/' || new.id::text || '/'
                      || encode(extensions.gen_random_bytes(16), 'hex') || '.' || ext;
  return new;
end $$;

create function private.documents_immutable() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.storage_path is distinct from old.storage_path
     or new.content_type is distinct from old.content_type
     or new.uploaded_by is distinct from old.uploaded_by
     or new.created_at is distinct from old.created_at then
    raise exception 'document path, type, uploader and creation time cannot be changed' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger documents_a_set_workspace before insert on public.documents
  for each row execute function private.set_workspace_from_corporation();
create trigger documents_b_generate_path before insert on public.documents
  for each row execute function private.documents_generate_path();
create trigger documents_guard_tenant before update on public.documents
  for each row execute function private.reject_tenant_column_change();
create trigger documents_immutable before update on public.documents
  for each row execute function private.documents_immutable();
create trigger documents_touch before update on public.documents
  for each row execute function private.touch_updated_at();

-- ── Access-table invariants ──────────────────────────────────────────────────────────────
-- A corporation_members row may exist only for an active workspace member (no cached access).
create function private.corporation_members_require_active_member() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.workspace_members wm
                 where wm.id = new.workspace_member_id and wm.status = 'active') then
    raise exception 'corporation access requires an active workspace member' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger corporation_members_active before insert on public.corporation_members
  for each row execute function private.corporation_members_require_active_member();

-- A removed member keeps zero corporation_members rows; every workspace keeps exactly one active owner.
create function private.assert_membership_invariants() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_ws uuid := coalesce(new.workspace_id, old.workspace_id);
begin
  if tg_op <> 'DELETE' and new.status = 'removed'
     and exists (select 1 from public.corporation_members cm where cm.workspace_member_id = new.id) then
    raise exception 'a removed member must have no corporation access' using errcode = '23514';
  end if;
  if exists (select 1 from public.workspaces w where w.id = v_ws)
     and (select count(*) from public.workspace_members wm
          where wm.workspace_id = v_ws and wm.role = 'owner' and wm.status = 'active') <> 1 then
    raise exception 'a workspace must have exactly one active owner' using errcode = '23514';
  end if;
  return null;
end $$;
create constraint trigger workspace_members_invariants after insert or update or delete on public.workspace_members
  deferrable initially deferred for each row execute function private.assert_membership_invariants();

-- New corporation: every active all-scope member gets access (the only automatic grant).
create function private.grant_all_scope_members_on_corporation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.corporation_members (workspace_id, corporation_id, user_id, workspace_member_id, role)
  select wm.workspace_id, new.id, wm.user_id, wm.id, wm.role
  from public.workspace_members wm
  where wm.workspace_id = new.workspace_id and wm.status = 'active' and wm.corporation_scope = 'all'
  on conflict (corporation_id, user_id) do nothing;
  return new;
end $$;
create trigger corporations_grant_all_scope after insert on public.corporations
  for each row execute function private.grant_all_scope_members_on_corporation();

-- Profile row for every new auth user; email copy follows changes. Display data only.
create function private.handle_auth_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.profiles (id, email, full_name)
    values (new.id, new.email, left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 120))
    on conflict (id) do nothing;
  elsif new.email is distinct from old.email then
    update public.profiles set email = new.email where id = new.id;
  end if;
  return new;
end $$;
create trigger on_auth_user_change after insert or update of email on auth.users
  for each row execute function private.handle_auth_user();

-- ── Policy helpers (read-only, stable, definer, search_path = '') ────────────────────────
create function private.workspace_entitled(p_workspace uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select we.mode in ('free', 'active')
                   from public.workspace_entitlements we where we.workspace_id = p_workspace), false)
$$;

-- Corporations in which `p_user` holds a corporation-level capability. Write capabilities are empty for
-- suspended or closed workspaces and for lapsed subscriptions: the database itself is read-only for them.
create function private.user_corporations_with(p_user uuid, p_capability text) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(cm.corporation_id), '{}'::uuid[])
  from public.corporation_members cm
  join public.workspace_members wm on wm.id = cm.workspace_member_id and wm.status = 'active'
  join ref.role_capabilities rc on rc.role = cm.role and rc.capability = p_capability and not rc.workspace_level
  join public.workspaces w on w.id = cm.workspace_id
  where cm.user_id = p_user
    and (not rc.is_write or (w.status = 'active' and private.workspace_entitled(w.id)))
$$;

-- Workspaces in which `p_user` holds a workspace-level capability. Only all-scope members hold these
-- (a corporation-scoped Admin cannot manage the team or see workspace-level rows; Fable H5).
create function private.user_workspaces_with(p_user uuid, p_capability text) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(wm.workspace_id), '{}'::uuid[])
  from public.workspace_members wm
  join ref.role_capabilities rc on rc.role = wm.role and rc.capability = p_capability and rc.workspace_level
  join public.workspaces w on w.id = wm.workspace_id
  where wm.user_id = p_user and wm.status = 'active' and wm.corporation_scope = 'all'
    and (not rc.is_write or (w.status = 'active' and private.workspace_entitled(w.id)))
$$;

create function private.corporations_with(p_capability text) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select private.user_corporations_with(private.current_user_id(), p_capability)
$$;

create function private.workspaces_with(p_capability text) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select private.user_workspaces_with(private.current_user_id(), p_capability)
$$;

-- Every workspace the caller actively belongs to (any role, any scope).
create function private.my_workspaces() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(wm.workspace_id), '{}'::uuid[])
  from public.workspace_members wm where wm.user_id = private.current_user_id() and wm.status = 'active'
$$;

-- People whose profile the caller may see: themselves and, for members managers, their workspace members.
create function private.visible_user_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct x.user_id), '{}'::uuid[]) from (
    select private.current_user_id() as user_id
    union
    select wm.user_id from public.workspace_members wm
    where wm.workspace_id = any (private.workspaces_with('member.read')) and wm.status = 'active'
  ) x
$$;

-- ── Privileges ───────────────────────────────────────────────────────────────────────────
grant select on public.profiles, public.workspaces, public.workspace_members, public.corporations,
  public.corporation_members, public.invitation_corporations, public.workspace_entitlements,
  public.notifications, public.documents to authenticated;
-- token_hash is never readable through the Data API.
grant select (id, workspace_id, email, role, corporation_scope, status, expires_at, invited_by,
              accepted_by, accepted_at, revoked_at, created_at) on public.invitations to authenticated;
grant update (full_name, timezone, locale) on public.profiles to authenticated;
grant update (read_at) on public.notifications to authenticated;

grant execute on function private.corporations_with(text), private.workspaces_with(text),
  private.my_workspaces(), private.visible_user_ids(), private.current_user_id(),
  private.is_valid_timezone(text) to authenticated;
grant execute on function private.user_corporations_with(uuid, text), private.user_workspaces_with(uuid, text),
  private.workspace_entitled(uuid) to nl_workflow;
grant execute on function private.current_user_id(), private.jwt_claim(text), private.is_valid_timezone(text),
  private.workspace_entitled(uuid), private.user_corporations_with(uuid, text),
  private.user_workspaces_with(uuid, text), private.corporations_with(text), private.workspaces_with(text)
  to nl_definer;

grant select, insert, update on public.profiles, public.workspaces, public.corporations,
  public.workspace_entitlements, public.invitations, public.documents to nl_definer;
grant select, insert, update on public.workspace_members to nl_definer;
grant select, insert, update, delete on public.corporation_members to nl_definer;
grant select, insert on public.invitation_corporations, public.notifications to nl_definer;

-- ── Row level security ───────────────────────────────────────────────────────────────────
alter table public.profiles                 enable row level security;
alter table public.workspaces               enable row level security;
alter table public.workspace_members        enable row level security;
alter table public.corporations             enable row level security;
alter table public.corporation_members      enable row level security;
alter table public.invitations              enable row level security;
alter table public.invitation_corporations  enable row level security;
alter table public.workspace_entitlements   enable row level security;
alter table public.notifications            enable row level security;
alter table public.documents                enable row level security;
alter table public.profiles                 force row level security;
alter table public.workspaces               force row level security;
alter table public.workspace_members        force row level security;
alter table public.corporations             force row level security;
alter table public.corporation_members      force row level security;
alter table public.invitations              force row level security;
alter table public.invitation_corporations  force row level security;
alter table public.workspace_entitlements   force row level security;
alter table public.notifications            force row level security;
alter table public.documents                force row level security;

-- The definer role gets one explicit policy per table it may touch (least privilege comes from the grants above).
create policy profiles_definer on public.profiles for all to nl_definer using (true) with check (true);
create policy workspaces_definer on public.workspaces for all to nl_definer using (true) with check (true);
create policy workspace_members_definer on public.workspace_members for all to nl_definer using (true) with check (true);
create policy corporations_definer on public.corporations for all to nl_definer using (true) with check (true);
create policy corporation_members_definer on public.corporation_members for all to nl_definer using (true) with check (true);
create policy invitations_definer on public.invitations for all to nl_definer using (true) with check (true);
create policy invitation_corporations_definer on public.invitation_corporations for all to nl_definer using (true) with check (true);
create policy workspace_entitlements_definer on public.workspace_entitlements for all to nl_definer using (true) with check (true);
create policy notifications_definer on public.notifications for all to nl_definer using (true) with check (true);
create policy documents_definer on public.documents for all to nl_definer using (true) with check (true);

-- Authenticated users.
create policy profiles_select on public.profiles for select to authenticated
  using (id = any (((select private.visible_user_ids()))::uuid[]));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select private.current_user_id())) with check (id = (select private.current_user_id()));

create policy workspaces_select on public.workspaces for select to authenticated
  using (id = any (((select private.my_workspaces()))::uuid[]));

create policy workspace_members_select on public.workspace_members for select to authenticated
  using (user_id = (select private.current_user_id())
         or workspace_id = any (((select private.workspaces_with('member.read')))::uuid[]));

create policy corporations_select on public.corporations for select to authenticated
  using (id = any (((select private.corporations_with('corporation.read')))::uuid[]));

create policy corporation_members_select on public.corporation_members for select to authenticated
  using (user_id = (select private.current_user_id())
         or workspace_id = any (((select private.workspaces_with('member.read')))::uuid[]));

create policy invitations_select on public.invitations for select to authenticated
  using (workspace_id = any (((select private.workspaces_with('member.read')))::uuid[]));
create policy invitation_corporations_select on public.invitation_corporations for select to authenticated
  using (workspace_id = any (((select private.workspaces_with('member.read')))::uuid[]));

create policy workspace_entitlements_select on public.workspace_entitlements for select to authenticated
  using (workspace_id = any (((select private.my_workspaces()))::uuid[]));

-- Notifications: own rows, and a corporation's rows only while the user still has access to it.
create policy notifications_select on public.notifications for select to authenticated
  using (user_id = (select private.current_user_id())
         and (corporation_id is null or corporation_id = any (((select private.corporations_with('corporation.read')))::uuid[])));
create policy notifications_update_own on public.notifications for update to authenticated
  using (user_id = (select private.current_user_id())
         and (corporation_id is null or corporation_id = any (((select private.corporations_with('corporation.read')))::uuid[])))
  with check (user_id = (select private.current_user_id()));

create policy documents_select on public.documents for select to authenticated
  using (corporation_id = any (((select private.corporations_with('document.read_sensitive')))::uuid[])
         or (not is_sensitive and corporation_id = any (((select private.corporations_with('document.read')))::uuid[])));

-- ── Table classes ────────────────────────────────────────────────────────────────────────
insert into ref.table_classes (table_name, class) values
  ('public.profiles', 'personal'),
  ('public.workspaces', 'access'),
  ('public.workspace_members', 'access'),
  ('public.corporations', 'access'),
  ('public.corporation_members', 'access'),
  ('public.invitations', 'access'),
  ('public.invitation_corporations', 'access'),
  ('public.workspace_entitlements', 'access'),
  ('public.notifications', 'personal'),
  ('public.documents', 'tenant_business'),
  ('ref.role_capabilities', 'global_reference'),
  ('ref.table_classes', 'global_reference');

-- ── Function ownership: every definer function is owned by nl_definer, never by postgres ─
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.prosecdef
  loop
    execute format('alter function %s owner to nl_definer', r.sig);
  end loop;
end $$;
revoke create on schema private from nl_definer;
