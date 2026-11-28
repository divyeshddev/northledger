-- Phase 7 / tasks (spec Part 17): tasks and reminders.
--
-- A task belongs to one corporation, may be assigned to a member of that corporation, and may link to a client and a contract
-- of the same corporation (composite foreign keys, CLAUDE.md §7). Tasks are never hard-deleted: a task is cancelled or done.
-- `source` and `source_key` are written only by the scheduler (workflow role, later migration); a person cannot set them, and
-- the unique `source_key` is what makes a scheduled job idempotent (one task per corporation per key).

grant create on schema private, public to nl_definer;

create table public.tasks (
  id                 uuid primary key default gen_random_uuid(),
  workspace_id       uuid not null,
  corporation_id     uuid not null,
  title              text not null check (char_length(title) between 1 and 200),
  description        text check (description is null or char_length(description) <= 4000),
  task_type          text not null default 'general' check (task_type in (
    'general', 'invoice_follow_up', 'contract_renewal', 'client_meeting', 'gst_hst_deadline', 'payroll_remittance',
    'corporate_filing', 'insurance_renewal', 'accountant_meeting', 'document_request')),
  assigned_to        uuid,
  due_date           date,
  priority           text not null default 'normal' check (priority in ('low', 'normal', 'high')),
  status             text not null default 'open' check (status in ('open', 'in_progress', 'done', 'cancelled')),
  client_id          uuid,
  contract_id        uuid,
  -- reminder configuration: remind this many days before the due date (0 = on the day); null = no reminder
  remind_days_before smallint check (remind_days_before between 0 and 365),
  reminded_for_date  date,
  completed_at       timestamptz,
  source             text not null default 'manual' check (source in ('manual', 'system')),
  source_key         text check (source_key is null or char_length(source_key) between 1 and 200),
  created_by         uuid references auth.users (id) on delete set null,
  updated_by         uuid references auth.users (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  foreign key (workspace_id, corporation_id) references public.corporations (workspace_id, id),
  foreign key (corporation_id, client_id) references public.clients (corporation_id, id),
  foreign key (corporation_id, contract_id) references public.contracts (corporation_id, id),
  -- the assignee must be a member of this corporation; removing the member clears the assignment, not the task
  foreign key (corporation_id, assigned_to) references public.corporation_members (corporation_id, user_id)
    on delete set null (assigned_to),
  unique (corporation_id, id),
  check (remind_days_before is null or due_date is not null),
  check (source = 'system' or source_key is null)
);
create unique index tasks_source_key_idx on public.tasks (corporation_id, source_key) where source_key is not null;
create index tasks_agenda_idx on public.tasks (corporation_id, status, due_date);
create index tasks_assignee_idx on public.tasks (corporation_id, assigned_to, status) where assigned_to is not null;

-- completed_at follows status (set once when a task becomes done, cleared when it is reopened).
-- SECURITY INVOKER; reads nothing.
create function private.tasks_rules() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'done' then
    new.completed_at := case when tg_op = 'UPDATE' and old.status = 'done' then old.completed_at else now() end;
  else
    new.completed_at := null;
  end if;
  -- a changed due date or reminder setting is reminded again
  if tg_op = 'UPDATE' and (new.due_date is distinct from old.due_date
                           or new.remind_days_before is distinct from old.remind_days_before) then
    new.reminded_for_date := null;
  end if;
  return new;
end $$;

grant select on public.tasks to authenticated;
grant insert (corporation_id, title, description, task_type, assigned_to, due_date, priority, status, client_id, contract_id,
              remind_days_before),
      update (title, description, task_type, assigned_to, due_date, priority, status, client_id, contract_id,
              remind_days_before)
  on public.tasks to authenticated;

alter table public.tasks enable row level security;
alter table public.tasks force row level security;
create policy tasks_select on public.tasks for select to authenticated
  using (corporation_id = any (((select private.corporations_with('task.read')))::uuid[]));
create policy tasks_insert on public.tasks for insert to authenticated
  with check (corporation_id = any (((select private.corporations_with('task.write')))::uuid[]));
create policy tasks_update on public.tasks for update to authenticated
  using (corporation_id = any (((select private.corporations_with('task.write')))::uuid[]))
  with check (corporation_id = any (((select private.corporations_with('task.write')))::uuid[]));

grant execute on function private.tasks_rules() to postgres;

create trigger tasks_a_set_workspace before insert on public.tasks
  for each row execute function private.set_workspace_from_corporation();
create trigger tasks_b_guard_tenant before update on public.tasks
  for each row execute function private.reject_tenant_column_change();
create trigger tasks_c_stamp before insert or update on public.tasks
  for each row execute function private.stamp_actor();
create trigger tasks_d_rules before insert or update on public.tasks
  for each row execute function private.tasks_rules();
create trigger tasks_z_audit after insert or update or delete on public.tasks
  for each row execute function private.audit_row('task');

insert into ref.table_classes (table_name, class) values ('public.tasks', 'tenant_business');

revoke create on schema private, public from nl_definer;
