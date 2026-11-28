import type { CallArgs } from '@northledger/api-client';

/** What a queued item asks the server to do. Everything queued becomes a DRAFT: nothing posts to the ledger from the phone. */
export type QueuedWork =
  | { kind: 'mileage'; body: NonNullable<CallArgs<'postMileage'>['body']> }
  | { kind: 'time_entry'; body: NonNullable<CallArgs<'postTimeEntries'>['body']> }
  | {
      kind: 'expense';
      body: NonNullable<CallArgs<'postExpenses'>['body']>;
      /** Optional receipt photo on the device; uploaded after the expense draft exists. */
      receipt?: {
        uri: string;
        fileName: string;
        contentType: 'image/jpeg' | 'image/png' | 'application/pdf';
        fileSize: number;
      };
    };

export type QueueStatus =
  /** waiting to be sent (or retried after a network or server error) */
  | 'pending'
  /** the server refused it because of the current state (for example the period is locked): the person must decide */
  | 'conflict'
  /** the server refused it as invalid and retrying will not help: the person must fix or discard it */
  | 'failed';

export interface QueueItem {
  /** Client-generated; also the base of every Idempotency-Key used for this item, so a retry days later is safe. */
  id: string;
  corporationId: string;
  work: QueuedWork;
  status: QueueStatus;
  attempts: number;
  createdAt: string;
  /** Plain-language reason shown to the person when status is conflict or failed. */
  message?: string;
  /** Steps already done on the server, so a retry resumes instead of repeating them. */
  done: {
    expenseId?: string;
    documentId?: string;
    /** the signed upload the server issued for the receipt (kept so a retry can upload without asking again) */
    upload?: { path: string; token: string };
    uploaded?: boolean;
    finalized?: boolean;
    attached?: boolean;
  };
  /** Do not retry before this time (ISO 8601). */
  retryAfter?: string;
}

/** The persistence the queue needs. The app passes an encrypted store; tests pass memory. */
export interface QueueStorage {
  load(): Promise<QueueItem[]>;
  save(items: QueueItem[]): Promise<void>;
}
