import type { Metadata } from 'next';
import { GstHst } from './gst-hst';

export const metadata: Metadata = { title: 'GST/HST', robots: { index: false } };

export default function GstHstPage() {
  return <GstHst />;
}
