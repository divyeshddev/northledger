import { withUser } from '@/server/api/guards';
import { dbCall } from '@/server/api/db';
import { json } from '@/server/api/respond';

/** The caller's identity and every workspace and corporation they may act in (the app's switcher reads this). */
export const GET = withUser({}, async (_request, ctx) => {
  const [members, corporations, profile] = await Promise.all([
    dbCall(
      ctx.supabase
        .from('workspace_members')
        .select('role, corporation_scope, workspaces(id, name, slug, status)')
        .eq('user_id', ctx.userId)
        .eq('status', 'active'),
    ),
    dbCall(
      ctx.supabase
        .from('corporation_members')
        .select('role, corporations(id, workspace_id, legal_name, operating_name, status)')
        .eq('user_id', ctx.userId),
    ),
    dbCall(
      ctx.supabase
        .from('profiles')
        .select('full_name, timezone, locale')
        .eq('id', ctx.userId)
        .maybeSingle(),
    ),
  ]);
  return json({
    user: {
      id: ctx.userId,
      email: ctx.email,
      fullName: profile?.full_name ?? '',
      timezone: profile?.timezone,
      locale: profile?.locale,
      aal: ctx.aal,
    },
    workspaces: members.flatMap((m) =>
      m.workspaces
        ? [
            {
              id: m.workspaces.id,
              name: m.workspaces.name,
              slug: m.workspaces.slug,
              status: m.workspaces.status,
              role: m.role,
              corporationScope: m.corporation_scope,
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
              role: c.role,
            },
          ]
        : [],
    ),
  });
});
