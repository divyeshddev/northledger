import { jest } from '@jest/globals';
import { OfflineQueue } from '../src/queue/queue';
import type { QueueItem, QueueStorage } from '../src/queue/types';

/** A real offline queue on in-memory storage whose network always fails: whatever a screen saves stays waiting, as it would offline. */
let stored: QueueItem[] = [];
const storage: QueueStorage = {
  load: async () => structuredClone(stored),
  save: async (items) => {
    stored = structuredClone(items);
  },
};
let n = 0;
export const testQueue = new OfflineQueue(
  storage,
  {
    call: () => Promise.reject(new Error('network')),
    upload: () => Promise.reject(new Error('network')),
    now: () => new Date('2026-11-29T12:00:00Z'),
  },
  () => `item-${++n}`,
);
export const seedQueue = (items: QueueItem[]) => {
  stored = structuredClone(items);
};
export const queued = () => stored;
export const resetQueue = () => {
  stored = [];
};

export const session = {
  ready: true,
  session: { user: { email: 'dana@example.com' } },
  corporations: [
    { id: 'corp-1', legalName: 'Dana Consulting Inc.', workspaceId: 'ws-1', role: 'owner' },
    { id: 'corp-2', legalName: 'Second Corp', workspaceId: 'ws-1', role: 'owner' },
  ],
  corporationId: 'corp-1' as string | null,
  setCorporationId: jest.fn(),
  refreshMe: jest.fn(),
};

export const ref = {
  categories: [{ id: '00000000-0000-4000-8000-000000000001', label: 'Office supplies' }],
  bankAccounts: [{ id: '00000000-0000-4000-8000-000000000002', label: 'Chequing' }],
  contracts: [{ id: '00000000-0000-4000-8000-000000000003', label: 'Acme hourly' }],
  vehicles: [{ id: '00000000-0000-4000-8000-000000000004', label: 'Civic' }],
};

export const dashboard = {
  data: null as null | Record<string, unknown>,
  offline: false,
  reload: jest.fn(),
};

export const auth = {
  auth: {
    signInWithPassword:
      jest.fn<(c: { email: string; password: string }) => Promise<{ error: unknown }>>(),
    signOut: jest.fn<() => Promise<void>>(),
  },
};
