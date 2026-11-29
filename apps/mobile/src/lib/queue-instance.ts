import * as Crypto from 'expo-crypto';
import { OfflineQueue } from '../queue/queue';
import type { QueueItem, QueueStorage } from '../queue/types';
import { api, uploadToSignedUrl } from './api';
import { encryptedStore } from './encrypted-store';

const NAME = 'nl.queue.v1';

const storage: QueueStorage = {
  async load() {
    const raw = await encryptedStore.getItem(NAME);
    return raw ? (JSON.parse(raw) as QueueItem[]) : [];
  },
  async save(items) {
    await encryptedStore.setItem(NAME, JSON.stringify(items));
  },
};

export const queue = new OfflineQueue(
  storage,
  {
    call: (op, args) => api.call(op, args as never) as never,
    upload: uploadToSignedUrl,
    now: () => new Date(),
  },
  () => Crypto.randomUUID(),
);
