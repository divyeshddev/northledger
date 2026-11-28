-- Phase 8: Idempotency-Key support for every POST (an offline queue can retry safely). Operational table, no API access:
-- only the workflow functions below (secret key) read or write it. Keyed by (user, key); a key reused with a different request is refused.
grant create on schema workflow to nl_definer;

create table ops.idempotency_keys (
  user_id         uuid not null references auth.users (id) on delete cascade,
  key             text not null check (char_length(key) between 8 and 128),
  request_hash    text not null check (char_length(request_hash) = 64),
  status          text not null default 'in_progress' check (status in ('in_progress', 'done')),
  response_status integer check (response_status between 200 and 299),
  response_body   jsonb,
  created_at      timestamptz not null default now(),
  primary key (user_id, key),
  check (status <> 'done' or response_status is not null)
);
create index idempotency_keys_created_idx on ops.idempotency_keys (created_at);
alter table ops.idempotency_keys enable row level security;
alter table ops.idempotency_keys force row level security;
revoke all on ops.idempotency_keys from public, anon, authenticated, service_role;
grant select, insert, update, delete on ops.idempotency_keys to nl_definer;
create policy idempotency_keys_definer on ops.idempotency_keys for all to nl_definer using (true) with check (true);
insert into ref.table_classes (table_name, class) values ('ops.idempotency_keys', 'ops');

-- Starts a keyed request. state: new (run it), replay (return the stored response), in_progress (a twin is running: 409),
-- mismatch (same key, different request: 422). An in_progress row older than 2 minutes is a crashed attempt and is taken over.
create function workflow.idempotency_begin(p_user_id uuid, p_key text, p_request_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r ops.idempotency_keys;
begin
  if p_user_id is null or p_key is null or char_length(p_key) not between 8 and 128
     or p_request_hash is null or char_length(p_request_hash) <> 64 then
    raise exception 'invalid idempotency call' using errcode = '22023';
  end if;
  if random() < 0.02 then
    delete from ops.idempotency_keys where created_at < now() - interval '24 hours';
  end if;
  insert into ops.idempotency_keys (user_id, key, request_hash) values (p_user_id, p_key, p_request_hash)
  on conflict (user_id, key) do nothing;
  if found then return pg_catalog.jsonb_build_object('state', 'new'); end if;
  select * into r from ops.idempotency_keys where user_id = p_user_id and key = p_key for update;
  if r.created_at < now() - interval '24 hours' then
    update ops.idempotency_keys set request_hash = p_request_hash, status = 'in_progress', response_status = null,
      response_body = null, created_at = now() where user_id = p_user_id and key = p_key;
    return pg_catalog.jsonb_build_object('state', 'new');
  end if;
  if r.request_hash <> p_request_hash then return pg_catalog.jsonb_build_object('state', 'mismatch'); end if;
  if r.status = 'done' then
    return pg_catalog.jsonb_build_object('state', 'replay', 'status', r.response_status, 'body', r.response_body);
  end if;
  if r.created_at < now() - interval '2 minutes' then
    update ops.idempotency_keys set created_at = now() where user_id = p_user_id and key = p_key;
    return pg_catalog.jsonb_build_object('state', 'new');
  end if;
  return pg_catalog.jsonb_build_object('state', 'in_progress');
end $$;

-- Records the outcome. A 2xx is stored for replay; anything else releases the key so the client may retry for real.
create function workflow.idempotency_finish(p_user_id uuid, p_key text, p_response_status integer, p_response_body jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_response_status between 200 and 299 then
    update ops.idempotency_keys set status = 'done', response_status = p_response_status, response_body = p_response_body
    where user_id = p_user_id and key = p_key;
  else
    delete from ops.idempotency_keys where user_id = p_user_id and key = p_key and status = 'in_progress';
  end if;
end $$;

grant execute on function workflow.idempotency_begin(uuid, text, text), workflow.idempotency_finish(uuid, text, integer, jsonb) to service_role;
do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where pg_get_userbyid(p.proowner) = 'postgres' and n.nspname = 'workflow' and p.proname in ('idempotency_begin', 'idempotency_finish')
  loop execute format('alter function %s owner to nl_definer', r.sig); end loop;
end $$;
revoke create on schema workflow from nl_definer;
