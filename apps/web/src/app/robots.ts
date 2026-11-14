import type { MetadataRoute } from 'next';
import { brand } from '@/lib/brand';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/dashboard', '/dev', '/api'] },
    sitemap: `${brand.siteUrl}/sitemap.xml`,
  };
}
