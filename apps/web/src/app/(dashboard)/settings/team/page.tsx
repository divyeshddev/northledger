import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { roleHas } from '@northledger/domain/permissions';
import { loadMe } from '@/server/services/me';
import { createCookieClient } from '@/server/supabase/server-client';
import { TeamManager } from './team-manager';

export const metadata: Metadata = { title: 'Team', robots: { index: false } };

export default async function TeamPage() {
  const supabase = await createCookieClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) redirect('/login');
  const me = await loadMe(supabase, { userId: claims.sub, email: null, aal: 'aal1' });
  // Only all-corporation Owners and Admins manage the team (RLS-POLICIES §3); everyone else is sent back.
  if (!me.workspaces.some((w) => w.corporationScope === 'all' && roleHas(w.role, 'member.read')))
    redirect('/dashboard');
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="t-page-title">Team</h1>
        <p className="text-sm text-muted-foreground">
          Who can use this workspace, and what each person can do.
        </p>
      </div>
      <TeamManager />
    </div>
  );
}
