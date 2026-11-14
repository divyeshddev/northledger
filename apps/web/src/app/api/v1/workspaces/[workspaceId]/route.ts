import { updateWorkspaceSchema } from '@northledger/validation';
import { dbCall } from '@/server/api/db';
import { withWorkspace } from '@/server/api/guards';
import { json } from '@/server/api/respond';
import { parseJson } from '@/server/api/validate';

export const PATCH = withWorkspace({}, async (request, ctx) => {
  const body = await parseJson(request, updateWorkspaceSchema);
  // rename and display settings are separate capabilities; the database checks each one
  await dbCall(
    ctx.supabase.rpc('update_workspace', {
      p_workspace_id: ctx.workspaceId,
      p_name: body.name,
      p_settings: body.settings as never,
    }),
  );
  return json({ ok: true });
});
