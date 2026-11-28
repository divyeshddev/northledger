import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import './globals.css';
import { Toaster } from '@/components/ui/toaster';
import { themeInitScript } from '@/components/layout/theme';
import { PwaProvider } from '@/components/pwa/pwa-provider';
import { brand } from '@/lib/brand';

export const metadata: Metadata = {
  metadataBase: new URL(brand.siteUrl),
  title: {
    default: `${brand.name} — financial management for Canadian incorporated contractors`,
    template: `%s · ${brand.name}`,
  },
  description: brand.description,
  applicationName: brand.name,
  icons: { apple: '/icons/apple-touch-icon.png' },
  appleWebApp: { capable: true, title: brand.name, statusBarStyle: 'black-translucent' },
  openGraph: { siteName: brand.name, type: 'website', locale: 'en_CA' },
};

export const viewport: Viewport = {
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F7F3EA' },
    { media: '(prefers-color-scheme: dark)', color: '#0A121C' },
  ],
};

// Reading the per-request nonce makes every page dynamically rendered, which a nonce-based CSP requires.
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html lang="en-CA" suppressHydrationWarning>
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>
        {children}
        <Toaster />
        <PwaProvider />
      </body>
    </html>
  );
}
