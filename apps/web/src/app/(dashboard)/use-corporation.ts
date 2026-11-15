'use client';

import { roleHas, type Capability, type MemberRole } from '@northledger/domain/permissions';
import { useAppContext } from './app-context';

export interface CorporationScope {
  corporationId: string;
  corporationName: string;
  role: MemberRole;
  timezone: string | undefined;
  /** Whether the signed-in role holds a capability. A convenience for the UI only: the API and the database check again. */
  can: (capability: Capability) => boolean;
  /** `/corporations/<id>/…` */
  path: (suffix: string) => string;
}

/** The corporation the person is working in. Null when they belong to none (the layout redirects those to onboarding). */
export function useCorporation(): CorporationScope | null {
  const { me, selectedCorporationId } = useAppContext();
  const corp = me.corporations.find((c) => c.id === selectedCorporationId);
  if (!corp) return null;
  return {
    corporationId: corp.id,
    corporationName: corp.operatingName ?? corp.legalName,
    role: corp.role,
    timezone: me.user.timezone,
    can: (capability) => roleHas(corp.role, capability),
    path: (suffix) => `/corporations/${corp.id}${suffix}`,
  };
}
