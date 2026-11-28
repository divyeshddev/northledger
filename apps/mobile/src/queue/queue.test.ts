import { describe, expect, it } from 'vitest';
import { ApiError } from '@northledger/api-client';
import { backoffSeconds, classify, type QueueDeps } from './process';
import { OfflineQueue } from './queue';
import type { QueueItem, QueueStorage, QueuedWork } from './types';

function memory(): QueueStorage & { items: QueueItem[] } {
  const s = {
    items: [] as QueueItem[],
    load: async () => structuredClone(s.items),
    save: async (i: QueueItem[]) => {
      s.items = structuredClone(i);
    },
  };
  return s;
}

const time: QueuedWork = {
  kind: 'time_entry',
  body: { contractId: 'c1', date: '2026-11-02', quantity: '2', unit: 'hours', billable: true },
};
const expense: QueuedWork = {
  kind: 'expense',
  body: {
    expenseDate: '2026-11-02',
    description: 'Paper',
    categoryId: 'cat',
    amountBeforeTax: '100.00',
    taxAmount: '13.00',
    taxCode: 'gst_hst',
    paidByType: 'bank_account',
    paidByBankAccountId: 'b1',
  } as never,
  receipt: { uri: 'file:///r.jpg', fileName: 'r.jpg', contentType: 'image/jpeg', fileSize: 1000 },
};

interface Call {
  op: string;
  key?: string;
}
function harness(script: (op: string, n: number) => unknown = () => ({ id: 'x' })) {
  const calls: Call[] = [];
  const uploads: string[] = [];
  let clock = new Date('2026-11-28T12:00:00Z');
  const counts: Record<string, number> = {};
  const deps: QueueDeps = {
    call: async (op, args) => {
      counts[op] = (counts[op] ?? 0) + 1;
      calls.push({ op, key: (args as { idempotencyKey?: string }).idempotencyKey });
      const r = script(op, counts[op]!);
      if (r instanceof Error) throw r;
      return r as never;
    },
    upload: async (_t, f) => {
      uploads.push(f.uri);
    },
    now: () => clock,
  };
  let n = 0;
  const storage = memory();
  const q = new OfflineQueue(storage, deps, () => `item-${++n}`);
  return {
    q,
    calls,
    uploads,
    storage,
    advance: (s: number) => (clock = new Date(clock.getTime() + s * 1000)),
  };
}

describe('classify and backoff', () => {
  it('retries network, 5xx, 429 and 401; marks 409/422 as conflict and other 4xx as failed', () => {
    expect(classify(new TypeError('Network request failed'))).toEqual({ retry: true });
    expect(classify(new ApiError(503, 'x', 'm'))).toEqual({ retry: true });
    expect(classify(new ApiError(429, 'x', 'm'))).toEqual({ retry: true });
    expect(classify(new ApiError(401, 'x', 'm'))).toEqual({ retry: true });
    expect(classify(new ApiError(409, 'x', 'The period is locked.'))).toEqual({
      retry: false,
      status: 'conflict',
      message: 'The period is locked.',
    });
    expect(classify(new ApiError(422, 'x', 'm'))).toMatchObject({ status: 'conflict' });
    expect(classify(new ApiError(400, 'x', 'bad'))).toMatchObject({ status: 'failed' });
    expect(classify(new ApiError(403, 'x', 'no'))).toMatchObject({ status: 'failed' });
  });
  it('backs off 30 s, 1 min, 2 min and caps at 30 min', () => {
    expect([1, 2, 3].map(backoffSeconds)).toEqual([30, 60, 120]);
    expect(backoffSeconds(20)).toBe(1800);
  });
});

describe('the offline queue', () => {
  it('stores items before sending, then sends a time entry with a stable Idempotency-Key', async () => {
    const h = harness();
    const item = await h.q.add('corp', time);
    expect((await h.q.list()).map((i) => i.id)).toEqual([item.id]);
    expect(await h.q.sync()).toEqual({ sent: 1, retrying: 0, blocked: 0 });
    expect(await h.q.list()).toEqual([]);
    expect(h.calls).toEqual([{ op: 'postTimeEntries', key: 'item-1:time' }]);
  });

  it('sends an expense with its receipt in order: draft, document, upload, finalize, attach (never posts it)', async () => {
    const h = harness((op) =>
      op === 'postDocuments' ? { id: 'doc', upload: { path: 'p', token: 't' } } : { id: 'x' },
    );
    await h.q.add('corp', expense);
    await h.q.sync();
    expect(h.calls.map((c) => c.op)).toEqual([
      'postExpenses',
      'postDocuments',
      'postDocumentsFinalize',
      'postExpensesReceipts',
    ]);
    expect(h.calls.map((c) => c.key)).toEqual([
      'item-1:expense',
      'item-1:document',
      'item-1:finalize',
      'item-1:attach',
    ]);
    expect(h.uploads).toEqual(['file:///r.jpg']);
    expect(h.calls.some((c) => c.op === 'postExpensesPost')).toBe(false);
  });

  it('keeps an item when offline, backs off, and sends it later without repeating finished steps', async () => {
    let failUpload = true;
    const h = harness((op) =>
      op === 'postDocuments' ? { id: 'doc', upload: { path: 'p', token: 't' } } : { id: 'x' },
    );
    const deps = (h.q as unknown as { deps: QueueDeps }).deps;
    const upload = deps.upload;
    deps.upload = async (t, f) => {
      if (failUpload) throw new TypeError('Network request failed');
      return upload(t, f);
    };
    await h.q.add('corp', expense);
    expect(await h.q.sync()).toEqual({ sent: 0, retrying: 1, blocked: 0 });
    const [item] = await h.q.list();
    expect(item!.status).toBe('pending');
    expect(item!.done).toMatchObject({ expenseId: 'x', documentId: 'doc' });
    expect(item!.retryAfter).toBe('2026-11-28T12:00:30.000Z');
    // too early: nothing is sent
    expect(await h.q.sync()).toEqual({ sent: 0, retrying: 0, blocked: 0 });
    failUpload = false;
    h.advance(31);
    expect(await h.q.sync()).toEqual({ sent: 1, retrying: 0, blocked: 0 });
    expect(await h.q.list()).toEqual([]);
    // the expense and the document were created exactly once
    expect(h.calls.filter((c) => c.op === 'postExpenses')).toHaveLength(1);
    expect(h.calls.filter((c) => c.op === 'postDocuments')).toHaveLength(1);
  });

  it('shows a refusal as a conflict, never retries it, and lets the person retry or discard it', async () => {
    const h = harness((op, n) =>
      op === 'postTimeEntries' && n === 1
        ? new ApiError(409, 'period_locked', 'That period is locked.')
        : { id: 'x' },
    );
    const a = await h.q.add('corp', time);
    const b = await h.q.add('corp', time);
    expect(await h.q.sync()).toEqual({ sent: 1, retrying: 0, blocked: 1 });
    const left = await h.q.list();
    expect(left).toHaveLength(1);
    expect(left[0]).toMatchObject({
      id: a.id,
      status: 'conflict',
      message: 'That period is locked.',
    });
    expect(b.id).not.toBe(a.id);
    // a blocked item is not sent again by a later sync
    expect(await h.q.sync()).toEqual({ sent: 0, retrying: 0, blocked: 0 });
    await h.q.retry(a.id);
    expect(await h.q.sync()).toEqual({ sent: 1, retrying: 0, blocked: 0 });
    expect(await h.q.list()).toEqual([]);
  });

  it('a duplicate retry after a lost reply reuses the same Idempotency-Key', async () => {
    const h = harness((op, n) =>
      op === 'postTimeEntries' && n === 1 ? new TypeError('connection reset') : { id: 'x' },
    );
    await h.q.add('corp', time);
    await h.q.sync();
    h.advance(31);
    await h.q.sync();
    expect(h.calls.map((c) => c.key)).toEqual(['item-1:time', 'item-1:time']);
  });

  it('stops the run on a network failure so later items keep their order, and discard removes an item', async () => {
    const h = harness((op, n) =>
      op === 'postTimeEntries' && n === 1 ? new TypeError('offline') : { id: 'x' },
    );
    const a = await h.q.add('corp', time);
    await h.q.add('corp', time);
    expect(await h.q.sync()).toEqual({ sent: 0, retrying: 1, blocked: 0 });
    expect(h.calls).toHaveLength(1);
    await h.q.discard(a.id);
    expect((await h.q.list()).map((i) => i.id)).toEqual(['item-2']);
    await h.q.clear();
    expect(await h.q.list()).toEqual([]);
  });

  it('sends a trip as a draft log with its own Idempotency-Key', async () => {
    const h = harness();
    await h.q.add('corp', {
      kind: 'mileage',
      body: {
        vehicleId: 'v1',
        logDate: '2026-11-02',
        odometerStart: '1000',
        odometerEnd: '1042',
        businessKm: '40',
        source: 'manual',
      } as never,
    });
    await h.q.sync();
    expect(h.calls).toEqual([{ op: 'postMileage', key: 'item-1:mileage' }]);
  });

  it('concurrent syncs share one run (no double send)', async () => {
    const h = harness();
    await h.q.add('corp', time);
    const [x, y] = await Promise.all([h.q.sync(), h.q.sync()]);
    expect(x).toBe(y);
    expect(h.calls).toHaveLength(1);
  });
});
