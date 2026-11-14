/** Every route that exists. Add new pages here so accessibility and screenshots cover them. */
export const routes = [
  '/',
  '/features',
  '/pricing',
  '/about',
  '/contact',
  '/privacy',
  '/terms',
  '/login',
  '/register',
  '/dashboard',
  '/dev/components',
] as const;

export const themes = ['light', 'dark'] as const;
export const viewports = [
  { name: 'mobile', width: 375, height: 812 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'desktop', width: 1280, height: 900 },
] as const;
