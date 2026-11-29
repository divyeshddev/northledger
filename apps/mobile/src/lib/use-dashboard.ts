import { useCallback, useEffect, useState } from 'react';
import { api } from './api';

/** The fields of the dashboard the app shows. Every figure is computed on the server from the ledger; the app only displays it. */
export interface DashboardView {
  from: string;
  to: string;
  revenue: string;
  expenses: string;
  netIncome: string;
  bankBalancesPerBooks: string;
  receivables: string;
  overdueReceivables: string;
  insights: { key: string; severity: string; message: string }[];
  hasActivity: boolean;
}

export function useDashboard(corporationId: string | null) {
  const [data, setData] = useState<DashboardView | null>(null);
  const [offline, setOffline] = useState(false);
  const load = useCallback(async () => {
    if (!corporationId) return;
    const year = new Date().getFullYear();
    try {
      const d = await api.call<'getReportsById', DashboardView>('getReportsById', {
        params: { corporationId, report: 'dashboard' },
        query: { from: `${year}-01-01`, to: `${year}-12-31` } as never,
      });
      setData(d);
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, [corporationId]);
  useEffect(() => {
    setData(null);
    void load();
  }, [load]);
  return { data, offline, reload: load };
}
