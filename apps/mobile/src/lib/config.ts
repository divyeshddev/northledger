/** Public build-time settings only (EXPO_PUBLIC_*). The app never holds a secret key. */
export const config = {
  apiUrl: process.env.EXPO_PUBLIC_API_URL ?? '',
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? '',
  supabasePublishableKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '',
};
export const configured = Boolean(
  config.apiUrl && config.supabaseUrl && config.supabasePublishableKey,
);
