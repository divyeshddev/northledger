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
        url: '/expenses',
        description: 'Open expenses to record one with a receipt',
      },
      { name: 'Add time', url: '/time', description: 'Open the time sheet' },
      { name: 'Add trip', url: '/mileage', description: 'Open mileage to log a trip' },
    ],
  };
}
