import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Gallery } from './gallery';

export const metadata: Metadata = {
  title: 'Component gallery (development only)',
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

/** Development tool: every component in every state, for screenshots and accessibility checks. Not part of the product. */
export default function ComponentsPage() {
  if (process.env.NODE_ENV === 'production' && process.env.ENABLE_DEV_GALLERY !== '1') notFound();
  return <Gallery />;
}
