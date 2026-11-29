import type { CallArgs, OperationId } from '@northledger/api-client';
import { ApiError } from '@northledger/api-client';
import type { QueueItem } from './types';

/** The two things the queue needs from the outside world, so the logic runs unchanged in tests. */
export interface QueueDeps {
  call: <R = unknown>(op: OperationId, args: unknown) => Promise<R>;
  /** Uploads the receipt file to the signed upload the server issued (storage, not the API). */
  upload: (
    target: { path: string; token: string },
    file: { uri: string; contentType: string },
  ) => Promise<void>;
  now: () => Date;
}

export type Outcome =
  { kind: 'done' } | { kind: 'retry'; item: QueueItem } | { kind: 'blocked'; item: QueueItem };

/** Backoff after the nth failed attempt: 30 s, 1 min, 2 min ... capped at 30 min. */
export function backoffSeconds(attempts: number): number {
  return Math.min(30 * 2 ** Math.max(0, attempts - 1), 30 * 60);
}

/** Server answers where retrying the same request can never help. 409/422 mean "state"; other 4xx mean "invalid". */
export function classify(
  e: unknown,
): { retry: true } | { retry: false; status: 'conflict' | 'failed'; message: string } {
  if (e instanceof ApiError) {
    if (e.status === 408 || e.status === 429 || e.status >= 500) return { retry: true };
    if (e.status === 401) return { retry: true }; // signed out or token expired: the app signs in again, then retries
    if (e.status === 409 || e.status === 422)
      return { retry: false, status: 'conflict', message: e.message };
    return { retry: false, status: 'failed', message: e.message };
  }
  return { retry: true }; // no network, DNS, timeout
}

type Args<K extends OperationId> = CallArgs<K>;

/**
 * Sends one queued item. Each server step has its own Idempotency-Key (`<item id>:<step>`), progress is remembered in
 * `item.done`, so a retry resumes where it stopped and a duplicate is impossible even if a reply was lost.
 */
export async function processItem(item: QueueItem, deps: QueueDeps): Promise<Outcome> {
  const P = { corporationId: item.corporationId };
  const next: QueueItem = { ...item, done: { ...item.done }, attempts: item.attempts + 1 };
  try {
    const w = item.work;
    if (w.kind === 'mileage') {
      await deps.call('postMileage', {
        params: P,
        body: w.body,
        idempotencyKey: `${item.id}:mileage`,
      } satisfies Args<'postMileage'>);
      return { kind: 'done' };
    }
    if (w.kind === 'time_entry') {
      await deps.call('postTimeEntries', {
        params: P,
        body: w.body,
        idempotencyKey: `${item.id}:time`,
      } satisfies Args<'postTimeEntries'>);
      return { kind: 'done' };
    }
    if (!next.done.expenseId) {
      const e = await deps.call<{ id: string }>('postExpenses', {
        params: P,
        body: w.body,
        idempotencyKey: `${item.id}:expense`,
      } satisfies Args<'postExpenses'>);
      next.done.expenseId = e.id;
    }
    if (w.receipt) {
      if (!next.done.documentId) {
        const d = await deps.call<{ id: string; upload: { path: string; token: string } }>(
          'postDocuments',
          {
            params: P,
            body: {
              fileName: w.receipt.fileName,
              contentType: w.receipt.contentType,
              fileSize: w.receipt.fileSize,
              documentType: 'receipt',
              isSensitive: false,
            },
            idempotencyKey: `${item.id}:document`,
          } satisfies Args<'postDocuments'>,
        );
        next.done.documentId = d.id;
        next.done.upload = d.upload;
      }
      if (!next.done.uploaded) {
        await deps.upload(next.done.upload!, w.receipt);
        next.done.uploaded = true;
      }
      if (!next.done.finalized) {
        await deps.call('postDocumentsFinalize', {
          params: { ...P, documentId: next.done.documentId },
          idempotencyKey: `${item.id}:finalize`,
        });
        next.done.finalized = true;
      }
      if (!next.done.attached) {
        await deps.call('postExpensesReceipts', {
          params: { ...P, expenseId: next.done.expenseId },
          body: { documentId: next.done.documentId },
          idempotencyKey: `${item.id}:attach`,
        });
        next.done.attached = true;
      }
    }
    return { kind: 'done' };
  } catch (e) {
    const c = classify(e);
    if (c.retry) {
      const wait = backoffSeconds(next.attempts);
      next.retryAfter = new Date(deps.now().getTime() + wait * 1000).toISOString();
      return { kind: 'retry', item: next };
    }
    return { kind: 'blocked', item: { ...next, status: c.status, message: c.message } };
  }
}
