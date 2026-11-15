import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../supabase/database.types';
import { dbCall } from './db';
import { DOCUMENT_COLUMNS } from './resources';
import { toApi } from './rows';

type Client = SupabaseClient<Database>;

/** Documents linked to a client or a contract, newest link first. RLS hides documents the caller may not read. */
export async function linkedDocuments(
  supabase: Client,
  corporationId: string,
  kind: 'client' | 'contract',
  parentId: string,
) {
  const base =
    kind === 'client'
      ? supabase
          .from('client_documents')
          .select(`id, created_at, document:documents(${DOCUMENT_COLUMNS})`)
          .eq('client_id', parentId)
      : supabase
          .from('contract_documents')
          .select(`id, created_at, document:documents(${DOCUMENT_COLUMNS})`)
          .eq('contract_id', parentId);
  const rows = await dbCall(
    base.eq('corporation_id', corporationId).order('created_at', { ascending: false }).limit(200),
  );
  return (
    rows as unknown as {
      id: string;
      created_at: string;
      document: Record<string, unknown> | null;
    }[]
  )
    .filter((r) => r.document)
    .map((r) => ({ linkId: r.id, linkedAt: r.created_at, ...toApi(r.document!) }));
}

const ENTITY_LABEL: Record<string, string> = {
  client: 'client',
  client_contact: 'contact',
  contract: 'contract',
  contract_document: 'contract document',
  client_document: 'client document',
  time_entry: 'time entry',
  document: 'document',
};
const VERB: Record<string, string> = {
  created: 'added',
  updated: 'changed',
  deleted: 'removed',
  upload_started: 'upload started',
  uploaded: 'uploaded',
};

export interface ActivityItem {
  id: number;
  createdAt: string;
  action: string;
  summary: string;
  actorName: string | null;
  changes: { field: string; before: unknown; after: unknown }[];
}

/**
 * Activity of a client or contract from the audit log (parent ids travel in the audit metadata). Visible to holders of
 * `audit.read` only: the route's capability, not a UI choice.
 */
export async function activityFor(
  supabase: Client,
  corporationId: string,
  key: 'client_id' | 'contract_id',
  parentId: string,
  before: string | undefined,
  limit: number,
) {
  // lower bound lets Postgres prune the monthly audit partitions; the cursor is the only upper bound
  const windowStart = new Date(
    Date.parse(before ?? new Date().toISOString()) - 400 * 86400_000,
  ).toISOString();
  let query = supabase
    .from('audit_log_view')
    .select('id, actor_user_id, actor_kind, action, entity_type, before, after, created_at')
    .eq('corporation_id', corporationId)
    .eq(`metadata->>${key}`, parentId)
    .gte('created_at', windowStart);
  if (before) query = query.lt('created_at', before);
  const rows = await dbCall(query.order('created_at', { ascending: false }).limit(limit));
  const actorIds = [...new Set(rows.map((r) => r.actor_user_id).filter((x): x is string => !!x))];
  const names = new Map<string, string>();
  if (actorIds.length > 0) {
    const people = await dbCall(
      supabase.from('profiles').select('id, full_name').in('id', actorIds),
    );
    for (const p of people) if (p.full_name) names.set(p.id, p.full_name);
  }
  const items: ActivityItem[] = rows.map((r) => {
    const [entity, verb = ''] = r.action.split('.');
    const b = (r.before ?? {}) as Record<string, unknown>;
    const a = (r.after ?? {}) as Record<string, unknown>;
    const fields = [...new Set([...Object.keys(b), ...Object.keys(a)])];
    return {
      id: r.id as number,
      createdAt: r.created_at as string,
      action: r.action,
      summary: `${(ENTITY_LABEL[r.entity_type] ?? entity ?? r.entity_type).replace(/^./, (c) => c.toUpperCase())} ${VERB[verb] ?? verb}`,
      actorName: r.actor_user_id ? (names.get(r.actor_user_id) ?? 'A team member') : 'System',
      changes: fields.map((field) => ({
        field,
        before: b[field] ?? null,
        after: a[field] ?? null,
      })),
    };
  });
  return { items, next: rows.length === limit ? rows[rows.length - 1]!.created_at : null };
}
