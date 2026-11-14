import { createWorkspaceSchema } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withUser } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { parseJson } from '@/server/api/validate';

export const GET = withUser({}, async (_request, ctx) => {
  const rows = await dbCall(
    ctx.supabase
      .from('workspace_members')
      .select('role, corporation_scope, workspaces(id, name, slug, status)')
      .eq('user_id', ctx.userId)
      .eq('status', 'active'),
  );
  return json({
    items: rows.flatMap((m) =>
      m.workspaces
        ? [{ ...m.workspaces, role: m.role, corporationScope: m.corporation_scope }]
        : [],
    ),
  });
});

export const POST = withUser({}, async (request, ctx) => {
  const body = await parseJson(request, createWorkspaceSchema);
  const id = await dbCall(ctx.supabase.rpc('create_workspace', { p_name: body.name }));
  return json({ id }, { status: 201 });
});
