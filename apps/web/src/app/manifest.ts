import type { MetadataRoute } from 'next';
import { brand } from '@/lib/brand';

/** Web app manifest (served at /manifest.webmanifest). Installable PWA: standalone window, brand colours from the tokens. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: brand.name,
    short_name: brand.name,
    description: brand.description,
    id: '/',
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    lang: 'en-CA',
    background_color: '#0A121C',
    theme_color: '#0A121C',
    categories: ['business', 'finance', 'productivity'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      {
        src: '/icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
    shortcuts: [
      {
        name: 'Add expense',
        url: '/expenses?new=1',
        description: 'Record an expense with a receipt',
      },
      { name: 'Add time', url: '/time?new=1', description: 'Log time against a contract' },
      { name: 'Add trip', url: '/mileage?new=1', description: 'Log a business trip' },
    ],
  };
}
