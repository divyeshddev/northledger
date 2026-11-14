import { stackEnv } from './env';

export default async function setup() {
  const env = stackEnv();
  try {
    const res = await fetch(`${env.apiUrl}/auth/v1/health`, {
      headers: { apikey: env.publishableKey },
    });
    if (!res.ok) throw new Error(`auth health returned ${res.status}`);
  } catch (e) {
    throw new Error(
      `The local Supabase stack is not reachable at ${env.apiUrl}. Start it with "pnpm exec supabase start" ` +
        `(${e instanceof Error ? e.message : String(e)}).`,
    );
  }
}
