-- Phase 8: push-notification device tokens (storage and API only; nothing sends a push yet).
-- A token belongs to one user. Written only by workflow.* functions (guard_workflow_only); the owner reads their own rows through RLS,
-- and never the token column itself (column-level SELECT), so a token cannot be read back out of the Data API.
grant create on schema workflow to nl_workflow;

create table public.device_tokens (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  platform     text not null check (platform in ('ios', 'android', 'web')),
  token        text not null check (char_length(token) between 16 and 4096),
  device_name  text check (device_name is null or char_length(device_name) between 1 and 120),
  app_version  text check (app_version is null or char_length(app_version) between 1 and 40),
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at   timestamptz,
  unique (platform, token)
);
create index device_tokens_user_idx on public.device_tokens (user_id, created_at desc);

create trigger device_tokens_x_workflow_only before insert or update or delete on public.device_tokens
  for each row execute function private.guard_workflow_only();
alter table public.device_tokens enable row level security;
alter table public.device_tokens force row level security;
grant select (id, user_id, platform, device_name, app_version, created_at, last_seen_at, revoked_at) on public.device_tokens to authenticated;
grant select, insert, update, delete on public.device_tokens to nl_workflow;
create policy device_tokens_select_own on public.device_tokens for select to authenticated
  using (user_id = (select private.current_user_id()));
create policy device_tokens_workflow on public.device_tokens for all to nl_workflow using (true) with check (true);
insert into ref.table_classes (table_name, class) values ('public.device_tokens', 'personal');

-- Registers (or refreshes) a device. The same token seen again refreshes it; a token that now belongs to a different signed-in
-- user (a shared device) moves to that user. At most 20 active devices per user: the oldest is revoked to make room.
create function workflow.register_device(
  p_actor_user_id uuid, p_platform text, p_token text, p_device_name text default null, p_app_version text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_actor_user_id is null or not exists (select 1 from public.profiles p where p.id = p_actor_user_id) then
    raise exception 'unknown user' using errcode = 'P0002';
  end if;
  insert into public.device_tokens (user_id, platform, token, device_name, app_version)
  values (p_actor_user_id, p_platform, p_token, p_device_name, p_app_version)
  on conflict (platform, token) do update
    set user_id = excluded.user_id, device_name = excluded.device_name, app_version = excluded.app_version,
        last_seen_at = now(), revoked_at = null
  returning id into v_id;
  update public.device_tokens d set revoked_at = now()
  where d.id in (select o.id from public.device_tokens o
                 where o.user_id = p_actor_user_id and o.revoked_at is null and o.id <> v_id
                 order by o.last_seen_at desc, o.created_at desc, o.id offset 19);
  perform audit.write(p_actor_user_id, 'user', null, null, 'device.registered', 'device', v_id::text, null, null,
                      pg_catalog.jsonb_build_object('platform', p_platform));
  return v_id;
end $$;

create function workflow.revoke_device(p_actor_user_id uuid, p_device_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  update public.device_tokens set revoked_at = coalesce(revoked_at, now())
  where id = p_device_id and user_id = p_actor_user_id;
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'device not found' using errcode = 'P0002'; end if;
  perform audit.write(p_actor_user_id, 'user', null, null, 'device.revoked', 'device', p_device_id::text);
end $$;

grant execute on function workflow.register_device(uuid, text, text, text, text), workflow.revoke_device(uuid, uuid) to service_role;
do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where pg_get_userbyid(p.proowner) = 'postgres' and n.nspname = 'workflow' and p.proname in ('register_device', 'revoke_device')
  loop execute format('alter function %s owner to nl_workflow', r.sig); end loop;
end $$;
revoke create on schema workflow from nl_workflow;
