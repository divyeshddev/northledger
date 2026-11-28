import 'server-only';
import { stripeGateway } from '../billing/gateway';
import { removeStoredFiles } from './documents';
import { workflow } from './workflows';

/**
 * Workspace deletion, the parts that live outside the database (Stripe and file storage). The database owns the rules and the
 * order of states (supabase/migrations/20261220100000_workspace_deletion.sql); this module only does what SQL cannot.
 */
export interface BillingGateway {
  setCancelAtPeriodEnd(id: string, cancel: boolean): Promise<void>;
  cancelSubscription(id: string): Promise<void>;
}
type Workflow = <T>(fn: string, args: Record<string, unknown>) => Promise<T>;

const stripeConfigured = () => !!process.env.STRIPE_SECRET_KEY;

/**
 * Stops (or resumes) renewal of every live subscription of the workspace. Never throws: the deletion request is already
 * recorded, so a Stripe problem is reported to the owner ('failed') instead of undoing it. 'skipped' = billing not configured
 * or no subscription.
 */
export async function setRenewal(
  workspaceId: string,
  renew: boolean,
  deps: { gateway?: BillingGateway; call?: Workflow } = {},
): Promise<'ok' | 'skipped' | 'failed'> {
  const call = deps.call ?? workflow;
  try {
    const ids = await call<string[]>('workspace_subscription_ids', { p_workspace_id: workspaceId });
    if (ids.length === 0) return 'skipped';
    if (!deps.gateway && !stripeConfigured()) return 'skipped';
    const gateway = deps.gateway ?? stripeGateway();
    for (const id of ids) await gateway.setCancelAtPeriodEnd(id, !renew);
    return 'ok';
  } catch {
    return 'failed';
  }
}

export interface ErasureReport {
  erased: string[];
  failed: { workspaceId: string; step: 'billing' | 'files' | 'database' }[];
}

/**
 * For every workspace whose deletion is due: cancel its subscriptions now, delete every stored file, tell the database the files
 * are gone, then erase the rows. Each step must succeed before the next starts; a failure leaves the workspace in the queue for
 * the next run (the steps are safe to repeat: cancelling a cancelled subscription and removing a missing file are both fine).
 */
export async function runErasure(
  deps: {
    gateway?: BillingGateway;
    call?: Workflow;
    removeFiles?: (paths: string[]) => Promise<void>;
  } = {},
): Promise<ErasureReport> {
  const call = deps.call ?? workflow;
  const removeFiles = deps.removeFiles ?? removeStoredFiles;
  const report: ErasureReport = { erased: [], failed: [] };
  const due = await call<string[]>('workspace_erasure_due', {});
  for (const workspaceId of due) {
    let step: 'billing' | 'files' | 'database' = 'billing';
    try {
      const ids = await call<string[]>('workspace_subscription_ids', {
        p_workspace_id: workspaceId,
      });
      if (ids.length > 0) {
        if (!deps.gateway && !stripeConfigured()) throw new Error('billing is not configured');
        const gateway = deps.gateway ?? stripeGateway();
        for (const id of ids) await gateway.cancelSubscription(id);
      }
      step = 'files';
      let after: string | null = null;
      for (;;) {
        const page: string[] = await call<string[]>('workspace_storage_paths', {
          p_workspace_id: workspaceId,
          p_after: after,
          p_limit: 200,
        });
        if (page.length === 0) break;
        await removeFiles(page);
        after = page[page.length - 1]!;
      }
      step = 'database';
      await call('mark_workspace_storage_purged', { p_workspace_id: workspaceId });
      await call('erase_workspace', { p_workspace_id: workspaceId });
      report.erased.push(workspaceId);
    } catch {
      report.failed.push({ workspaceId, step });
    }
  }
  return report;
}
