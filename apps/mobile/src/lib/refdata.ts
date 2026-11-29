import { api } from './api';
import { encryptedStore } from './encrypted-store';

export interface Choice {
  id: string;
  label: string;
}
export interface RefData {
  categories: Choice[];
  bankAccounts: Choice[];
  contracts: Choice[];
  vehicles: Choice[];
}

/** The pick-lists the capture forms need. Fetched when online and cached (encrypted) so forms also work offline. */
export async function loadRefData(corporationId: string): Promise<RefData> {
  const name = `nl.ref.${corporationId}`;
  try {
    const P = { corporationId };
    const [c, b, k, vh] = await Promise.all([
      api.call<
        'getExpenseCategories',
        { items?: Record<string, unknown>[] } | Record<string, unknown>[]
      >('getExpenseCategories', { params: P }),
      api.call<
        'getBankAccounts',
        { items?: Record<string, unknown>[] } | Record<string, unknown>[]
      >('getBankAccounts', { params: P }),
      api.call<'getContracts', { items: Record<string, unknown>[] }>('getContracts', { params: P }),
      api.call<'getVehicles', { items?: Record<string, unknown>[] } | Record<string, unknown>[]>(
        'getVehicles',
        { params: P },
      ),
    ]);
    const list = (x: { items?: Record<string, unknown>[] } | Record<string, unknown>[]) =>
      Array.isArray(x) ? x : (x.items ?? []);
    const pick = (rows: Record<string, unknown>[], ...fields: string[]): Choice[] =>
      rows.map((r) => ({
        id: String(r.id),
        label:
          (fields.map((f) => r[f]).find((v) => typeof v === 'string' && v) as string) ??
          String(r.id),
      }));
    const data: RefData = {
      categories: pick(list(c), 'name'),
      bankAccounts: pick(list(b), 'name'),
      contracts: pick(k.items, 'title', 'contractNumber'),
      vehicles: pick(list(vh), 'name'),
    };
    await encryptedStore.setItem(name, JSON.stringify(data));
    return data;
  } catch (e) {
    const cached = await encryptedStore.getItem(name);
    if (cached) return JSON.parse(cached) as RefData;
    throw e;
  }
}
