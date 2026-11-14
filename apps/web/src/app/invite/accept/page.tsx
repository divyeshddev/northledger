import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { AuthCard } from '@/components/layout/auth-card';
import { safeNextPath } from '@/lib/safe-redirect';
import { createCookieClient } from '@/server/supabase/server-client';
import { AcceptInvitation } from './accept-invitation';

export const metadata: Metadata = { title: 'Accept invitation', robots: { index: false } };

export default async function AcceptInvitationPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  const supabase = await createCookieClient();
  const { data } = await supabase.auth.getClaims();
  const email = typeof data?.claims?.email === 'string' ? data.claims.email : null;
  if (!data?.claims?.sub)
    redirect(
      `/login?next=${encodeURIComponent(safeNextPath(`/invite/accept?token=${encodeURIComponent(token ?? '')}`))}`,
    );
  return (
    <AuthCard
      title="Accept your invitation"
      description="Join the workspace you were invited to."
      footer={null}
    >
      <Suspense>
        <AcceptInvitation email={email} />
      </Suspense>
    </AuthCard>
  );
}
