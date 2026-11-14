import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthCard } from '@/components/layout/auth-card';
import { ResponsibilityNotice } from '@/components/layout/responsibility-notice';
import { loadMe } from '@/server/services/me';
import { createCookieClient } from '@/server/supabase/server-client';
import { OnboardingForm } from './onboarding-form';

export const metadata: Metadata = { title: 'Set up your workspace', robots: { index: false } };

export default async function OnboardingPage() {
  const supabase = await createCookieClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) redirect('/login?next=/onboarding');
  const me = await loadMe(supabase, {
    userId: claims.sub,
    email: typeof claims.email === 'string' ? claims.email : null,
    aal: String(claims.aal ?? 'aal1'),
  });
  const manageable = me.workspaces.find(
    (w) => w.corporationScope === 'all' && (w.role === 'owner' || w.role === 'admin'),
  );
  if (me.corporations.length > 0 || (me.workspaces.length > 0 && !manageable))
    redirect('/dashboard');
  return (
    <AuthCard
      title={manageable ? 'Add your corporation' : 'Set up your workspace'}
      description={
        manageable
          ? `Your workspace “${manageable.name}” has no corporation yet.`
          : 'A workspace holds your team. Each corporation you manage lives inside it, with its own records.'
      }
      footer={<ResponsibilityNotice className="max-w-md text-center" />}
    >
      <OnboardingForm existingWorkspaceId={manageable?.id ?? null} />
    </AuthCard>
  );
}
