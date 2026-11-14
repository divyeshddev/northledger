-- Phase 2a / 5 of 8: the user-callable RPCs that are the ONLY way access tables change.
-- docs/security/RLS-POLICIES.md §2. Every function:
--   * is SECURITY DEFINER, owned by nl_definer (not postgres), with search_path = '' and schema-qualified names;
--   * takes no actor parameter: the actor is the verified JWT subject (private.current_user_id());
--   * authorizes explicitly in its body (it runs without row-level policies' help), returns "not found"
--     (P0002) to non-members so IDs cannot be enumerated, and "not allowed" (42501) to members who lack
--     the capability;
--   * writes the audit log in the same transaction.
-- Error codes: 28000 not signed in · 42501 not allowed · P0002 not found · 22023 invalid input ·
-- 23505 conflict · 54000 limit · NL001 recent MFA required · NL002 invitation not valid.

grant create on schema public, private to nl_definer;

-- ── Narrow definer that reads auth.users, owned by postgres (nl_definer has no USAGE on schema auth) ──
create function private.verified_email_of(p_user uuid) returns extensions.citext
language sql stable security definer set search_path = '' as $$
  select u.email::extensions.citext from auth.users u where u.id = p_user and u.email_confirmed_at is not null
$$;
grant execute on function private.verified_email_of(uuid) to nl_definer;

-- ── Guards ───────────────────────────────────────────────────────────────────────────────
create function private.require_user() returns uuid
language plpgsql stable set search_path = '' as $$
declare v uuid := private.current_user_id();
begin
  if v is null or coalesce(private.jwt_claim('is_anonymous'), 'false') = 'true' then
    raise exception 'You need to sign in.' using errcode = '28000';
  end if;
  return v;
end $$;

create function private.require_aal2() returns void
language plpgsql stable set search_path = '' as $$
begin
  if coalesce(private.jwt_claim('aal'), 'aal1') <> 'aal2' then
    raise exception 'Confirm with your authenticator app (multi-factor sign-in) to do this.' using errcode = 'NL001';
  end if;
end $$;

create function private.require_workspace_cap(p_workspace uuid, p_capability text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_workspace is not null and p_workspace = any (private.workspaces_with(p_capability)) then
    return;
  end if;
  if p_workspace is not null and p_workspace = any (private.my_workspaces()) then
    raise exception 'You do not have permission to do that, or the workspace is read-only.' using errcode = '42501';
  end if;
  raise exception 'Not found.' using errcode = 'P0002';
end $$;

create function private.require_corporation_cap(p_corporation uuid, p_capability text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_corporation is not null and p_corporation = any (private.corporations_with(p_capability)) then
    return;
  end if;
  if p_corporation is not null and p_corporation = any (private.corporations_with('corporation.read')) then
    raise exception 'You do not have permission to do that, or the workspace is read-only.' using errcode = '42501';
  end if;
  raise exception 'Not found.' using errcode = 'P0002';
end $$;

-- May the caller invite or change someone holding `p_target_role` in this workspace? (write-gated: false while
-- the workspace is suspended, closed or lapsed)
create function private.can_manage_role(p_workspace uuid, p_target_role public.member_role) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when p_workspace = any (private.workspaces_with('member.manage')) then p_target_role <> 'owner'
    when p_workspace = any (private.workspaces_with('member.manage_limited')) then p_target_role in ('bookkeeper', 'viewer')
    else false
  end
$$;

-- May the caller REMOVE someone holding `p_target_role`, or revoke an invitation for that role? Never gated by
-- read-only states: reducing access must always be possible (a lapsed or closed workspace can still lose a member).
create function private.can_remove_role(p_workspace uuid, p_target_role public.member_role) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when p_workspace = any (private.workspaces_with('member.remove')) then p_target_role <> 'owner'
    when p_workspace = any (private.workspaces_with('member.remove_limited')) then p_target_role in ('bookkeeper', 'viewer')
    else false
  end
$$;

-- Pure role-to-role form of the invitation ceiling, used to re-check an inviter when an invitation is accepted.
create function private.role_may_invite(p_inviter public.member_role, p_target public.member_role) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from ref.role_capabilities rc where rc.role = p_inviter and rc.capability = 'member.manage')
      then p_target <> 'owner'
    when exists (select 1 from ref.role_capabilities rc where rc.role = p_inviter and rc.capability = 'member.manage_limited')
      then p_target in ('bookkeeper', 'viewer')
    else false
  end
$$;

-- Give an all-scope member access to every corporation in the workspace (idempotent).
create function private.sync_member_corporations(p_workspace_member uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.corporation_members (workspace_id, corporation_id, user_id, workspace_member_id, role)
  select wm.workspace_id, c.id, wm.user_id, wm.id, wm.role
  from public.workspace_members wm
  join public.corporations c on c.workspace_id = wm.workspace_id
  where wm.id = p_workspace_member and wm.status = 'active' and wm.corporation_scope = 'all'
  on conflict (corporation_id, user_id) do nothing;
end $$;

create function private.notify(p_user uuid, p_workspace uuid, p_corporation uuid, p_kind text, p_title text, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications (user_id, workspace_id, corporation_id, kind, title, body)
  values (p_user, p_workspace, p_corporation, p_kind, left(p_title, 200), left(p_body, 1000));
end $$;

-- ── Workspaces ───────────────────────────────────────────────────────────────────────────
create function public.create_workspace(p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_id uuid;
  v_base text;
  v_slug text;
begin
  p_name := btrim(coalesce(p_name, ''));
  if char_length(p_name) not between 1 and 100 then
    raise exception 'The workspace name must be 1 to 100 characters.' using errcode = '22023';
  end if;
  if (select count(*) from public.workspace_members wm
      where wm.user_id = v_uid and wm.role = 'owner' and wm.status = 'active') >= 10 then
    raise exception 'You can own at most 10 workspaces.' using errcode = '54000';
  end if;
  v_base := btrim(left(lower(regexp_replace(p_name, '[^a-zA-Z0-9]+', '-', 'g')), 40), '-');
  if char_length(v_base) < 2 then v_base := 'workspace'; end if;
  v_slug := v_base || '-' || encode(extensions.gen_random_bytes(4), 'hex');

  insert into public.workspaces (name, slug, created_by) values (p_name, v_slug, v_uid) returning id into v_id;
  insert into public.workspace_members (workspace_id, user_id, role, corporation_scope)
    values (v_id, v_uid, 'owner', 'all');
  insert into public.workspace_entitlements (workspace_id) values (v_id);
  perform audit.write(v_uid, 'user', v_id, null, 'workspace.created', 'workspace', v_id::text,
                      null, jsonb_build_object('name', p_name), '{}'::jsonb);
  return v_id;
end $$;

create function public.update_workspace(p_workspace_id uuid, p_name text default null, p_settings jsonb default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_old public.workspaces;
begin
  if p_name is null and p_settings is null then
    raise exception 'Nothing to change.' using errcode = '22023';
  end if;
  if p_name is not null then
    perform private.require_workspace_cap(p_workspace_id, 'workspace.rename');
    p_name := btrim(p_name);
    if char_length(p_name) not between 1 and 100 then
      raise exception 'The workspace name must be 1 to 100 characters.' using errcode = '22023';
    end if;
  end if;
  if p_settings is not null then
    perform private.require_workspace_cap(p_workspace_id, 'workspace.display_settings');
    if jsonb_typeof(p_settings) <> 'object' or pg_column_size(p_settings) > 4096 then
      raise exception 'Settings must be a small object.' using errcode = '22023';
    end if;
  end if;
  select * into v_old from public.workspaces where id = p_workspace_id for update;
  update public.workspaces
     set name = coalesce(p_name, name), settings = coalesce(p_settings, settings)
   where id = p_workspace_id;
  perform audit.write(v_uid, 'user', p_workspace_id, null, 'workspace.updated', 'workspace', p_workspace_id::text,
    jsonb_build_object('name', v_old.name), jsonb_build_object('name', coalesce(p_name, v_old.name)),
    jsonb_build_object('settings_changed', p_settings is not null));
end $$;

create function public.close_workspace(p_workspace_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.require_user();
begin
  perform private.require_workspace_cap(p_workspace_id, 'workspace.close');
  perform private.require_aal2();
  -- Closing makes every write capability empty (policies read workspaces.status). Records are never deleted:
  -- statutory retention (SCHEMA §9) is not ended by closing an account.
  update public.workspaces set status = 'closed' where id = p_workspace_id and status = 'active';
  if not found then
    raise exception 'This workspace cannot be closed right now.' using errcode = '42501';
  end if;
  perform audit.write(v_uid, 'user', p_workspace_id, null, 'workspace.closed', 'workspace', p_workspace_id::text);
end $$;

-- ── Corporations ─────────────────────────────────────────────────────────────────────────
create function public.create_corporation(
  p_workspace_id uuid, p_legal_name text, p_operating_name text default null,
  p_business_number text default null, p_province text default 'ON', p_incorporation_date date default null,
  p_fiscal_year_end_month smallint default 12, p_fiscal_year_end_day smallint default 31,
  p_timezone text default 'America/Toronto'
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_id uuid;
begin
  perform private.require_workspace_cap(p_workspace_id, 'corporation.create');
  insert into public.corporations (workspace_id, legal_name, operating_name, business_number, province,
                                   incorporation_date, fiscal_year_end_month, fiscal_year_end_day, timezone, created_by)
  values (p_workspace_id, btrim(p_legal_name), nullif(btrim(p_operating_name), ''), nullif(btrim(p_business_number), ''),
          upper(p_province), p_incorporation_date, p_fiscal_year_end_month, p_fiscal_year_end_day, p_timezone, v_uid)
  returning id into v_id;
  -- the AFTER INSERT trigger has granted every all-scope member access
  perform audit.write(v_uid, 'user', p_workspace_id, v_id, 'corporation.created', 'corporation', v_id::text,
                      null, jsonb_build_object('legal_name', btrim(p_legal_name)));
  return v_id;
end $$;

-- Legal and operational settings are separate capabilities (RLS-POLICIES §3). Unknown keys are refused.
create function public.update_corporation_settings(p_corporation_id uuid, p_patch jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_legal constant text[] := array['legal_name', 'business_number', 'province', 'incorporation_date',
                                   'fiscal_year_end_month', 'fiscal_year_end_day', 'timezone', 'functional_currency'];
  v_oper  constant text[] := array['operating_name', 'settings'];
  v_key text;
  v_old public.corporations;
  v_new public.corporations;
begin
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' or p_patch = '{}'::jsonb then
    raise exception 'Nothing to change.' using errcode = '22023';
  end if;
  for v_key in select jsonb_object_keys(p_patch) loop
    if v_key = any (v_legal) then
      perform private.require_corporation_cap(p_corporation_id, 'corporation.legal_settings');
    elsif v_key = any (v_oper) then
      perform private.require_corporation_cap(p_corporation_id, 'corporation.operational_settings');
    else
      raise exception 'Unknown setting: %.', left(v_key, 40) using errcode = '22023';
    end if;
  end loop;

  select * into v_old from public.corporations where id = p_corporation_id for update;
  update public.corporations c set
    legal_name = case when p_patch ? 'legal_name' then btrim(p_patch ->> 'legal_name') else c.legal_name end,
    business_number = case when p_patch ? 'business_number' then nullif(btrim(p_patch ->> 'business_number'), '') else c.business_number end,
    province = case when p_patch ? 'province' then upper(p_patch ->> 'province') else c.province end,
    incorporation_date = case when p_patch ? 'incorporation_date' then (p_patch ->> 'incorporation_date')::date else c.incorporation_date end,
    fiscal_year_end_month = case when p_patch ? 'fiscal_year_end_month' then (p_patch ->> 'fiscal_year_end_month')::smallint else c.fiscal_year_end_month end,
    fiscal_year_end_day = case when p_patch ? 'fiscal_year_end_day' then (p_patch ->> 'fiscal_year_end_day')::smallint else c.fiscal_year_end_day end,
    timezone = case when p_patch ? 'timezone' then p_patch ->> 'timezone' else c.timezone end,
    functional_currency = case when p_patch ? 'functional_currency' then upper(p_patch ->> 'functional_currency') else c.functional_currency end,
    operating_name = case when p_patch ? 'operating_name' then nullif(btrim(p_patch ->> 'operating_name'), '') else c.operating_name end,
    settings = case when p_patch ? 'settings' then p_patch -> 'settings' else c.settings end
  where c.id = p_corporation_id
  returning * into v_new;

  perform audit.write(v_uid, 'user', v_new.workspace_id, p_corporation_id, 'corporation.updated', 'corporation',
    p_corporation_id::text, to_jsonb(v_old) - 'settings' - 'created_at' - 'updated_at' - 'created_by',
    to_jsonb(v_new) - 'settings' - 'created_at' - 'updated_at' - 'created_by',
    jsonb_build_object('keys', (select jsonb_agg(k) from jsonb_object_keys(p_patch) k)));
end $$;

-- ── Invitations ──────────────────────────────────────────────────────────────────────────
create function public.invite_member(
  p_workspace_id uuid, p_email text, p_role public.member_role,
  p_corporation_scope text default 'all', p_corporation_ids uuid[] default null
) returns table (invitation_id uuid, token text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_token text;
  v_id uuid;
  v_exp timestamptz := now() + interval '7 days';
begin
  if not (p_workspace_id = any (private.workspaces_with('member.manage'))
          or p_workspace_id = any (private.workspaces_with('member.manage_limited'))) then
    perform private.require_workspace_cap(p_workspace_id, 'member.manage');
  end if;
  if not private.can_manage_role(p_workspace_id, p_role) then
    raise exception 'You cannot invite someone as % in this workspace.', p_role using errcode = '42501';
  end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or char_length(v_email) > 254 then
    raise exception 'Enter a valid email address.' using errcode = '22023';
  end if;
  if p_corporation_scope not in ('all', 'selected') then
    raise exception 'Invalid corporation scope.' using errcode = '22023';
  end if;
  if p_corporation_scope = 'selected' then
    if coalesce(cardinality(p_corporation_ids), 0) = 0 or cardinality(p_corporation_ids) > 50 then
      raise exception 'Choose at least one corporation.' using errcode = '22023';
    end if;
    if (select count(distinct c.id) from public.corporations c
        where c.workspace_id = p_workspace_id and c.id = any (p_corporation_ids))
       <> (select count(distinct x) from unnest(p_corporation_ids) x) then
      raise exception 'Not found.' using errcode = 'P0002';
    end if;
  elsif coalesce(cardinality(p_corporation_ids), 0) > 0 then
    raise exception 'Corporations can only be listed for a selected scope.' using errcode = '22023';
  end if;
  if exists (select 1 from public.workspace_members wm join public.profiles p on p.id = wm.user_id
             where wm.workspace_id = p_workspace_id and wm.status = 'active' and lower(p.email) = v_email) then
    raise exception 'That person is already a member.' using errcode = '23505';
  end if;

  -- Replacing a pending invitation for the same address is allowed only if the caller could have issued it.
  if exists (select 1 from public.invitations i
             where i.workspace_id = p_workspace_id and i.email = v_email::extensions.citext and i.status = 'pending'
               and not private.can_remove_role(p_workspace_id, i.role)) then
    raise exception 'An invitation for that address already exists and you cannot replace it.' using errcode = '42501';
  end if;
  update public.invitations i set status = 'revoked', revoked_at = now()
   where i.workspace_id = p_workspace_id and i.email = v_email::extensions.citext and i.status = 'pending';

  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.invitations (workspace_id, email, role, corporation_scope, token_hash, expires_at, invited_by)
  values (p_workspace_id, v_email::extensions.citext, p_role, p_corporation_scope,
          sha256(convert_to(v_token, 'utf8')), v_exp, v_uid)
  returning id into v_id;
  if p_corporation_scope = 'selected' then
    insert into public.invitation_corporations (invitation_id, workspace_id, corporation_id)
    select v_id, p_workspace_id, x from unnest(p_corporation_ids) x group by x;
  end if;

  perform audit.write(v_uid, 'user', p_workspace_id, null, 'invitation.created', 'invitation', v_id::text, null,
    jsonb_build_object('email', v_email, 'role', p_role, 'scope', p_corporation_scope,
                       'corporation_ids', coalesce(to_jsonb(p_corporation_ids), '[]'::jsonb)));
  invitation_id := v_id; token := v_token; expires_at := v_exp;
  return next;
end $$;

create function public.revoke_invitation(p_invitation_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_inv public.invitations;
begin
  select * into v_inv from public.invitations where id = p_invitation_id for update;
  if not found or not (v_inv.workspace_id = any (private.my_workspaces())) then
    raise exception 'Not found.' using errcode = 'P0002';
  end if;
  if not private.can_remove_role(v_inv.workspace_id, v_inv.role) then
    raise exception 'You do not have permission to do that.' using errcode = '42501';
  end if;
  if v_inv.status = 'pending' then
    update public.invitations set status = 'revoked', revoked_at = now() where id = p_invitation_id;
    perform audit.write(v_uid, 'user', v_inv.workspace_id, null, 'invitation.revoked', 'invitation', p_invitation_id::text,
                        null, null, jsonb_build_object('email', v_inv.email::text));
  end if;
end $$;

-- The token is the single-use secret. Acceptance requires the caller's VERIFIED sign-in email to match the
-- invitation; any failure returns the same message so nothing is learned about which check failed.
create function public.accept_invitation(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_email extensions.citext := private.verified_email_of(v_uid);
  v_inv public.invitations;
  v_wm public.workspace_members;
  v_owner uuid;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' or v_email is null then
    raise exception 'This invitation is not valid.' using errcode = 'NL002';
  end if;
  select * into v_inv from public.invitations
   where token_hash = sha256(convert_to(p_token, 'utf8')) for update;
  if not found or v_inv.status <> 'pending' or v_inv.expires_at <= now() or v_inv.email <> v_email
     or not exists (select 1 from public.workspaces w where w.id = v_inv.workspace_id and w.status = 'active')
     or not private.workspace_entitled(v_inv.workspace_id)
     -- the inviter must STILL be an active all-scope member whose current role may issue this invitation
     or not exists (select 1 from public.workspace_members iw
                    where iw.workspace_id = v_inv.workspace_id and iw.user_id = v_inv.invited_by and iw.status = 'active'
                      and iw.corporation_scope = 'all' and private.role_may_invite(iw.role, v_inv.role)) then
    raise exception 'This invitation is not valid.' using errcode = 'NL002';
  end if;

  select * into v_wm from public.workspace_members
   where workspace_id = v_inv.workspace_id and user_id = v_uid for update;
  if found and v_wm.status = 'active' then
    raise exception 'You are already a member of this workspace.' using errcode = '23505';
  elsif found then
    delete from public.corporation_members where workspace_member_id = v_wm.id;   -- leftovers can never survive a re-join
    update public.workspace_members
       set role = v_inv.role, corporation_scope = v_inv.corporation_scope, status = 'active',
           removed_at = null, joined_at = now()
     where id = v_wm.id returning * into v_wm;
  else
    insert into public.workspace_members (workspace_id, user_id, role, corporation_scope)
    values (v_inv.workspace_id, v_uid, v_inv.role, v_inv.corporation_scope) returning * into v_wm;
  end if;

  if v_inv.corporation_scope = 'all' then
    perform private.sync_member_corporations(v_wm.id);
  else
    insert into public.corporation_members (workspace_id, corporation_id, user_id, workspace_member_id, role)
    select v_wm.workspace_id, ic.corporation_id, v_uid, v_wm.id, v_wm.role
    from public.invitation_corporations ic where ic.invitation_id = v_inv.id
    on conflict (corporation_id, user_id) do nothing;
  end if;

  update public.invitations set status = 'accepted', accepted_by = v_uid, accepted_at = now() where id = v_inv.id;
  select wm.user_id into v_owner from public.workspace_members wm
   where wm.workspace_id = v_inv.workspace_id and wm.role = 'owner' and wm.status = 'active';
  perform private.notify(v_owner, v_inv.workspace_id, null, 'member.joined', 'A member joined',
                         'An invited person accepted their invitation.');
  perform audit.write(v_uid, 'user', v_inv.workspace_id, null, 'invitation.accepted', 'invitation', v_inv.id::text,
                      null, jsonb_build_object('role', v_inv.role, 'scope', v_inv.corporation_scope));
  return v_inv.workspace_id;
end $$;

-- ── Members ──────────────────────────────────────────────────────────────────────────────
create function private.load_manageable_member(p_workspace uuid, p_user uuid, p_removal boolean default false)
returns public.workspace_members
language plpgsql stable security definer set search_path = '' as $$
declare v_wm public.workspace_members;
begin
  if not (p_workspace = any (private.my_workspaces())) then
    raise exception 'Not found.' using errcode = 'P0002';
  end if;
  -- Callers who manage nobody learn nothing about who is in the workspace: same answer whoever the target is.
  if not (p_workspace = any (private.workspaces_with(case when p_removal then 'member.remove' else 'member.manage' end))
          or p_workspace = any (private.workspaces_with(case when p_removal then 'member.remove_limited' else 'member.manage_limited' end))) then
    raise exception 'You do not have permission to do that, or the workspace is read-only.' using errcode = '42501';
  end if;
  select * into v_wm from public.workspace_members
   where workspace_id = p_workspace and user_id = p_user and status = 'active';
  if not found then
    raise exception 'Not found.' using errcode = 'P0002';
  end if;
  if v_wm.role = 'owner'
     or not (case when p_removal then private.can_remove_role(p_workspace, v_wm.role) else private.can_manage_role(p_workspace, v_wm.role) end) then
    raise exception 'You do not have permission to do that.' using errcode = '42501';
  end if;
  return v_wm;
end $$;

create function public.change_member_role(p_workspace_id uuid, p_user_id uuid, p_role public.member_role)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_wm public.workspace_members;
begin
  if p_user_id = v_uid then
    raise exception 'You cannot change your own role.' using errcode = '42501';
  end if;
  v_wm := private.load_manageable_member(p_workspace_id, p_user_id);
  if not private.can_manage_role(p_workspace_id, p_role) then
    raise exception 'You cannot assign that role.' using errcode = '42501';
  end if;
  if v_wm.role <> p_role then
    -- ON UPDATE CASCADE on the composite FK rewrites the member's corporation_members rows in this statement.
    update public.workspace_members set role = p_role where id = v_wm.id;
    -- invitations the member issued under their old role are no longer theirs to have issued
    update public.invitations set status = 'revoked', revoked_at = now()
     where workspace_id = p_workspace_id and invited_by = p_user_id and status = 'pending';
    perform audit.write(v_uid, 'user', p_workspace_id, null, 'member.role_changed', 'workspace_member', v_wm.id::text,
      jsonb_build_object('role', v_wm.role), jsonb_build_object('role', p_role),
      jsonb_build_object('user_id', p_user_id));
  end if;
end $$;

create function public.set_member_scope(p_workspace_id uuid, p_user_id uuid, p_corporation_scope text,
                                        p_corporation_ids uuid[] default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_wm public.workspace_members;
begin
  v_wm := private.load_manageable_member(p_workspace_id, p_user_id);
  if p_corporation_scope not in ('all', 'selected') then
    raise exception 'Invalid corporation scope.' using errcode = '22023';
  end if;
  if p_corporation_scope = 'selected' then
    if coalesce(cardinality(p_corporation_ids), 0) = 0 or cardinality(p_corporation_ids) > 50
       or (select count(distinct c.id) from public.corporations c
           where c.workspace_id = p_workspace_id and c.id = any (p_corporation_ids))
          <> (select count(distinct x) from unnest(p_corporation_ids) x) then
      raise exception 'Choose valid corporations in this workspace.' using errcode = '22023';
    end if;
  elsif coalesce(cardinality(p_corporation_ids), 0) > 0 then
    raise exception 'Corporations can only be listed for a selected scope.' using errcode = '22023';
  end if;

  update public.workspace_members set corporation_scope = p_corporation_scope where id = v_wm.id;
  update public.invitations set status = 'revoked', revoked_at = now()
   where workspace_id = p_workspace_id and invited_by = p_user_id and status = 'pending';
  if p_corporation_scope = 'all' then
    perform private.sync_member_corporations(v_wm.id);
  else
    delete from public.corporation_members cm
     where cm.workspace_member_id = v_wm.id and cm.corporation_id <> all (p_corporation_ids);
    insert into public.corporation_members (workspace_id, corporation_id, user_id, workspace_member_id, role)
    select v_wm.workspace_id, x, v_wm.user_id, v_wm.id, v_wm.role from unnest(p_corporation_ids) x group by x
    on conflict (corporation_id, user_id) do nothing;
  end if;
  perform audit.write(v_uid, 'user', p_workspace_id, null, 'member.scope_changed', 'workspace_member', v_wm.id::text,
    jsonb_build_object('scope', v_wm.corporation_scope),
    jsonb_build_object('scope', p_corporation_scope, 'corporation_ids', coalesce(to_jsonb(p_corporation_ids), '[]'::jsonb)),
    jsonb_build_object('user_id', p_user_id));
end $$;

create function private.deactivate_member(p_wm public.workspace_members) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Same transaction: access rows go first, so the removed member's very next query sees nothing.
  delete from public.corporation_members where workspace_member_id = p_wm.id;
  update public.workspace_members set status = 'removed', removed_at = now() where id = p_wm.id;
  update public.invitations i set status = 'revoked', revoked_at = now()
   where i.workspace_id = p_wm.workspace_id and i.status = 'pending'
     and (i.invited_by = p_wm.user_id
          or i.email = (select pr.email::extensions.citext from public.profiles pr where pr.id = p_wm.user_id));
end $$;

create function public.remove_member(p_workspace_id uuid, p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_wm public.workspace_members;
begin
  if p_user_id = v_uid then
    raise exception 'Use "leave workspace" to remove yourself.' using errcode = '42501';
  end if;
  v_wm := private.load_manageable_member(p_workspace_id, p_user_id, true);
  perform private.deactivate_member(v_wm);
  perform audit.write(v_uid, 'user', p_workspace_id, null, 'member.removed', 'workspace_member', v_wm.id::text,
    jsonb_build_object('role', v_wm.role), null, jsonb_build_object('user_id', p_user_id));
end $$;

create function public.leave_workspace(p_workspace_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_wm public.workspace_members;
begin
  select * into v_wm from public.workspace_members
   where workspace_id = p_workspace_id and user_id = v_uid and status = 'active';
  if not found then
    raise exception 'Not found.' using errcode = 'P0002';
  end if;
  if v_wm.role = 'owner' then
    raise exception 'Transfer ownership before leaving the workspace.' using errcode = '42501';
  end if;
  perform private.deactivate_member(v_wm);
  perform audit.write(v_uid, 'user', p_workspace_id, null, 'member.left', 'workspace_member', v_wm.id::text,
    jsonb_build_object('role', v_wm.role), null, jsonb_build_object('user_id', v_uid));
end $$;

create function public.transfer_ownership(p_workspace_id uuid, p_to_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_from public.workspace_members;
  v_to public.workspace_members;
begin
  perform private.require_workspace_cap(p_workspace_id, 'ownership.transfer');
  perform private.require_aal2();
  if p_to_user_id = v_uid then
    raise exception 'Choose someone else.' using errcode = '22023';
  end if;
  select * into v_from from public.workspace_members
   where workspace_id = p_workspace_id and user_id = v_uid and role = 'owner' and status = 'active' for update;
  select * into v_to from public.workspace_members
   where workspace_id = p_workspace_id and user_id = p_to_user_id and status = 'active' for update;
  if not found then
    raise exception 'Not found.' using errcode = 'P0002';
  end if;
  -- The previous owner becomes Admin; order matters for the one-active-owner unique index.
  update public.workspace_members set role = 'admin' where id = v_from.id;
  update public.workspace_members set role = 'owner', corporation_scope = 'all' where id = v_to.id;
  perform private.sync_member_corporations(v_to.id);
  perform audit.write(v_uid, 'user', p_workspace_id, null, 'ownership.transferred', 'workspace', p_workspace_id::text,
    jsonb_build_object('owner_user_id', v_uid), jsonb_build_object('owner_user_id', p_to_user_id));
  perform private.notify(p_to_user_id, p_workspace_id, null, 'ownership.received', 'You are now the workspace owner',
                         'Ownership of the workspace was transferred to you.');
end $$;

-- ── Documents (metadata row; the server then mints a signed upload URL) ──────────────────
create function public.create_document(
  p_corporation_id uuid, p_file_name text, p_content_type text, p_file_size bigint,
  p_document_type text default 'other', p_is_sensitive boolean default true, p_client_request_id uuid default null
) returns table (document_id uuid, storage_path text)
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_doc public.documents;
begin
  perform private.require_corporation_cap(p_corporation_id, 'document.write');
  if p_client_request_id is not null then
    select * into v_doc from public.documents d
     where d.corporation_id = p_corporation_id and d.client_request_id = p_client_request_id;
    if found then
      document_id := v_doc.id; storage_path := v_doc.storage_path;
      return next; return;
    end if;
  end if;
  insert into public.documents (corporation_id, file_name, content_type, file_size, document_type,
                                is_sensitive, uploaded_by, client_request_id)
  values (p_corporation_id, btrim(p_file_name), p_content_type, p_file_size, p_document_type,
          p_is_sensitive, v_uid, p_client_request_id)
  returning * into v_doc;
  perform audit.write(v_uid, 'user', v_doc.workspace_id, p_corporation_id, 'document.upload_started', 'document',
                      v_doc.id::text, null, jsonb_build_object('file_name', v_doc.file_name, 'size', v_doc.file_size));
  document_id := v_doc.id; storage_path := v_doc.storage_path;
  return next;
end $$;

-- ── Grants: only the user-callable functions are executable by authenticated ─────────────
grant execute on function
  public.create_workspace(text), public.update_workspace(uuid, text, jsonb), public.close_workspace(uuid),
  public.create_corporation(uuid, text, text, text, text, date, smallint, smallint, text),
  public.update_corporation_settings(uuid, jsonb),
  public.invite_member(uuid, text, public.member_role, text, uuid[]), public.revoke_invitation(uuid),
  public.accept_invitation(text), public.change_member_role(uuid, uuid, public.member_role),
  public.set_member_scope(uuid, uuid, text, uuid[]), public.remove_member(uuid, uuid),
  public.leave_workspace(uuid), public.transfer_ownership(uuid, uuid),
  public.create_document(uuid, text, text, bigint, text, boolean, uuid)
  to authenticated;

-- Internal helpers: executable by the definer owner only (it is their owner; no grant needed) and, where a
-- workflow function calls them, by nl_workflow.
grant execute on function
  private.require_user(), private.require_aal2(), private.require_workspace_cap(uuid, text),
  private.require_corporation_cap(uuid, text), private.can_manage_role(uuid, public.member_role),
  private.can_remove_role(uuid, public.member_role), private.role_may_invite(public.member_role, public.member_role),
  private.sync_member_corporations(uuid), private.notify(uuid, uuid, uuid, text, text, text),
  private.load_manageable_member(uuid, uuid, boolean), private.deactivate_member(public.workspace_members)
  to nl_definer;
grant execute on function private.notify(uuid, uuid, uuid, text, text, text) to nl_workflow;

-- Table privileges this migration needs beyond migration 3.
grant select on public.workspaces, public.workspace_members to nl_definer;

-- ── Ownership: every definer function in public/private becomes nl_definer's, except the narrow
--    postgres-owned auth reader.
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig, p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and p.prosecdef
      and pg_get_userbyid(p.proowner) = 'postgres'
      and p.proname <> 'verified_email_of'
  loop
    execute format('alter function %s owner to nl_definer', r.sig);
  end loop;
end $$;

revoke create on schema public, private from nl_definer;
