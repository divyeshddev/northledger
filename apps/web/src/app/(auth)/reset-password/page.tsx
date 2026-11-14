import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthCard } from '@/components/layout/auth-card';
import { createCookieClient } from '@/server/supabase/server-client';
import { ResetPasswordForm } from './reset-password-form';

export const metadata: Metadata = { title: 'Choose a new password', robots: { index: false } };

export default async function ResetPasswordPage() {
  // Reachable only with the short-lived session created by the emailed link.
  const supabase = await createCookieClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) redirect('/login?error=link');
  return (
    <AuthCard
      title="Choose a new password"
      description="You will be logged in with the new password."
      footer={null}
    >
      <ResetPasswordForm />
    </AuthCard>
  );
}
