import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SetupWizard } from './setup-wizard';

export const metadata: Metadata = { title: 'Set up your corporation', robots: { index: false } };

export default function SetupPage() {
  return (
    <Suspense>
      <SetupWizard />
    </Suspense>
  );
}
