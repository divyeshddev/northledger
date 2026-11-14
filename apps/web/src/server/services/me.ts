import type { SupabaseClient } from '@supabase/supabase-js';
import type { MemberRole } from '@northledger/domain/permissions';
import type { Database } from '../supabase/database.types';
import { dbCall } from '../api/db';

export interface MeWorkspace {
  id: string;
  name: string;
  slug: string;
  status: string;
  role: MemberRole;
  corporationScope: 'all' | 'selected';
}
export interface MeCorporation {
  id: string;
  workspaceId: string;
  legalName: string;
  operatingName: string | null;
  status: string;
  role: MemberRole;
}
export interface Me {
  user: {
    id: string;
    email: string | null;
    fullName: string;
    timezone: string | undefined;
    locale: string | undefined;
    aal: string;
  };
  workspaces: MeWorkspace[];
  corporations: MeCorporation[];
}

/**
 * The caller's identity and everything they may act in. Used by GET /api/v1/me and by the app shell (Server Components
 * call the same service layer; they hold no logic of their own, CLAUDE.md §7).
 */
export async function loadMe(
  supabase: SupabaseClient<Database>,
  caller: { userId: string; email: string | null; aal: string },
): Promise<Me> {
  const [members, corporations, profile] = await Promise.all([
    dbCall(
      supabase
        .from('workspace_members')
        .select('role, corporation_scope, workspaces(id, name, slug, status)')
        .eq('user_id', caller.userId)
        .eq('status', 'active'),
    ),
    dbCall(
      supabase
        .from('corporation_members')
        .select('role, corporations(id, workspace_id, legal_name, operating_name, status)')
        .eq('user_id', caller.userId),
    ),
    dbCall(
      supabase
        .from('profiles')
        .select('full_name, timezone, locale')
        .eq('id', caller.userId)
        .maybeSingle(),
    ),
  ]);
  return {
    user: {
      id: caller.userId,
      email: caller.email,
      fullName: profile?.full_name ?? '',
      timezone: profile?.timezone,
      locale: profile?.locale,
      aal: caller.aal,
    },
    workspaces: members.flatMap((m) =>
      m.workspaces
        ? [
            {
              id: m.workspaces.id,
              name: m.workspaces.name,
              slug: m.workspaces.slug,
              status: m.workspaces.status,
              role: m.role as MemberRole,
              corporationScope: m.corporation_scope as 'all' | 'selected',
            },
          ]
        : [],
    ),
    corporations: corporations.flatMap((c) =>
      c.corporations
        ? [
            {
              id: c.corporations.id,
              workspaceId: c.corporations.workspace_id,
              legalName: c.corporations.legal_name,
              operatingName: c.corporations.operating_name,
              status: c.corporations.status,
              role: c.role as MemberRole,
            },
          ]
        : [],
    ),
  };
}
