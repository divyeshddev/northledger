import { notFound, redirect } from 'next/navigation';
import { workflow } from '@/server/services/workflows';
import { createCookieClient } from '@/server/supabase/server-client';

/**
 * Platform administration. Separate from every tenant role: access needs a platform_staff row (checked in the database) and
 * a session that passed MFA. Anyone else gets a plain 404 and never learns the area exists.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createCookieClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) redirect('/login');
  if (claims.aal !== 'aal2') notFound();
  try {
    await workflow('staff_identity', { p_user_id: claims.sub });
  } catch {
    notFound();
  }
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-8">
      <header className="flex flex-col gap-1">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">
          NorthLedger platform
        </p>
        <nav aria-label="Admin" className="flex gap-4 text-sm">
          <a href="/admin" className="underline underline-offset-4">
            Tenants
          </a>
        </nav>
      </header>
      <main id="main">{children}</main>
    </div>
  );
}
