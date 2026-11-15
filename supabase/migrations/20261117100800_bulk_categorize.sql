-- Phase 4: bulk categorization of DRAFT expenses.
-- A posted expense is frozen (its ledger lines name the old account), so only drafts can be moved. A draft's stored
-- figures were computed with its category's meal flag (meals: ITC cap and review flag), so a draft is moved only to a
-- category with the SAME meal flag; anything else is skipped with a plain reason and nothing about it changes.
-- One transaction, row locks, audit entry. The API shows a confirmation step before it calls this.

grant create on schema workflow to nl_workflow;

create function workflow.bulk_categorize_expenses(p_actor_user_id uuid, p_corporation_id uuid, p_category_id uuid, p_expense_ids uuid[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_ws uuid; v_cat public.expense_categories; v_e record; v_updated uuid[] := '{}'; v_skipped jsonb := '[]'::jsonb; v_old_meal boolean;
begin
  select g.workspace_id into v_ws from private.workflow_gate(p_actor_user_id, p_corporation_id, 'expense.write') g;
  if p_expense_ids is null or cardinality(p_expense_ids) = 0 or cardinality(p_expense_ids) > 200 then
    raise exception 'Choose between 1 and 200 expenses.' using errcode = '22023';
  end if;
  select * into v_cat from public.expense_categories c where c.corporation_id = p_corporation_id and c.id = p_category_id;
  if not found or v_cat.status <> 'active' then
    raise exception 'Choose an active category.' using errcode = '22023';
  end if;
  for v_e in
    select x.id, x.status, x.category_id from public.expenses x
     where x.corporation_id = p_corporation_id and x.id = any (p_expense_ids) order by x.id for update
  loop
    if v_e.status <> 'draft' then
      v_skipped := v_skipped || pg_catalog.jsonb_build_object('id', v_e.id, 'reason', 'Already posted; a posted expense cannot be moved. Void it and enter it again if it is wrong.');
      continue;
    end if;
    select k.is_meal into v_old_meal from public.expense_categories k where k.corporation_id = p_corporation_id and k.id = v_e.category_id;
    if coalesce(v_old_meal, false) <> v_cat.is_meal then
      v_skipped := v_skipped || pg_catalog.jsonb_build_object('id', v_e.id, 'reason', 'Meals and non-meals are taxed differently; open the expense and change its category there.');
      continue;
    end if;
    if v_e.category_id = p_category_id then continue; end if;
    update public.expenses set category_id = p_category_id, updated_at = now() where corporation_id = p_corporation_id and id = v_e.id;
    v_updated := v_updated || v_e.id;
  end loop;
  -- ids that do not exist in this corporation are reported, never guessed at
  select v_skipped || coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', i, 'reason', 'Not found.')), '[]'::jsonb) into v_skipped
    from unnest(p_expense_ids) i
   where not exists (select 1 from public.expenses x where x.corporation_id = p_corporation_id and x.id = i);
  perform audit.write(p_actor_user_id, 'user', v_ws, p_corporation_id, 'expense.bulk_categorized', 'expense_category', p_category_id::text,
    null, pg_catalog.jsonb_build_object('updated', cardinality(v_updated), 'requested', cardinality(p_expense_ids)));
  return pg_catalog.jsonb_build_object('updated', to_jsonb(v_updated), 'skipped', v_skipped);
end $$;

grant execute on function workflow.bulk_categorize_expenses(uuid, uuid, uuid, uuid[]) to service_role;
do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where pg_get_userbyid(p.proowner) = 'postgres' and n.nspname = 'workflow' and p.proname = 'bulk_categorize_expenses'
  loop execute format('alter function %s owner to nl_workflow', r.sig); end loop;
end $$;
revoke create on schema workflow from nl_workflow;
