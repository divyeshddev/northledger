import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { roleHas } from '@northledger/domain/permissions';
import { AppShell } from '@/components/layout/app-shell';
import { buildAppNavigation } from '@/lib/navigation';
import { loadMe } from '@/server/services/me';
import { createCookieClient } from '@/server/supabase/server-client';
import { AppContextProvider } from './app-context';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  // proxy.ts already redirects signed-out visitors; this re-verifies (a proxy is not a security boundary).
  const supabase = await createCookieClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) redirect('/login');
  const me = await loadMe(supabase, {
    userId: claims.sub,
    email: typeof claims.email === 'string' ? claims.email : null,
    aal: typeof claims.aal === 'string' ? claims.aal : 'aal1',
  });

  const canCreate = me.workspaces.some(
    (w) => w.corporationScope === 'all' && (w.role === 'owner' || w.role === 'admin'),
  );
  if (me.workspaces.length === 0 || (me.corporations.length === 0 && canCreate))
    redirect('/onboarding');

  const wsName = new Map(me.workspaces.map((w) => [w.id, w.name]));
  // The cookie is only a preference: an id that is not in the caller's own list is ignored.
  const wanted = decodeURIComponent((await cookies()).get('nl-corporation')?.value ?? '');
  const selected = me.corporations.find((c) => c.id === wanted) ?? me.corporations[0] ?? null;
  const selectedWorkspace =
    me.workspaces.find((w) => w.id === selected?.workspaceId) ?? me.workspaces[0]!;
  const canManageTeam = me.workspaces.some(
    (w) => w.corporationScope === 'all' && roleHas(w.role, 'member.read'),
  );
  const canManageBilling = me.workspaces.some((w) => roleHas(w.role, 'billing.manage'));
  const role = selected?.role;

  return (
    <AppShell
      navigation={buildAppNavigation({
        canManageTeam,
        canExport: !!role && roleHas(role, 'export.create'),
        canManageBilling,
        canRunSetup: !!role && roleHas(role, 'corporation.operational_settings'),
        canReadShareholders: !!role && roleHas(role, 'shareholder.read'),
        canReadBankAccounts: !!role && roleHas(role, 'bank_account.read'),
        canReadOpeningBalances: !!role && roleHas(role, 'report.read'),
        canReadShareholderLoan: !!role && roleHas(role, 'shareholder_loan.read'),
        canReadMileage: !!role && roleHas(role, 'mileage.read'),
        canAdjust: !!role && roleHas(role, 'journal.adjust'),
        canReadAccounting: !!role && roleHas(role, 'report.read'),
        canReadPayroll: !!role && roleHas(role, 'payroll.read'),
        canReadDividends: !!role && roleHas(role, 'dividend.read'),
        canReadGst: !!role && roleHas(role, 'gst.read'),
        canReadReports: !!role && roleHas(role, 'report.read'),
        canSeeSupportAccess: me.workspaces.some((w) => roleHas(w.role, 'audit.read_workspace')),
        canCloseWorkspace: me.workspaces.some((w) => roleHas(w.role, 'workspace.close')),
        canImport: !!role && roleHas(role, 'client.write'),
      })}
      corporations={me.corporations.map((c) => ({
        id: c.id,
        label: c.operatingName ?? c.legalName,
        // the workspace is named only when the person belongs to more than one
        workspaceName: me.workspaces.length > 1 ? (wsName.get(c.workspaceId) ?? '') : '',
      }))}
      selectedCorporationId={selected?.id ?? null}
      userLabel={me.user.fullName || me.user.email || 'Signed in'}
    >
      <AppContextProvider
        value={{
          me,
          selectedCorporationId: selected?.id ?? null,
          selectedWorkspaceId: selectedWorkspace.id,
        }}
      >
        {children}
      </AppContextProvider>
    </AppShell>
  );
}
