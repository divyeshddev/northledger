// Cross-tenant tests through REAL authenticated HTTP requests (PostgREST with real sessions), complementing the pgTAP suites
// that run as database roles. Two independent tenants; ids, workspaces and corporations are guessed and swapped; a removed
// member's token minted BEFORE the removal is replayed; MFA is enrolled for real.
import { beforeAll, describe, expect, it } from 'vitest';
import {
  backdateFactor,
  buildTwoTenants,
  createUser,
  inviteAndAccept,
  jwtPayload,
  signInAgain,
  signInWithTotp,
  upgradeToAal2,
  waitForMail,
  type TestUser,
  type World,
} from './harness';

let w: World;
let docA: string;

beforeAll(async () => {
  w = await buildTwoTenants();
  const d = await w.alice.client.rpc('create_document', {
    p_corporation_id: w.corpA,
    p_file_name: 'a.pdf',
    p_content_type: 'application/pdf',
    p_file_size: 5,
  });
  docA = (d.data as { document_id: string }[])[0]!.document_id;
});

describe('reads', () => {
  it("each tenant sees only its own rows in every table; another tenant's id returns nothing", async () => {
    for (const t of [
      'workspaces',
      'corporations',
      'workspace_members',
      'corporation_members',
      'workspace_entitlements',
      'documents',
    ]) {
      const a = await w.alice.client.from(t).select('*');
      const b = await w.bob.client.from(t).select('*');
      expect(a.error, t).toBeNull();
      expect(JSON.stringify(a.data)).not.toContain(w.wsB);
      expect(JSON.stringify(b.data)).not.toContain(w.wsA);
    }
    expect((await w.bob.client.from('documents').select('*').eq('id', docA)).data).toEqual([]);
    expect((await w.bob.client.from('corporations').select('*').eq('id', w.corpA)).data).toEqual(
      [],
    );
    expect((await w.bob.client.from('workspaces').select('*').eq('id', w.wsA)).data).toEqual([]);
    expect(
      (await w.bob.client.from('audit_log_view').select('*').eq('workspace_id', w.wsA)).data,
    ).toEqual([]);
  });

  it('embedded resources cannot reach across tenants (PostgREST resource embedding follows RLS)', async () => {
    const r = await w.bob.client
      .from('workspaces')
      .select('id, corporations(id, documents:documents(id))');
    expect(JSON.stringify(r.data)).not.toContain(w.corpA);
    expect(JSON.stringify(r.data)).not.toContain(docA);
  });

  it('invitations expose no token or hash to anyone', async () => {
    await w.alice.client.rpc('invite_member', {
      p_workspace_id: w.wsA,
      p_email: 'someone@example.test',
      p_role: 'viewer',
    });
    const sel = await w.alice.client.from('invitations').select('*');
    expect(sel.error?.code).toBe('42501'); // select * includes token_hash, which is not granted
    const ok = await w.alice.client.from('invitations').select('id, email, role, status');
    expect(ok.data?.length).toBeGreaterThan(0);
    expect(JSON.stringify(ok.data)).not.toMatch(/[0-9a-f]{64}/);
  });
});

describe('writes', () => {
  it('direct INSERT, UPDATE and DELETE over REST are refused for every tenant table', async () => {
    const attempts: [
      string,
      () => PromiseLike<{ error: { code?: string } | null; data?: unknown }>,
    ][] = [
      [
        'insert workspace_members',
        () =>
          w.bob.client
            .from('workspace_members')
            .insert({ workspace_id: w.wsA, user_id: w.bob.id, role: 'owner' }),
      ],
      [
        'insert corporation_members',
        () =>
          w.bob.client.from('corporation_members').insert({
            workspace_id: w.wsB,
            corporation_id: w.corpB,
            user_id: w.bob.id,
            workspace_member_id: w.bob.id,
            role: 'owner',
          }),
      ],
      [
        'insert corporations',
        () =>
          w.bob.client.from('corporations').insert({
            workspace_id: w.wsA,
            legal_name: 'x',
            fiscal_year_end_month: 12,
            fiscal_year_end_day: 31,
          }),
      ],
      [
        'insert documents',
        () =>
          w.bob.client.from('documents').insert({
            corporation_id: w.corpA,
            file_name: 'x.pdf',
            content_type: 'application/pdf',
            file_size: 5,
          }),
      ],
      [
        'update workspace_members (escalate)',
        () =>
          w.bob.client.from('workspace_members').update({ role: 'owner' }).eq('user_id', w.bob.id),
      ],
      [
        'update corporations',
        () => w.bob.client.from('corporations').update({ legal_name: 'hacked' }).eq('id', w.corpA),
      ],
      [
        'update workspaces',
        () => w.bob.client.from('workspaces').update({ name: 'hacked' }).eq('id', w.wsA),
      ],
      ['delete corporations', () => w.bob.client.from('corporations').delete().eq('id', w.corpA)],
      ['delete documents', () => w.bob.client.from('documents').delete().eq('id', docA)],
      [
        'delete audit',
        () => w.bob.client.from('audit_log_view').delete().eq('workspace_id', w.wsA),
      ],
    ];
    for (const [label, run] of attempts) {
      const r = await run();
      expect(r.error?.code, label).toBe('42501');
    }
    // and nothing changed
    expect(
      (await w.alice.client.from('corporations').select('legal_name').eq('id', w.corpA)).data,
    ).toEqual([{ legal_name: 'Workspace A Corp' }]);
  });

  it('swapping workspace, corporation and record ids in RPC calls fails with "not found"', async () => {
    const calls = await Promise.all([
      w.bob.client.rpc('create_corporation', { p_workspace_id: w.wsA, p_legal_name: 'Evil' }),
      w.bob.client.rpc('create_document', {
        p_corporation_id: w.corpA,
        p_file_name: 'x.pdf',
        p_content_type: 'application/pdf',
        p_file_size: 5,
      }),
      w.bob.client.rpc('invite_member', {
        p_workspace_id: w.wsA,
        p_email: 'x@example.test',
        p_role: 'viewer',
      }),
      w.bob.client.rpc('update_corporation_settings', {
        p_corporation_id: w.corpA,
        p_patch: { legal_name: 'x' },
      }),
      w.bob.client.rpc('update_workspace', { p_workspace_id: w.wsA, p_name: 'x' }),
      w.bob.client.rpc('remove_member', { p_workspace_id: w.wsA, p_user_id: w.alice.id }),
      w.bob.client.rpc('transfer_ownership', { p_workspace_id: w.wsA, p_to_user_id: w.bob.id }),
      w.bob.client.rpc('close_workspace', { p_workspace_id: w.wsA }),
    ]);
    for (const c of calls) expect(c.error?.code).toBe('P0002');
  });

  it('a user can change only their own profile fields', async () => {
    const own = await w.bob.client
      .from('profiles')
      .update({ full_name: 'Bob B.' })
      .eq('id', w.bob.id)
      .select('id');
    expect(own.data).toHaveLength(1);
    const other = await w.bob.client
      .from('profiles')
      .update({ full_name: 'Pwned' })
      .eq('id', w.alice.id)
      .select('id');
    expect(other.data).toEqual([]);
    expect(
      (await w.bob.client.from('profiles').update({ email: 'x@y.zz' }).eq('id', w.bob.id)).error
        ?.code,
    ).toBe('42501');
  });
});

describe('a removed member loses access immediately, with a token minted before the removal', () => {
  let carol: TestUser;
  let stale: string;
  it('carol joins, reads, is removed, and the very same access token reads nothing', async () => {
    carol = await createUser('carol');
    await inviteAndAccept(w.alice, w.wsA, carol, 'admin');
    stale = carol.accessToken;
    expect((await carol.client.from('corporations').select('id')).data).toHaveLength(1);
    expect((await carol.client.from('documents').select('id')).data).toHaveLength(1);
    const rm = await w.alice.client.rpc('remove_member', {
      p_workspace_id: w.wsA,
      p_user_id: carol.id,
    });
    expect(rm.error).toBeNull();
    // the SAME client, the SAME (still unexpired) access token
    expect(jwtPayload(stale).exp as number).toBeGreaterThan(Date.now() / 1000);
    expect((await carol.client.auth.getSession()).data.session?.access_token).toBe(stale);
    expect((await carol.client.from('corporations').select('id')).data).toEqual([]);
    expect((await carol.client.from('documents').select('id')).data).toEqual([]);
    expect((await carol.client.from('workspaces').select('id')).data).toEqual([]);
    expect(
      (
        await carol.client.rpc('create_document', {
          p_corporation_id: w.corpA,
          p_file_name: 'x.pdf',
          p_content_type: 'application/pdf',
          p_file_size: 5,
        })
      ).error?.code,
    ).toBe('P0002');
  });
});

describe('a user in two workspaces: the database shows both, requests name one', () => {
  it('ivan is a bookkeeper in A and an accountant in B: each corporation query returns only the corporation asked for', async () => {
    const ivan = await createUser('ivan');
    await inviteAndAccept(w.alice, w.wsA, ivan, 'bookkeeper');
    await inviteAndAccept(w.bob, w.wsB, ivan, 'accountant');
    const all = await ivan.client.from('corporations').select('id, workspace_id');
    expect(all.data).toHaveLength(2);
    const onlyA = await ivan.client.from('corporations').select('id').eq('id', w.corpA);
    expect(onlyA.data).toEqual([{ id: w.corpA }]);
    const docsOfB = await ivan.client.from('documents').select('id').eq('corporation_id', w.corpB);
    expect(docsOfB.data).toEqual([]); // B has no documents, and A's are not returned under B's id
  });
});

describe('MFA gate (real TOTP): an authenticator enrolled just now does not open it', () => {
  let owner: TestUser;
  let successor: TestUser;
  let ws: string;

  it('without any authenticator the gate refuses and says what to do', async () => {
    owner = await createUser('mfa-owner');
    successor = await createUser('mfa-next');
    ws = (await owner.client.rpc('create_workspace', { p_name: 'MFA Co' })).data as string;
    await owner.client.rpc('create_corporation', { p_workspace_id: ws, p_legal_name: 'MFA Corp' });
    await inviteAndAccept(owner, ws, successor, 'admin');
    expect(jwtPayload(owner.accessToken).aal).toBe('aal1');
    const t = await owner.client.rpc('transfer_ownership', {
      p_workspace_id: ws,
      p_to_user_id: successor.id,
    });
    expect(t.error?.code).toBe('NL001');
    expect(t.error?.message).toContain('Set up an authenticator');
    expect((await owner.client.rpc('close_workspace', { p_workspace_id: ws })).error?.code).toBe(
      'NL001',
    );
  });

  it('THE ATTACK: a password session enrols its own authenticator and tries at once: refused (NL003)', async () => {
    owner = await upgradeToAal2(owner);
    expect(jwtPayload(owner.accessToken).aal).toBe('aal2');
    const t = await owner.client.rpc('transfer_ownership', {
      p_workspace_id: ws,
      p_to_user_id: successor.id,
    });
    expect(t.error?.code).toBe('NL003');
    expect((await owner.client.rpc('close_workspace', { p_workspace_id: ws })).error?.code).toBe(
      'NL003',
    );
  });

  it('signing out and back in with the new authenticator does not help either', async () => {
    const again = await signInWithTotp(owner);
    expect(jwtPayload(again.accessToken).aal).toBe('aal2');
    expect(
      (
        await again.client.rpc('transfer_ownership', {
          p_workspace_id: ws,
          p_to_user_id: successor.id,
        })
      ).error?.code,
    ).toBe('NL003');
  });

  it('once the authenticator is over 24 hours old, the same aal2 session passes', async () => {
    await backdateFactor(owner.factor!.id);
    const again = await signInWithTotp(owner);
    const r = await again.client.rpc('transfer_ownership', {
      p_workspace_id: ws,
      p_to_user_id: successor.id,
    });
    expect(r.error).toBeNull();
    const members = await successor.client
      .from('workspace_members')
      .select('user_id, role')
      .eq('workspace_id', ws);
    expect(members.data?.find((m) => m.user_id === successor.id)?.role).toBe('owner');
    expect(members.data?.find((m) => m.user_id === owner.id)?.role).toBe('admin');
    // a fresh password sign-in is aal1 again: the privilege does not outlive the verified session
    expect(jwtPayload((await signInAgain(owner)).accessToken).aal).toBe('aal1');
  });

  it('the account holder is emailed when an authenticator is added (so the delay can be noticed)', async () => {
    const u = await createUser('mfa-mail');
    await upgradeToAal2(u);
    const subject = await waitForMail(u.email, /verification method/i);
    expect(subject, 'no MFA-enrolment notification email arrived in Mailpit').toBeDefined();
  });
});
