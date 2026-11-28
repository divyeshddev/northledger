-- Phase 7 slice 2: Stripe subscription sync and entitlement bookkeeping (docs/billing/BILLING.md, decisions D-125 to D-131).
--
-- Naming: the repo has no `billing` schema and a new schema would need new catalog rules, so the tables live where their class
-- already has rules: `public.subscriptions` (class `access`: an Owner may READ their own rows, nobody may write through the Data
-- API) and `platform.stripe_customers` / `platform.stripe_events` (class `platform`: no API role has any access).
--
-- Every write goes through a workflow.* function: callable by the secret key only, owned by nl_definer, search_path pinned.
-- The two sync functions are the only code that changes a subscription row or workspace_entitlements.mode / plan_key:
--   claim_subscription_sync    starts a sync: serialises on the subscription id, issues a fresh token.
--   complete_subscription_sync applies the snapshot IF the token is still current, records the event id, audits, in one transaction.
-- The Stripe fetch happens between the two calls and holds no database lock or transaction (BILLING.md "Webhooks").

grant create on schema private, workflow to nl_definer;

-- ── tables ───────────────────────────────────────────────────────────────────────────────
create table public.subscriptions (
  id                     uuid primary key default gen_random_uuid(),
  workspace_id           uuid not null references public.workspaces (id) on delete cascade,
  stripe_subscription_id text not null unique check (stripe_subscription_id ~ '^sub_[A-Za-z0-9_]{1,120}$'),
  -- null until the first snapshot is applied (a row can exist because a sync was claimed)
  stripe_status          text check (stripe_status in
                           ('trialing', 'active', 'past_due', 'unpaid', 'canceled', 'incomplete', 'incomplete_expired', 'paused')),
  plan_key               text check (plan_key in ('starter', 'professional', 'business', 'accountant')),
  billing_interval       text check (billing_interval in ('month', 'year')),
  price_id               text check (char_length(price_id) <= 120),
  current_period_end     timestamptz,
  trial_end              timestamptz,
  cancel_at_period_end   boolean not null default false,
  past_due_since         timestamptz,
  sync_token             uuid,
  sync_started_at        timestamptz,
  synced_at              timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);
create index subscriptions_workspace_idx on public.subscriptions (workspace_id);
create trigger subscriptions_touch before update on public.subscriptions
  for each row execute function private.touch_updated_at();

create table platform.stripe_customers (
  workspace_id       uuid primary key references public.workspaces (id) on delete cascade,
  stripe_customer_id text not null unique check (stripe_customer_id ~ '^cus_[A-Za-z0-9_]{1,120}$'),
  created_at         timestamptz not null default now()
);

create table platform.stripe_events (
  event_id     text primary key check (event_id ~ '^evt_[A-Za-z0-9_]{1,120}$'),
  event_type   text not null check (char_length(event_type) between 1 and 100),
  processed_at timestamptz not null default now()
);

-- ── privileges and RLS ───────────────────────────────────────────────────────────────────
alter table public.subscriptions         enable row level security;
alter table platform.stripe_customers    enable row level security;
alter table platform.stripe_events       enable row level security;
alter table public.subscriptions         force row level security;
alter table platform.stripe_customers    force row level security;
alter table platform.stripe_events       force row level security;

revoke all on public.subscriptions, platform.stripe_customers, platform.stripe_events
  from public, anon, authenticated, service_role;
-- An Owner reads subscription rows of their own workspace; the sync token and timestamps of a sync in flight are not exposed.
grant select (id, workspace_id, stripe_subscription_id, stripe_status, plan_key, billing_interval, price_id,
              current_period_end, trial_end, cancel_at_period_end, past_due_since, synced_at, created_at, updated_at)
  on public.subscriptions to authenticated;
grant select, insert, update on public.subscriptions to nl_definer;
grant select, insert on platform.stripe_customers, platform.stripe_events to nl_definer;

create policy subscriptions_select on public.subscriptions for select to authenticated
  using (workspace_id = any (((select private.workspaces_with('billing.manage')))::uuid[]));
create policy subscriptions_definer on public.subscriptions for all to nl_definer using (true) with check (true);
create policy stripe_customers_definer on platform.stripe_customers for all to nl_definer using (true) with check (true);
create policy stripe_events_definer on platform.stripe_events for all to nl_definer using (true) with check (true);
-- No policy for any API role on the two platform tables: they read and write nothing.

insert into ref.table_classes (table_name, class) values
  ('public.subscriptions', 'access'),
  ('platform.stripe_customers', 'platform'),
  ('platform.stripe_events', 'platform');

-- ── mapping: Stripe status to entitlement mode (D-126) ───────────────────────────────────
-- trialing, active, past_due (grace) -> active; unpaid, canceled, incomplete_expired, paused -> lapsed; incomplete -> null (no change).
create function private.billing_mode_for(p_status text) returns text
language sql immutable set search_path = '' as $$
  select case p_status
    when 'trialing' then 'active'
    when 'active' then 'active'
    when 'past_due' then 'active'
    when 'unpaid' then 'lapsed'
    when 'canceled' then 'lapsed'
    when 'incomplete_expired' then 'lapsed'
    when 'paused' then 'lapsed'
    else null
  end
$$;

-- Provisional owner decision (D-127): seven days of access after a payment first fails.
create function private.billing_grace_default() returns interval
language sql immutable set search_path = '' as $$ select interval '7 days' $$;

-- Recomputes workspace_entitlements.mode and plan_key from ALL of the workspace's synced subscriptions, so an old cancelled
-- subscription can never lapse a workspace that has a newer active one. past_due past the grace period counts as lapsed.
-- Returns the mode written, or null when nothing was written (only incomplete subscriptions, or none).
create function private.recompute_workspace_entitlement(p_workspace uuid, p_grace interval) returns text
language plpgsql security definer set search_path = '' as $$
declare v_mode text; v_plan text;
begin
  select m.mode, m.plan_key into v_mode, v_plan from (
    select case when s.stripe_status = 'past_due' and s.past_due_since is not null and s.past_due_since < now() - p_grace
                then 'lapsed' else private.billing_mode_for(s.stripe_status) end as mode,
           s.plan_key, s.synced_at
      from public.subscriptions s
     where s.workspace_id = p_workspace and s.stripe_status is not null and s.plan_key is not null
  ) m
  where m.mode is not null
  order by (m.mode = 'active') desc, m.synced_at desc nulls last
  limit 1;
  if v_mode is null then return null; end if;
  insert into public.workspace_entitlements (workspace_id, mode, plan_key) values (p_workspace, v_mode, v_plan)
  on conflict (workspace_id) do update set mode = excluded.mode, plan_key = excluded.plan_key;
  return v_mode;
end $$;

-- ── claim ────────────────────────────────────────────────────────────────────────────────
create function workflow.claim_subscription_sync(p_stripe_subscription_id text, p_workspace_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_token uuid := gen_random_uuid(); v_row public.subscriptions;
begin
  if p_stripe_subscription_id is null or p_stripe_subscription_id !~ '^sub_[A-Za-z0-9_]{1,120}$' or p_workspace_id is null then
    raise exception 'invalid subscription claim' using errcode = '22023';
  end if;
  if not exists (select 1 from public.workspaces w where w.id = p_workspace_id) then
    raise exception 'Not found.' using errcode = 'P0002';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_stripe_subscription_id, 0));
  select * into v_row from public.subscriptions where stripe_subscription_id = p_stripe_subscription_id;
  if found and v_row.workspace_id <> p_workspace_id then
    raise exception 'This subscription belongs to another workspace.' using errcode = '22023';
  end if;
  insert into public.subscriptions (workspace_id, stripe_subscription_id, sync_token, sync_started_at)
  values (p_workspace_id, p_stripe_subscription_id, v_token, clock_timestamp())
  on conflict (stripe_subscription_id) do update set sync_token = v_token, sync_started_at = clock_timestamp();
  return v_token;
end $$;

-- ── complete ─────────────────────────────────────────────────────────────────────────────
-- Returns 'applied', 'duplicate' (event id already recorded; nothing written) or 'superseded' (a newer claim exists: the event id
-- is recorded and NO state is written, the newer sync fetches fresher data).
create function workflow.complete_subscription_sync(
  p_event_id text, p_event_type text, p_token uuid, p_stripe_subscription_id text,
  p_stripe_status text, p_price_id text, p_plan_key text, p_billing_interval text,
  p_current_period_end timestamptz, p_trial_end timestamptz, p_cancel_at_period_end boolean
) returns text
language plpgsql security definer set search_path = '' as $$
declare v_row public.subscriptions; v_past_due_since timestamptz; v_mode text;
begin
  if p_event_id is null or p_event_type is null or p_token is null or p_stripe_subscription_id is null then
    raise exception 'invalid subscription sync' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_stripe_subscription_id, 0));
  if exists (select 1 from platform.stripe_events e where e.event_id = p_event_id) then
    return 'duplicate';
  end if;
  select * into v_row from public.subscriptions where stripe_subscription_id = p_stripe_subscription_id for update;
  if not found or v_row.sync_token is distinct from p_token then
    insert into platform.stripe_events (event_id, event_type) values (p_event_id, left(p_event_type, 100));
    return 'superseded';
  end if;
  if p_stripe_status not in ('trialing', 'active', 'past_due', 'unpaid', 'canceled', 'incomplete', 'incomplete_expired', 'paused') then
    raise exception 'unknown subscription status' using errcode = '22023';
  end if;
  v_past_due_since := case
    when p_stripe_status <> 'past_due' then null
    when v_row.stripe_status = 'past_due' and v_row.past_due_since is not null then v_row.past_due_since
    else now() end;
  update public.subscriptions
     set stripe_status = p_stripe_status, plan_key = p_plan_key, billing_interval = p_billing_interval, price_id = p_price_id,
         current_period_end = p_current_period_end, trial_end = p_trial_end,
         cancel_at_period_end = coalesce(p_cancel_at_period_end, false),
         past_due_since = v_past_due_since, synced_at = now()
   where id = v_row.id;
  v_mode := private.recompute_workspace_entitlement(v_row.workspace_id, private.billing_grace_default());
  insert into platform.stripe_events (event_id, event_type) values (p_event_id, left(p_event_type, 100));
  perform audit.write(null, 'system', v_row.workspace_id, null, 'billing.subscription_synced', 'subscription',
    p_stripe_subscription_id, null,
    pg_catalog.jsonb_build_object('stripe_status', p_stripe_status, 'plan_key', p_plan_key, 'interval', p_billing_interval,
      'cancel_at_period_end', coalesce(p_cancel_at_period_end, false), 'entitlement_mode', v_mode),
    pg_catalog.jsonb_build_object('event_id', p_event_id, 'event_type', left(p_event_type, 100)));
  return 'applied';
end $$;

-- ── grace period: unscheduled for now (a scheduled job calls it later, D-127) ───────────
-- Lapses every workspace whose only paying subscriptions are past_due beyond the grace period. Returns how many changed mode.
create function workflow.lapse_overdue_subscriptions(p_grace interval default interval '7 days') returns integer
language plpgsql security definer set search_path = '' as $$
declare r record; v_before text; v_after text; v_changed integer := 0;
begin
  if p_grace is null or p_grace < interval '0' or p_grace > interval '90 days' then
    raise exception 'The grace period must be between 0 and 90 days.' using errcode = '22023';
  end if;
  for r in
    select distinct s.workspace_id from public.subscriptions s
     where s.stripe_status = 'past_due' and s.past_due_since is not null and s.past_due_since < now() - p_grace
  loop
    select we.mode into v_before from public.workspace_entitlements we where we.workspace_id = r.workspace_id;
    v_after := private.recompute_workspace_entitlement(r.workspace_id, p_grace);
    if v_after is distinct from v_before and v_after = 'lapsed' then
      v_changed := v_changed + 1;
      perform audit.write(null, 'system', r.workspace_id, null, 'billing.subscription_lapsed', 'workspace',
        r.workspace_id::text, null, pg_catalog.jsonb_build_object('reason', 'past_due_grace_elapsed'));
    end if;
  end loop;
  return v_changed;
end $$;

-- ── Stripe customer mapping ──────────────────────────────────────────────────────────────
create function workflow.get_stripe_customer(p_workspace_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select c.stripe_customer_id from platform.stripe_customers c where c.workspace_id = p_workspace_id
$$;

-- First writer wins; a second concurrent checkout gets the stored id back (its own Stripe customer is simply unused).
create function workflow.save_stripe_customer(p_workspace_id uuid, p_stripe_customer_id text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_id text;
begin
  if p_stripe_customer_id is null or p_stripe_customer_id !~ '^cus_[A-Za-z0-9_]{1,120}$' then
    raise exception 'invalid customer id' using errcode = '22023';
  end if;
  if not exists (select 1 from public.workspaces w where w.id = p_workspace_id) then
    raise exception 'Not found.' using errcode = 'P0002';
  end if;
  insert into platform.stripe_customers (workspace_id, stripe_customer_id) values (p_workspace_id, p_stripe_customer_id)
  on conflict (workspace_id) do nothing;
  select c.stripe_customer_id into v_id from platform.stripe_customers c where c.workspace_id = p_workspace_id;
  return v_id;
end $$;

create function workflow.stripe_customer_workspace(p_stripe_customer_id text) returns uuid
language sql stable security definer set search_path = '' as $$
  select c.workspace_id from platform.stripe_customers c where c.stripe_customer_id = p_stripe_customer_id
$$;

create function workflow.stripe_event_processed(p_event_id text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from platform.stripe_events e where e.event_id = p_event_id)
$$;

-- ── what the server needs to enforce a plan (read-only) ──────────────────────────────────
-- Seats count active members plus unexpired pending invitations (an invitation reserves a seat). Storage counts every document
-- that is not rejected. Corporations count the active ones.
create function workflow.workspace_billing_usage(p_workspace_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_we public.workspace_entitlements;
begin
  select * into v_we from public.workspace_entitlements we where we.workspace_id = p_workspace_id;
  if not found then raise exception 'Not found.' using errcode = 'P0002'; end if;
  return pg_catalog.jsonb_build_object(
    'mode', v_we.mode, 'plan_key', v_we.plan_key, 'entitlements', v_we.entitlements,
    'corporations', (select count(*) from public.corporations c where c.workspace_id = p_workspace_id and c.status = 'active'),
    'roles', coalesce((
      select pg_catalog.jsonb_agg(x.role::text) from (
        select wm.role from public.workspace_members wm where wm.workspace_id = p_workspace_id and wm.status = 'active'
        union all
        select i.role from public.invitations i where i.workspace_id = p_workspace_id and i.status = 'pending' and i.expires_at > now()
      ) x), '[]'::jsonb),
    'storage_bytes', (select coalesce(sum(d.file_size), 0)::bigint from public.documents d
                       where d.workspace_id = p_workspace_id and d.status <> 'rejected'));
end $$;

grant execute on function
  workflow.claim_subscription_sync(text, uuid),
  workflow.complete_subscription_sync(text, text, uuid, text, text, text, text, text, timestamptz, timestamptz, boolean),
  workflow.lapse_overdue_subscriptions(interval),
  workflow.get_stripe_customer(uuid), workflow.save_stripe_customer(uuid, text),
  workflow.stripe_customer_workspace(text), workflow.stripe_event_processed(text),
  workflow.workspace_billing_usage(uuid)
  to service_role;

do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where ((n.nspname = 'workflow' and p.proname in ('claim_subscription_sync', 'complete_subscription_sync',
              'lapse_overdue_subscriptions', 'get_stripe_customer', 'save_stripe_customer', 'stripe_customer_workspace',
              'stripe_event_processed', 'workspace_billing_usage'))
        or (n.nspname = 'private' and p.proname in ('billing_mode_for', 'billing_grace_default', 'recompute_workspace_entitlement')))
      and pg_get_userbyid(p.proowner) = 'postgres'
  loop
    execute format('alter function %s owner to nl_definer', r.sig);
  end loop;
end $$;
-- The private helpers need no grant: default privileges give no API role EXECUTE, and the owner (nl_definer) runs them.
revoke create on schema private, workflow from nl_definer;
