// Phase 2b: the ledger under real concurrency. Real sessions create the tenants (the provisioning trigger builds each
// corporation's chart and calendar), the test-only example workflow is installed for real (committed) and called through
// PostgREST with the secret key (the production path), and through many direct connections for the heaviest races.
//
// What is proven here and cannot be proven in a single-transaction pgTAP file:
//   - 50 parallel posts with one idempotency key produce exactly one entry;
//   - a different payload racing the same key never creates a second entry;
//   - a post racing lock_period never lands in a locked period (the lock's snapshot equals the settled ledger);
//   - parallel numbering is gapless, and refused posts leave no gap;
//   - close_fiscal_year racing posts leaves every revenue/expense account of the year at zero;
//   - a line cannot be appended to an entry posted by an earlier transaction.
// The example workflow, its source table and its numbering table are created by tests.install_ledger_example() and removed
// in afterAll; ledger rows cannot be deleted (that is the point), so the corporations created here stay behind.
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { stackEnv } from './env';
import { adminClient, buildTwoTenants, db, sleep, type World } from './harness';

let w: World;
const admin = adminClient();
const wf = () => admin.schema('workflow');

const helpers = readFileSync(
  new URL('../../../supabase/tests/database/000-setup-helpers.sql', import.meta.url),
  'utf8',
);

/** The 4th of the month `offset` months from the current month (inside the provisioned calendar for offsets 0 to 12). */
function monthDate(offset: number): string {
  const now = new Date();
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 4));
  return d.toISOString().slice(0, 10);
}

const lines = (amount: number) =>
  JSON.stringify([
    { system_key: 'share_capital', credit: amount },
    { system_key: 'opening_balance_equity', debit: amount },
  ]);

async function manualPost(corp: string, request: string, date: string, amount: number) {
  return wf().rpc('zz_post_manual', {
    p_actor_user_id: w.alice.id,
    p_corporation_id: corp,
    p_request_id: request,
    p_date: date,
    p_lines: JSON.parse(lines(amount)),
  });
}

/** A new corporation through the real RPC (alice is the Owner of workspace A). */
async function newCorporation(name: string): Promise<string> {
  const r = await w.alice.client.rpc('create_corporation', {
    p_workspace_id: w.wsA,
    p_legal_name: name,
  });
  if (r.error) throw new Error(`create_corporation: ${r.error.message}`);
  return r.data as string;
}

async function periodId(corp: string, date: string): Promise<string> {
  const r = await db((c) =>
    c.query(
      'select id from ledger.fiscal_periods where corporation_id = $1 and $2::date between period_start and period_end',
      [corp, date],
    ),
  );
  return r.rows[0].id as string;
}

beforeAll(async () => {
  w = await buildTwoTenants();
  await db(async (c) => {
    await c.query(helpers);
    await c.query('select tests.install_ledger_example()');
  });
  // PostgREST reloads its schema cache after DDL; wait until the example functions are visible
  for (let i = 0; i < 40; i++) {
    const probe = await wf().rpc('zz_post_manual', {
      p_actor_user_id: w.alice.id,
      p_corporation_id: w.corpA,
      p_request_id: crypto.randomUUID(),
      p_date: monthDate(0),
      p_lines: JSON.parse(lines(1)),
    });
    if (!probe.error || probe.error.code !== 'PGRST202') break;
    await sleep(250);
  }
}, 60_000);

afterAll(async () => {
  await db((c) => c.query('select tests.uninstall_ledger_example()'));
});

describe('provisioning through the real RPC', () => {
  it('create_corporation provisions the chart and two fiscal years in the same transaction', async () => {
    const r = await db((c) =>
      c.query(
        `select (select count(*) from ledger.accounts where corporation_id = $1 and is_system)::int as accounts,
                (select count(*) from public.expense_categories where corporation_id = $1)::int as categories,
                (select count(*) from ledger.fiscal_years where corporation_id = $1)::int as years,
                (select count(*) from ledger.fiscal_periods where corporation_id = $1)::int as periods`,
        [w.corpA],
      ),
    );
    expect(r.rows[0]).toEqual({ accounts: 38, categories: 40, years: 2, periods: 24 });
  });
});

describe('the ledger is not reachable by users', () => {
  it('PostgREST does not expose the ledger schema', async () => {
    const r = await w.alice.client
      .schema('ledger' as never)
      .from('accounts')
      .select('id')
      .limit(1);
    expect(r.error?.code).toBe('PGRST106');
  });
  it('a signed-in user cannot call the workflow functions', async () => {
    const r = await w.alice.client.schema('workflow').rpc('lock_period', {
      p_actor_user_id: w.alice.id,
      p_corporation_id: w.corpA,
      p_period_id: crypto.randomUUID(),
    });
    expect(r.error).not.toBeNull();
    expect(['42501', 'PGRST202']).toContain(r.error?.code);
  });
  it('the secret key cannot read ledger tables through the data API', async () => {
    const r = await admin
      .schema('ledger' as never)
      .from('journal_lines')
      .select('id')
      .limit(1);
    expect(r.error).not.toBeNull();
  });
});

describe('idempotency under concurrency', () => {
  it('50 parallel posts with one key (through PostgREST) create exactly one entry and all return it', async () => {
    const request = crypto.randomUUID();
    const results = await Promise.all(
      Array.from({ length: 50 }, () => manualPost(w.corpA, request, monthDate(0), 12.34)),
    );
    expect(results.filter((r) => r.error).map((r) => r.error?.message)).toEqual([]);
    const ids = new Set(results.map((r) => r.data as string));
    expect(ids.size).toBe(1);
    const n = await db((c) =>
      c.query(
        `select count(*)::int as n from ledger.journal_entries where corporation_id = $1 and source_id = $2`,
        [w.corpA, request],
      ),
    );
    expect(n.rows[0].n).toBe(1);
  });

  it('35 direct connections racing one key (real parallel transactions) create exactly one entry', async () => {
    const request = crypto.randomUUID();
    const url = stackEnv().dbUrl;
    const clients = await Promise.all(
      Array.from({ length: 35 }, async () => {
        const c = new pg.Client({ connectionString: url });
        await c.connect();
        return c;
      }),
    );
    try {
      const run = async (c: pg.Client) => {
        await c.query('begin');
        await c.query('set local role service_role');
        try {
          const r = await c.query(
            'select workflow.zz_post_manual($1, $2, $3, $4, $5::jsonb) as id',
            [w.alice.id, w.corpA, request, monthDate(0), lines(55.5)],
          );
          await c.query('commit');
          return r.rows[0].id as string;
        } catch (e) {
          await c.query('rollback');
          throw e;
        }
      };
      const ids = await Promise.all(clients.map(run));
      expect(new Set(ids).size).toBe(1);
    } finally {
      await Promise.all(clients.map((c) => c.end()));
    }
    const n = await db((c) =>
      c.query(
        `select count(*)::int as n from ledger.journal_entries where corporation_id = $1 and source_id = $2`,
        [w.corpA, request],
      ),
    );
    expect(n.rows[0].n).toBe(1);
  });

  it('two different payloads racing the same key: one entry exists; the loser gets a conflict; no one gets a different id', async () => {
    const request = crypto.randomUUID();
    const results = await Promise.all(
      Array.from({ length: 24 }, (_, i) =>
        manualPost(w.corpA, request, monthDate(0), i % 2 === 0 ? 10 : 20),
      ),
    );
    const ok = results.filter((r) => !r.error);
    const bad = results.filter((r) => r.error);
    expect(new Set(ok.map((r) => r.data)).size).toBe(1);
    expect(bad.every((r) => r.error?.code === '23505')).toBe(true);
    expect(ok.length + bad.length).toBe(24);
    const rows = await db((c) =>
      c.query(
        `select e.id, sum(l.debit)::numeric as amount from ledger.journal_entries e
         join ledger.journal_lines l on l.corporation_id = e.corporation_id and l.journal_entry_id = e.id
         where e.corporation_id = $1 and e.source_id = $2 group by e.id`,
        [w.corpA, request],
      ),
    );
    expect(rows.rows.length).toBe(1);
    expect(rows.rows[0].id).toBe(ok[0]!.data);
  });
});

describe('a post racing lock_period never lands in a locked period', () => {
  it('20 races of 1 lock against 10 posts: every post either committed before the lock snapshot or was refused (NL010)', async () => {
    const corp = await newCorporation('Race Corp');
    for (let round = 0; round < 20; round++) {
      const date = monthDate((round % 12) + 1);
      const period = await periodId(corp, date);
      // a different period each round would run out; reuse months by unlocking between rounds when needed
      const state = await db((c) =>
        c.query('select status from ledger.fiscal_periods where id = $1', [period]),
      );
      if (state.rows[0].status === 'locked') {
        const un = await wf().rpc('unlock_period', {
          p_actor_user_id: w.alice.id,
          p_corporation_id: corp,
          p_period_id: period,
          p_reason: 'race test reset',
        });
        expect(un.error).toBeNull();
      }
      const before = await db((c) =>
        c.query(
          `select coalesce(sum(debit),0)::numeric as d from ledger.journal_lines
           where corporation_id = $1 and entry_date between (select period_start from ledger.fiscal_periods where id = $2)
                                                         and (select period_end from ledger.fiscal_periods where id = $2)`,
          [corp, period],
        ),
      );
      const lockCall = async () => {
        await sleep(round % 4 === 0 ? 0 : (round % 4) * 8);
        return wf().rpc('lock_period', {
          p_actor_user_id: w.alice.id,
          p_corporation_id: corp,
          p_period_id: period,
          p_reason: `race ${round}`,
        });
      };
      const postCalls = Array.from({ length: 10 }, (_, i) =>
        (async () => {
          await sleep(i * 4);
          return manualPost(corp, crypto.randomUUID(), date, 1 + i);
        })(),
      );
      const [lockRes, ...postRes] = await Promise.all([lockCall(), ...postCalls]);
      expect(lockRes.error).toBeNull();
      const refused = postRes.filter((r) => r.error);
      expect(refused.every((r) => r.error?.code === 'NL010')).toBe(true);
      // the settled ledger of the period equals the lock event's snapshot: no post committed after the snapshot
      const settled = await db((c) =>
        c.query(
          `select coalesce(sum(l.debit),0)::numeric as d from ledger.journal_lines l
           where l.corporation_id = $1 and l.entry_date between (select period_start from ledger.fiscal_periods where id = $2)
                                                           and (select period_end from ledger.fiscal_periods where id = $2)`,
          [corp, period],
        ),
      );
      const snap = await db((c) =>
        c.query(
          `select total_debit::numeric as td,
                  (select coalesce(sum((e ->> 'movement_debit')::numeric), 0) from jsonb_array_elements(trial_balance) e) as movement
           from ledger.period_lock_events where fiscal_period_id = $1 and action in ('lock', 'relock')
           order by occurred_at desc limit 1`,
          [period],
        ),
      );
      expect(Number(snap.rows[0].movement)).toBe(Number(settled.rows[0].d));
      const succeeded = postRes.filter((r) => !r.error).length;
      expect(Number(settled.rows[0].d) - Number(before.rows[0].d)).toBe(
        postRes.reduce((acc, r, i) => acc + (r.error ? 0 : 1 + i), 0),
      );
      expect(succeeded + refused.length).toBe(10);
      // and nothing can be posted now
      const late = await manualPost(corp, crypto.randomUUID(), date, 3);
      expect(late.error?.code).toBe('NL010');
    }
  }, 120_000);
});

describe('a post racing unlock_period', () => {
  it('10 rounds of 1 unlock against 8 posts: each post either saw the period locked (NL010) or committed after the unlock; nothing is lost or doubled', async () => {
    const corp = await newCorporation('Unlock Race Corp');
    for (let round = 0; round < 10; round++) {
      const date = monthDate((round % 12) + 1);
      const period = await periodId(corp, date);
      const lock = await wf().rpc('lock_period', {
        p_actor_user_id: w.alice.id,
        p_corporation_id: corp,
        p_period_id: period,
      });
      expect(lock.error).toBeNull();
      const before = await db((c) =>
        c.query(
          `select coalesce(sum(debit),0)::numeric as d from ledger.journal_lines where corporation_id = $1 and entry_date = $2::date`,
          [corp, date],
        ),
      );
      const [unlockRes, ...postRes] = await Promise.all([
        (async () => {
          await sleep((round % 4) * 6);
          return wf().rpc('unlock_period', {
            p_actor_user_id: w.alice.id,
            p_corporation_id: corp,
            p_period_id: period,
            p_reason: `unlock race ${round}`,
          });
        })(),
        ...Array.from({ length: 8 }, (_, i) =>
          (async () => {
            await sleep(i * 5);
            return manualPost(corp, crypto.randomUUID(), date, 1 + i);
          })(),
        ),
      ]);
      expect(unlockRes.error).toBeNull();
      expect(postRes.filter((r) => r.error).every((r) => r.error?.code === 'NL010')).toBe(true);
      const after = await db((c) =>
        c.query(
          `select coalesce(sum(debit),0)::numeric as d from ledger.journal_lines where corporation_id = $1 and entry_date = $2::date`,
          [corp, date],
        ),
      );
      expect(Number(after.rows[0].d) - Number(before.rows[0].d)).toBe(
        postRes.reduce((acc, r, i) => acc + (r.error ? 0 : 1 + i), 0),
      );
      const st = await db((c) =>
        c.query('select status from ledger.fiscal_periods where id = $1', [period]),
      );
      expect(st.rows[0].status).toBe('open');
      // relock so the next round with the same month starts from a locked period
      const re = await wf().rpc('relock_period', {
        p_actor_user_id: w.alice.id,
        p_corporation_id: corp,
        p_period_id: period,
      });
      expect(re.error).toBeNull();
      const snap = await db((c) =>
        c.query(
          `select (select coalesce(sum((e ->> 'movement_debit')::numeric), 0) from jsonb_array_elements(trial_balance) e) as movement
           from ledger.period_lock_events where fiscal_period_id = $1 and action = 'relock' order by occurred_at desc limit 1`,
          [period],
        ),
      );
      const settled = await db((c) =>
        c.query(
          `select coalesce(sum(l.debit),0)::numeric as d from ledger.journal_lines l
           where l.corporation_id = $1 and l.entry_date between (select period_start from ledger.fiscal_periods where id = $2)
                                                           and (select period_end from ledger.fiscal_periods where id = $2)`,
          [corp, period],
        ),
      );
      expect(Number(snap.rows[0].movement)).toBe(Number(settled.rows[0].d));
    }
  }, 120_000);
});

describe('parallel numbering', () => {
  const draft = async (corp: string, date: string, amount: number) =>
    db(async (c) => {
      const r = await c.query(
        'insert into public.zz_docs (corporation_id, doc_date, amount) values ($1, $2, $3) returning id',
        [corp, date, amount],
      );
      return r.rows[0].id as string;
    });
  const post = (corp: string, id: string) =>
    wf().rpc('zz_post_doc', { p_actor_user_id: w.alice.id, p_corporation_id: corp, p_doc_id: id });

  it('20 documents posted in parallel get exactly the numbers 1..20', async () => {
    const corp = await newCorporation('Numbering Corp');
    const ids = await Promise.all(
      Array.from({ length: 20 }, (_, i) => draft(corp, monthDate(1), 10 + i)),
    );
    const results = await Promise.all(ids.map((id) => post(corp, id)));
    expect(results.filter((r) => r.error).map((r) => r.error?.message)).toEqual([]);
    const numbers = await db((c) =>
      c.query(
        'select number::int as n from public.zz_docs where corporation_id = $1 order by number',
        [corp],
      ),
    );
    expect(numbers.rows.map((r) => r.n)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  }, 60_000);

  it('refused posts (locked month) racing good ones leave no gap in the numbers', async () => {
    const corp = await newCorporation('Numbering Gap Corp');
    const doomed = await Promise.all(
      Array.from({ length: 8 }, (_, i) => draft(corp, monthDate(3), 5 + i)),
    );
    const good = await Promise.all(
      Array.from({ length: 8 }, (_, i) => draft(corp, monthDate(4), 50 + i)),
    );
    const lock = await wf().rpc('lock_period', {
      p_actor_user_id: w.alice.id,
      p_corporation_id: corp,
      p_period_id: await periodId(corp, monthDate(3)),
    });
    expect(lock.error).toBeNull();
    const interleaved = doomed.flatMap((d, i) => [d, good[i]!]);
    const results = await Promise.all(interleaved.map((id) => post(corp, id)));
    const byId = new Map(interleaved.map((id, i) => [id, results[i]!]));
    expect(doomed.every((id) => byId.get(id)?.error?.code === 'NL010')).toBe(true);
    expect(good.every((id) => !byId.get(id)?.error)).toBe(true);
    const numbers = await db((c) =>
      c.query(
        'select number::int as n from public.zz_docs where corporation_id = $1 and number is not null order by number',
        [corp],
      ),
    );
    expect(numbers.rows.map((r) => r.n)).toEqual(Array.from({ length: 8 }, (_, i) => i + 1));
    const stillDraft = await db((c) =>
      c.query(
        `select count(*)::int as n from public.zz_docs where corporation_id = $1 and status = 'draft'`,
        [corp],
      ),
    );
    expect(stillDraft.rows[0].n).toBe(8);
  }, 60_000);
});

describe('closing a year while posts arrive', () => {
  it('after close_fiscal_year racing 12 posts, every revenue and expense account of the year is zero and the books balance', async () => {
    const corp = await newCorporation('Closing Race Corp');
    const years = await db((c) =>
      c.query(
        'select id, start_date, end_date from ledger.fiscal_years where corporation_id = $1 order by start_date',
        [corp],
      ),
    );
    const y1 = years.rows[0];
    const yearStart = new Date(y1.start_date as Date);
    const postDate = (i: number) =>
      new Date(
        Date.UTC(
          yearStart.getUTCFullYear(),
          yearStart.getUTCMonth(),
          yearStart.getUTCDate() + 30 + i,
        ),
      )
        .toISOString()
        .slice(0, 10);
    // some existing activity so the closing entry has content
    const base = await wf().rpc('zz_post_free', {
      p_actor_user_id: w.alice.id,
      p_corporation_id: corp,
      p_source_type: 'zz_free',
      p_request_id: crypto.randomUUID(),
      p_date: postDate(0),
      p_lines: [
        { system_key: 'salaries', debit: 300 },
        { system_key: 'accrued_liabilities', credit: 300 },
      ],
    });
    expect(base.error).toBeNull();
    const request = crypto.randomUUID();
    const calls = [
      (async () => {
        await sleep(20);
        return wf().rpc('close_fiscal_year', {
          p_actor_user_id: w.alice.id,
          p_corporation_id: corp,
          p_fiscal_year_id: y1.id,
          p_client_request_id: request,
        });
      })(),
      ...Array.from({ length: 12 }, (_, i) =>
        (async () => {
          await sleep(i * 6);
          return wf().rpc('zz_post_free', {
            p_actor_user_id: w.alice.id,
            p_corporation_id: corp,
            p_source_type: 'zz_free',
            p_request_id: crypto.randomUUID(),
            p_date: postDate(i + 1),
            p_lines: [
              { system_key: 'salaries', debit: 10 + i },
              { system_key: 'accrued_liabilities', credit: 10 + i },
            ],
          });
        })(),
      ),
    ];
    const [closeRes, ...postRes] = await Promise.all(calls);
    expect(closeRes?.error).toBeNull();
    for (const r of postRes) {
      if (r.error) expect(['NL010', 'NL011']).toContain(r.error.code);
    }
    const open = await db((c) =>
      c.query(
        `select coalesce(sum(l.debit - l.credit), 0)::numeric as net
         from ledger.journal_lines l join ledger.accounts a on a.corporation_id = l.corporation_id and a.id = l.account_id
         where l.corporation_id = $1 and l.entry_date between $2 and $3 and a.account_type in ('revenue', 'expense')`,
        [corp, y1.start_date, y1.end_date],
      ),
    );
    expect(Number(open.rows[0].net)).toBe(0);
    const books = await db((c) =>
      c.query(
        'select coalesce(sum(debit) - sum(credit), 0)::numeric as net from ledger.journal_lines where corporation_id = $1',
        [corp],
      ),
    );
    expect(Number(books.rows[0].net)).toBe(0);
    const year = await db((c) =>
      c.query('select status from ledger.fiscal_years where id = $1', [y1.id]),
    );
    expect(year.rows[0].status).toBe('closed');
  }, 60_000);
});

describe('close and reopen are idempotent under concurrency', () => {
  it('two parallel close calls with one request id both return the same closing record; two parallel reopens likewise', async () => {
    const corp = await newCorporation('Idempotent Close Corp');
    const year = await db((c) =>
      c.query(
        'select id from ledger.fiscal_years where corporation_id = $1 order by start_date limit 1',
        [corp],
      ),
    );
    const yearId = year.rows[0].id as string;
    const closeReq = crypto.randomUUID();
    const closeCall = () =>
      wf().rpc('close_fiscal_year', {
        p_actor_user_id: w.alice.id,
        p_corporation_id: corp,
        p_fiscal_year_id: yearId,
        p_client_request_id: closeReq,
      });
    const closes = await Promise.all([closeCall(), closeCall(), closeCall()]);
    expect(closes.map((r) => r.error?.message)).toEqual([undefined, undefined, undefined]);
    expect(new Set(closes.map((r) => r.data)).size).toBe(1);
    const reopenReq = crypto.randomUUID();
    const reopenCall = () =>
      wf().rpc('reopen_fiscal_year', {
        p_actor_user_id: w.alice.id,
        p_corporation_id: corp,
        p_fiscal_year_id: yearId,
        p_client_request_id: reopenReq,
        p_reason: 'parallel reopen test',
      });
    const reopens = await Promise.all([reopenCall(), reopenCall(), reopenCall()]);
    expect(reopens.map((r) => r.error?.message)).toEqual([undefined, undefined, undefined]);
    expect(new Set(reopens.map((r) => r.data)).size).toBe(1);
    const n = await db((c) =>
      c.query(
        'select count(*)::int as n from ledger.fiscal_year_closings where fiscal_year_id = $1',
        [yearId],
      ),
    );
    expect(n.rows[0].n).toBe(2);
  }, 60_000);
});

describe('immutability across transactions', () => {
  it('a line cannot be appended to an entry posted by an earlier transaction', async () => {
    const request = crypto.randomUUID();
    const posted = await manualPost(w.corpA, request, monthDate(0), 9);
    expect(posted.error).toBeNull();
    await db(async (c) => {
      await c.query('begin');
      try {
        await c.query('set local role nl_workflow');
        await c.query(`select set_config('app.actor_id', $1, true)`, [w.alice.id]);
        await expect(
          c.query(
            `insert into ledger.journal_lines (workspace_id, corporation_id, journal_entry_id, line_no, entry_date, account_id, debit)
             select e.workspace_id, e.corporation_id, e.id, 9, e.entry_date,
                    (select id from ledger.accounts a where a.corporation_id = e.corporation_id and a.system_key = 'share_capital'), 1
             from ledger.journal_entries e where e.id = $1`,
            [posted.data],
          ),
        ).rejects.toMatchObject({ code: '42501' });
      } finally {
        await c.query('rollback');
      }
    });
  });

  it('the posted entry still balances after the attempted tampering', async () => {
    const r = await db((c) =>
      c.query(
        `select (select count(*) from (select journal_entry_id from ledger.journal_lines where corporation_id = $1
                 group by journal_entry_id having sum(debit) <> sum(credit)) x)::int as unbalanced`,
        [w.corpA],
      ),
    );
    expect(r.rows[0].unbalanced).toBe(0);
  });
});
