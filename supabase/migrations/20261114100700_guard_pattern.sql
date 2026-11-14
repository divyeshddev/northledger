-- Phase 2a / 8 of 8: the Data API guard pattern (Fable R1 C1, R2 H2; RLS-POLICIES §1.4; DECISIONS D-29).
--
-- The publishable key ships in every client, so any member can call /rest/v1 with their own JWT. Financial source
-- tables therefore accept DRAFTS ONLY through the Data API, and workflow-only tables accept nothing. No such table
-- exists yet (invoices, payments and the rest arrive in Phase 3 and later); this migration provides the tested
-- mechanism so that each of those migrations applies it in one line:
--
--   create trigger <table>_guard before insert or update on <table>
--     for each row execute function private.guard_financial_transition('invoice_number', 'issued_at');
--
-- and tags the table in ref.table_classes ('draftable' or 'workflow_only'). Guard identity is `current_user`, not a
-- settable flag: legitimate changes run inside functions owned by the dedicated role nl_workflow (spike 3 proved
-- that a trigger fired inside such a function sees current_user = nl_workflow, and that a function owned by
-- nl_definer or called by authenticated does not).

grant create on schema private to nl_definer;

create function private.guard_financial_transition() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_new jsonb := to_jsonb(new);
  v_col text;
begin
  if current_user = 'nl_workflow' then
    return new;
  end if;
  if tg_op = 'UPDATE' and to_jsonb(old) ->> 'status' is distinct from 'draft' then
    raise exception '% is not a draft and cannot be changed outside its workflow', tg_table_name using errcode = '42501';
  end if;
  if v_new ->> 'status' is distinct from 'draft' then
    raise exception '% can only be saved as a draft here', tg_table_name using errcode = '42501';
  end if;
  foreach v_col in array tg_argv loop
    if v_new ->> v_col is not null then
      raise exception '% cannot be set outside its workflow', v_col using errcode = '42501';
    end if;
  end loop;
  return new;
end $$;

-- Companion for tables whose rows may never be written by a user session at all.
create function private.guard_workflow_only() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user = 'nl_workflow' then
    return coalesce(new, old);
  end if;
  raise exception '% can only be changed by its workflow', tg_table_name using errcode = '42501';
end $$;

revoke create on schema private from nl_definer;
