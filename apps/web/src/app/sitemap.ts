import type { MetadataRoute } from 'next';
import { brand } from '@/lib/brand';

const paths = ['', '/features', '/pricing', '/about', '/contact'];

export default function sitemap(): MetadataRoute.Sitemap {
  return paths.map((p) => ({ url: `${brand.siteUrl}${p}` }));
}
