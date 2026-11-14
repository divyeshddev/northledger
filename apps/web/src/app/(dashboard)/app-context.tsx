'use client';

import * as React from 'react';
import type { Me } from '@/server/services/me';

export interface AppContextValue {
  me: Me;
  selectedCorporationId: string | null;
  selectedWorkspaceId: string;
}

const Ctx = React.createContext<AppContextValue | null>(null);

export function AppContextProvider({
  value,
  children,
}: {
  value: AppContextValue;
  children: React.ReactNode;
}) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAppContext(): AppContextValue {
  const v = React.useContext(Ctx);
  if (!v) throw new Error('useAppContext must be used inside the dashboard layout');
  return v;
}
