import type { Metadata } from 'next';
import { SecuritySettings } from './security-settings';

export const metadata: Metadata = { title: 'Security', robots: { index: false } };

export default function SecurityPage() {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="t-page-title">Security</h1>
        <p className="text-sm text-muted-foreground">
          Protect your account with an authenticator app.
        </p>
      </div>
      <SecuritySettings />
    </div>
  );
}
