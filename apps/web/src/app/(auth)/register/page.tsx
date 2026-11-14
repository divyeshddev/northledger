import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthCard } from '@/components/layout/auth-card';
import { RegisterForm } from './register-form';

export const metadata: Metadata = { title: 'Create account', robots: { index: false } };

export default function RegisterPage() {
  return (
    <AuthCard
      title="Create your account"
      description="Accounts are not open yet. This screen shows how registration will look."
      footer={
        <>
          Already registered?{' '}
          <Link
            href="/login"
            className="text-foreground underline underline-offset-4 hover:no-underline"
          >
            Log in
          </Link>
        </>
      }
    >
      <RegisterForm />
    </AuthCard>
  );
}
