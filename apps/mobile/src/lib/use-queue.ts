import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import * as Network from 'expo-network';
import type { QueueItem } from '../queue/types';
import { queue } from './queue-instance';

/** The queue's items, kept fresh, with a sync on start, on return to the foreground and when the network comes back. */
export function useQueue() {
  const [items, setItems] = useState<QueueItem[]>([]);
  const refresh = useCallback(async () => setItems(await queue.list()), []);
  const sync = useCallback(async () => {
    await queue.sync().catch(() => undefined);
    await refresh();
  }, [refresh]);

  useEffect(() => {
    void sync();
    const app = AppState.addEventListener('change', (s) => s === 'active' && void sync());
    const net = Network.addNetworkStateListener((s) => s.isInternetReachable && void sync());
    return () => {
      app.remove();
      net.remove();
    };
  }, [sync]);

  return { items, refresh, sync };
}
