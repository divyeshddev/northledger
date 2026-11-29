/** Every route that exists. Add new pages here so accessibility and screenshots cover them. */
export const publicRoutes = [
  '/',
  '/features',
  '/pricing',
  '/about',
  '/contact',
  '/privacy',
  '/terms',
  '/login',
  '/register',
  '/forgot-password',
  '/dev/components',
] as const;

/** Pages behind sign-in. Run with the saved "owner" session (global-setup.ts). */
export const appRoutes = [
  '/dashboard',
  '/clients',
  '/contracts',
  '/time',
  '/suppliers',
  '/tasks',
  '/documents',
  '/payroll',
  '/dividends',
  '/gst-hst',
  '/year-end',
  '/reports',
  '/setup',
  '/settings/corporation',
  '/settings/export',
  '/settings/billing',
  '/settings/shareholders',
  '/settings/bank-accounts',
  '/settings/opening-balances',
  '/settings/team',
  '/settings/import',
  '/settings/security',
  '/settings/support-access',
  '/settings/close-workspace',
  '/settings/delete-workspace',
] as const;
/** The onboarding page needs a user with no workspace: the saved "fresh" session. */
export const onboardingRoutes = ['/onboarding'] as const;

export const routes = [...publicRoutes, ...appRoutes, ...onboardingRoutes] as const;

export const ownerState = new URL('./.auth/owner.json', import.meta.url).pathname;
export const freshState = new URL('./.auth/fresh.json', import.meta.url).pathname;
export const stateFor = (route: string) =>
  (onboardingRoutes as readonly string[]).includes(route)
    ? freshState
    : (appRoutes as readonly string[]).includes(route)
      ? ownerState
      : undefined;

export const themes = ['light', 'dark'] as const;
export const viewports = [
  { name: 'mobile', width: 375, height: 812 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'desktop', width: 1280, height: 900 },
] as const;
