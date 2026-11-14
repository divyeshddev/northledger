// Spike 6: Realtime and RLS. No tenant table is in the supabase_realtime publication (catalog test 010). This test
// answers the follow-up question: IF a table were published, does Realtime apply the RLS policies per subscriber?
// It adds public.documents to the publication for the duration of the test only, then removes it.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { buildTwoTenants, db, sleep, type World } from './harness';

let w: World;
const received: Record<string, string[]> = { alice: [], bob: [] };
const channels: RealtimeChannel[] = [];

function subscribe(name: 'alice' | 'bob') {
  const user = w[name];
  return new Promise<void>((resolve, reject) => {
    void user.client.realtime.setAuth(user.accessToken).then(() => {
      const ch = user.client
        .channel(`docs-${name}-${Date.now()}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'documents' }, (p) => {
          received[name]!.push((p.new as { file_name: string }).file_name);
        })
        .subscribe((status, err) => {
          if (status === 'SUBSCRIBED') resolve();
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT')
            reject(err ?? new Error(status));
        });
      channels.push(ch);
    });
  });
}

async function waitFor(pred: () => boolean, ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (pred()) return true;
    await sleep(250);
  }
  return pred();
}

const insertDoc = (corp: string, name: string) =>
  db((c) =>
    c.query(
      `insert into public.documents (corporation_id, file_name, content_type, file_size, status) values ($1, $2, 'application/pdf', 5, 'available')`,
      [corp, name],
    ),
  );

beforeAll(async () => {
  w = await buildTwoTenants();
  await db((c) => c.query('alter publication supabase_realtime add table public.documents'));
  await subscribe('alice');
  await subscribe('bob');
  // Warm-up until BOTH subscribers have seen a change of their own: the first changes after the publication is altered can
  // precede Realtime's refresh of it. From then on a missing event means "filtered", not "pipeline not ready".
  const end = Date.now() + 40_000;
  let n = 0;
  while (
    Date.now() < end &&
    !(
      received.alice!.some((f) => f.startsWith('warm-A')) &&
      received.bob!.some((f) => f.startsWith('warm-B'))
    )
  ) {
    n += 1;
    await insertDoc(w.corpA, `warm-A${n}.pdf`);
    await insertDoc(w.corpB, `warm-B${n}.pdf`);
    await sleep(2000);
  }
  expect(
    received.alice!.some((f) => f.startsWith('warm-A')) &&
      received.bob!.some((f) => f.startsWith('warm-B')),
  ).toBe(true);
}, 60_000);

afterAll(async () => {
  for (const c of channels) await c.unsubscribe();
  await db((c) => c.query('alter publication supabase_realtime drop table public.documents'));
});

describe('Realtime applies RLS per subscriber', () => {
  it("delivers a tenant's new row to that tenant and not to the other", async () => {
    await insertDoc(w.corpA, 'secret-of-A.pdf');
    expect(await waitFor(() => received.alice!.includes('secret-of-A.pdf'), 15_000)).toBe(true);
    await sleep(2000); // give a leaked event time to arrive at bob, who is known to be receiving
    expect(received.bob).not.toContain('secret-of-A.pdf');
  });

  it('and symmetrically for the other tenant', async () => {
    await insertDoc(w.corpB, 'secret-of-B.pdf');
    expect(await waitFor(() => received.bob!.includes('secret-of-B.pdf'), 15_000)).toBe(true);
    await sleep(2000);
    expect(received.alice).not.toContain('secret-of-B.pdf');
  });
});
