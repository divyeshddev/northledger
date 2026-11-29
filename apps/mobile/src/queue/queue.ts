import { processItem, type QueueDeps } from './process';
import type { QueueItem, QueueStorage, QueuedWork } from './types';

export interface SyncResult {
  sent: number;
  retrying: number;
  blocked: number;
}

/**
 * The offline queue. Items are persisted before anything is sent, drained oldest first, one at a time (so ordering and the
 * server's per-user idempotency stay simple), and never silently dropped: a refused item stays visible until the person
 * discards it or fixes and retries it.
 */
export class OfflineQueue {
  private running: Promise<SyncResult> | null = null;

  constructor(
    private readonly storage: QueueStorage,
    private readonly deps: QueueDeps,
    private readonly newId: () => string,
  ) {}

  async list(): Promise<QueueItem[]> {
    return this.storage.load();
  }

  async add(corporationId: string, work: QueuedWork): Promise<QueueItem> {
    const item: QueueItem = {
      id: this.newId(),
      corporationId,
      work,
      status: 'pending',
      attempts: 0,
      createdAt: this.deps.now().toISOString(),
      done: {},
    };
    await this.storage.save([...(await this.storage.load()), item]);
    return item;
  }

  /** The person gave up on an item (or fixed it elsewhere). */
  async discard(id: string): Promise<void> {
    await this.storage.save((await this.storage.load()).filter((i) => i.id !== id));
  }

  /** The person chose to try a conflicted or failed item again as it is. */
  async retry(id: string): Promise<void> {
    await this.storage.save(
      (await this.storage.load()).map((i) =>
        i.id === id ? { ...i, status: 'pending', message: undefined, retryAfter: undefined } : i,
      ),
    );
  }

  /** Wipes everything (sign-out). */
  async clear(): Promise<void> {
    await this.storage.save([]);
  }

  /** Sends what is due. Concurrent calls share one run. */
  sync(): Promise<SyncResult> {
    this.running ??= this.drain().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async drain(): Promise<SyncResult> {
    const result: SyncResult = { sent: 0, retrying: 0, blocked: 0 };
    const now = this.deps.now().getTime();
    for (const due of await this.storage.load()) {
      if (due.status !== 'pending') continue;
      if (due.retryAfter && new Date(due.retryAfter).getTime() > now) continue;
      const out = await processItem(due, this.deps);
      // re-read: the person may have added or discarded items while this one was in flight
      const current = await this.storage.load();
      if (out.kind === 'done') {
        result.sent++;
        await this.storage.save(current.filter((i) => i.id !== due.id));
      } else {
        if (out.kind === 'retry') result.retrying++;
        else result.blocked++;
        await this.storage.save(current.map((i) => (i.id === due.id ? out.item : i)));
        if (out.kind === 'retry') break; // the network is down or the server is struggling: stop, try later
      }
    }
    return result;
  }
}
