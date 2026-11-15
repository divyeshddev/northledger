import type { Metadata } from 'next';
import { CorporationSettings } from './corporation-settings';

export const metadata: Metadata = { title: 'Corporation settings', robots: { index: false } };

export default function CorporationSettingsPage() {
  return <CorporationSettings />;
}
