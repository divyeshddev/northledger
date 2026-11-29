import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { api } from './api';
import { auth } from './session';

export interface MeCorporation {
  id: string;
  legalName: string;
  workspaceId: string;
  role: string;
}
interface Ctx {
  ready: boolean;
  session: Session | null;
  corporations: MeCorporation[];
  corporationId: string | null;
  setCorporationId: (id: string) => void;
  refreshMe: () => Promise<void>;
}
const SessionCtx = createContext<Ctx | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [corporations, setCorporations] = useState<MeCorporation[]>([]);
  const [corporationId, setCorporationId] = useState<string | null>(null);

  async function refreshMe() {
    try {
      const me = await api.call<'getMe', { corporations: MeCorporation[] }>('getMe', {});
      setCorporations(me.corporations);
      setCorporationId((cur) => cur ?? me.corporations[0]?.id ?? null);
    } catch {
      /* offline: keep what we have */
    }
  }

  useEffect(() => {
    void auth.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
      if (data.session) void refreshMe();
    });
    const { data } = auth.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      if (s) void refreshMe();
      else {
        setCorporations([]);
        setCorporationId(null);
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const value = useMemo(
    () => ({ ready, session, corporations, corporationId, setCorporationId, refreshMe }),
    [ready, session, corporations, corporationId],
  );
  return <SessionCtx.Provider value={value}>{children}</SessionCtx.Provider>;
}

export function useSession(): Ctx {
  const v = useContext(SessionCtx);
  if (!v) throw new Error('useSession must be used inside SessionProvider');
  return v;
}
