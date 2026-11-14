// @vitest-environment node
// The /api/v1 skeleton against the real local stack with real sign-ins: authentication, tenant resolution (404 for ids that
// are not yours), role checks, validation, CSRF for cookie sessions, rate limiting, documents end to end, invitations.
import { beforeAll, describe, expect, it } from 'vitest';
import { admin, call, createUser, type TestUser } from '@/test/api-harness';
import { GET as health } from '@/app/api/v1/health/route';
import { GET as me } from '@/app/api/v1/me/route';
import { POST as authEvent } from '@/app/api/v1/auth/events/route';
import { GET as listWorkspaces, POST as createWorkspace } from '@/app/api/v1/workspaces/route';
import { PATCH as patchWorkspace } from '@/app/api/v1/workspaces/[workspaceId]/route';
import {
  GET as listCorporations,
  POST as createCorporation,
} from '@/app/api/v1/workspaces/[workspaceId]/corporations/route';
import { GET as listMembers } from '@/app/api/v1/workspaces/[workspaceId]/members/route';
import {
  PATCH as patchMember,
  DELETE as removeMember,
} from '@/app/api/v1/workspaces/[workspaceId]/members/[userId]/route';
import {
  GET as listInvitations,
  POST as invite,
} from '@/app/api/v1/workspaces/[workspaceId]/invitations/route';
import { DELETE as revokeInvitation } from '@/app/api/v1/workspaces/[workspaceId]/invitations/[invitationId]/route';
import { POST as acceptInvitation } from '@/app/api/v1/invitations/accept/route';
import { POST as transfer } from '@/app/api/v1/workspaces/[workspaceId]/transfer-ownership/route';
import {
  GET as getCorporation,
  PATCH as patchCorporation,
} from '@/app/api/v1/corporations/[corporationId]/route';
import {
  GET as listDocuments,
  POST as createDocument,
} from '@/app/api/v1/corporations/[corporationId]/documents/route';
import { POST as finalize } from '@/app/api/v1/corporations/[corporationId]/documents/[documentId]/finalize/route';
import { GET as download } from '@/app/api/v1/corporations/[corporationId]/documents/[documentId]/download/route';
import { GET as auditLog } from '@/app/api/v1/corporations/[corporationId]/audit-log/route';

let alice: TestUser, bob: TestUser, bookkeeper: TestUser, viewer: TestUser, adminUser: TestUser;
let wsA: string, wsB: string, corpA: string, corpB: string;

async function setup() {
  const users = await Promise.all(
    ['alice', 'bob', 'bookkeeper', 'viewer', 'admin'].map(createUser),
  );
  [alice, bob, bookkeeper, viewer, adminUser] = users as [
    TestUser,
    TestUser,
    TestUser,
    TestUser,
    TestUser,
  ];
  const mk = async (u: TestUser, name: string) => {
    const w = await call(createWorkspace, 'POST', '/workspaces', {
      token: u.token,
      body: { name },
    });
    expect(w.status).toBe(201);
    const c = await call(createCorporation, 'POST', `/workspaces/${w.json.id}/corporations`, {
      token: u.token,
      params: { workspaceId: w.json.id },
      body: { legalName: `${name} Corp` },
    });
    expect(c.status).toBe(201);
    return [w.json.id as string, c.json.id as string] as const;
  };
  [wsA, corpA] = await mk(alice, 'Workspace A');
  [wsB, corpB] = await mk(bob, 'Workspace B');
  for (const [u, role] of [
    [bookkeeper, 'bookkeeper'],
    [viewer, 'viewer'],
    [adminUser, 'admin'],
  ] as const) {
    const inv = await call(invite, 'POST', `/workspaces/${wsA}/invitations`, {
      token: alice.token,
      params: { workspaceId: wsA },
      body: { email: u.email, role },
    });
    expect(inv.status).toBe(201);
    const acc = await call(acceptInvitation, 'POST', '/invitations/accept', {
      token: u.token,
      body: { token: inv.json.token },
    });
    expect(acc.status).toBe(200);
  }
}

beforeAll(setup, 120_000);

const pdfBytes = () => new Blob([Buffer.from('%PDF-1.4\n%test\n')], { type: 'application/pdf' });

describe('authentication', () => {
  it('health is public; every other route refuses a request with no token (401)', async () => {
    expect((await call(health, 'GET', '/health')).status).toBe(200);
    const guarded = [
      [me, 'GET', '/me', {}],
      [listWorkspaces, 'GET', '/workspaces', {}],
      [createWorkspace, 'POST', '/workspaces', {}],
      [listCorporations, 'GET', '/x', { workspaceId: wsA }],
      [listMembers, 'GET', '/x', { workspaceId: wsA }],
      [getCorporation, 'GET', '/x', { corporationId: corpA }],
      [listDocuments, 'GET', '/x', { corporationId: corpA }],
      [auditLog, 'GET', '/x', { corporationId: corpA }],
      [acceptInvitation, 'POST', '/x', {}],
      [authEvent, 'POST', '/x', {}],
    ] as const;
    for (const [h, m, p, params] of guarded) {
      const r = await call(h, m, p, { params: { ...params } });
      expect(r.status, `${m} ${p}`).toBe(401);
      expect(r.json.code).toBe('unauthenticated');
    }
  });

  it('refuses malformed, tampered, anonymous and secret-key bearer tokens', async () => {
    const [h, p, s] = alice.token.split('.');
    const tampered = `${h}.${Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p!, 'base64url').toString()), sub: bob.id })).toString('base64url')}.${s}`;
    for (const t of [
      'garbage',
      alice.token + 'x',
      tampered,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      process.env.SUPABASE_SECRET_KEY!,
    ]) {
      expect((await call(me, 'GET', '/me', { token: t })).status, t.slice(0, 20)).toBe(401);
    }
    expect((await call(me, 'GET', '/me', { headers: { authorization: 'Basic abc' } })).status).toBe(
      401,
    );
  });

  it("me returns the caller's own memberships only", async () => {
    const r = await call(me, 'GET', '/me', { token: alice.token });
    expect(r.status).toBe(200);
    expect(r.json.user.id).toBe(alice.id);
    expect(r.json.workspaces.map((w: { id: string }) => w.id)).toEqual([wsA]);
    expect(JSON.stringify(r.json)).not.toContain(wsB);
    expect(r.headers.get('x-request-id')).toBeTruthy();
  });

  it('records a sign-in for the verified caller; the actor in the body is ignored', async () => {
    const r = await call(authEvent, 'POST', '/auth/events', {
      token: alice.token,
      body: { event: 'sign_in', actorUserId: bob.id },
    });
    expect(r.status).toBe(201);
    const bobsEvents = await bob.client
      .from('audit_log_view')
      .select('action')
      .eq('entity_type', 'session');
    expect(bobsEvents.data).toEqual([]);
    const mine = await alice.client
      .from('audit_log_view')
      .select('action')
      .eq('action', 'auth.sign_in');
    expect(mine.data?.length).toBeGreaterThan(0);
  });
});

describe('tenant resolution: ids are requests, not facts', () => {
  it('the owner reaches their corporation; another tenant gets 404 (never 403); random and malformed ids get 404', async () => {
    expect(
      (
        await call(getCorporation, 'GET', '/c', {
          token: alice.token,
          params: { corporationId: corpA },
        })
      ).status,
    ).toBe(200);
    const other = await call(getCorporation, 'GET', '/c', {
      token: bob.token,
      params: { corporationId: corpA },
    });
    expect(other.status).toBe(404);
    expect(other.json.code).toBe('not_found');
    expect(
      (
        await call(getCorporation, 'GET', '/c', {
          token: bob.token,
          params: { corporationId: crypto.randomUUID() },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call(getCorporation, 'GET', '/c', {
          token: bob.token,
          params: { corporationId: "x' or 1=1 --" },
        })
      ).status,
    ).toBe(404);
  });

  it('a corporation id in a header or the body is ignored: only the path names the tenant', async () => {
    const r = await call(listDocuments, 'GET', '/c', {
      token: bob.token,
      params: { corporationId: corpB },
      headers: { 'x-corporation-id': corpA },
    });
    expect(r.status).toBe(200);
    expect(r.json.items).toEqual([]);
    const probe = await call(listDocuments, 'GET', '/c', {
      token: bob.token,
      params: { corporationId: corpA },
      headers: { 'x-corporation-id': corpB },
    });
    expect(probe.status).toBe(404);
  });

  it("every workspace-scoped and corporation-scoped route returns 404 for another tenant's ids", async () => {
    const W = { workspaceId: wsA };
    const C = { corporationId: corpA };
    const rs = await Promise.all([
      call(listCorporations, 'GET', '/', { token: bob.token, params: W }),
      call(createCorporation, 'POST', '/', {
        token: bob.token,
        params: W,
        body: { legalName: 'Evil' },
      }),
      call(listMembers, 'GET', '/', { token: bob.token, params: W }),
      call(listInvitations, 'GET', '/', { token: bob.token, params: W }),
      call(invite, 'POST', '/', {
        token: bob.token,
        params: W,
        body: { email: 'x@example.test', role: 'viewer' },
      }),
      call(patchWorkspace, 'PATCH', '/', { token: bob.token, params: W, body: { name: 'x' } }),
      call(patchMember, 'PATCH', '/', {
        token: bob.token,
        params: { ...W, userId: alice.id },
        body: { role: 'viewer' },
      }),
      call(removeMember, 'DELETE', '/', { token: bob.token, params: { ...W, userId: alice.id } }),
      call(transfer, 'POST', '/', { token: bob.token, params: W, body: { toUserId: bob.id } }),
      call(patchCorporation, 'PATCH', '/', {
        token: bob.token,
        params: C,
        body: { legalName: 'x' },
      }),
      call(createDocument, 'POST', '/', {
        token: bob.token,
        params: C,
        body: { fileName: 'a.pdf', contentType: 'application/pdf', fileSize: 5 },
      }),
      call(auditLog, 'GET', '/', { token: bob.token, params: C }),
    ]);
    for (const r of rs) expect(r.status).toBe(404);
  });
});

describe('roles', () => {
  it('a viewer reads but cannot write; a bookkeeper writes documents but cannot change roles or settings', async () => {
    const C = { corporationId: corpA };
    expect(
      (await call(getCorporation, 'GET', '/', { token: viewer.token, params: C })).status,
    ).toBe(200);
    expect(
      (
        await call(createDocument, 'POST', '/', {
          token: viewer.token,
          params: C,
          body: { fileName: 'a.pdf', contentType: 'application/pdf', fileSize: 5 },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call(patchCorporation, 'PATCH', '/', {
          token: viewer.token,
          params: C,
          body: { operatingName: 'x' },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call(patchCorporation, 'PATCH', '/', {
          token: bookkeeper.token,
          params: C,
          body: { operatingName: 'x' },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call(listMembers, 'GET', '/', {
          token: bookkeeper.token,
          params: { workspaceId: wsA },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call(invite, 'POST', '/', {
          token: bookkeeper.token,
          params: { workspaceId: wsA },
          body: { email: 'q@example.test', role: 'viewer' },
        })
      ).status,
    ).toBe(403);
    expect((await call(auditLog, 'GET', '/', { token: bookkeeper.token, params: C })).status).toBe(
      403,
    );
    expect(
      (
        await call(createDocument, 'POST', '/', {
          token: bookkeeper.token,
          params: C,
          body: { fileName: 'b.pdf', contentType: 'application/pdf', fileSize: 5 },
        })
      ).status,
    ).toBe(201);
  });

  it('an admin cannot invite an admin, transfer ownership or close the workspace; the owner can invite an admin', async () => {
    const W = { workspaceId: wsA };
    expect(
      (
        await call(invite, 'POST', '/', {
          token: adminUser.token,
          params: W,
          body: { email: 'a2@example.test', role: 'admin' },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call(transfer, 'POST', '/', {
          token: adminUser.token,
          params: W,
          body: { toUserId: adminUser.id },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call(invite, 'POST', '/', {
          token: adminUser.token,
          params: W,
          body: { email: 'v2@example.test', role: 'viewer' },
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await call(patchMember, 'PATCH', '/', {
          token: adminUser.token,
          params: { ...W, userId: alice.id },
          body: { role: 'viewer' },
        })
      ).status,
    ).toBe(403);
  });

  it('transfer_ownership and close need MFA: the API reports mfa_required', async () => {
    const r = await call(transfer, 'POST', '/', {
      token: alice.token,
      params: { workspaceId: wsA },
      body: { toUserId: adminUser.id },
    });
    expect(r.status).toBe(403);
    expect(r.json.code).toBe('mfa_required');
  });
});

describe('validation and error format', () => {
  it('rejects bad input with a plain-language message and the shared error shape', async () => {
    const W = { workspaceId: wsA };
    const bad = await call(createCorporation, 'POST', '/', {
      token: alice.token,
      params: W,
      body: { legalName: '', businessNumber: 'abc' },
    });
    expect(bad.status).toBe(400);
    expect(bad.json).toMatchObject({ code: 'invalid_request' });
    expect(typeof bad.json.message).toBe('string');
    expect(bad.json.requestId).toBeTruthy();
    expect(
      (await call(createWorkspace, 'POST', '/', { token: alice.token, rawBody: '{not json' }))
        .status,
    ).toBe(400);
    expect(
      (
        await call(createWorkspace, 'POST', '/', {
          token: alice.token,
          body: { name: 'x'.repeat(101) },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call(patchCorporation, 'PATCH', '/', {
          token: alice.token,
          params: { corporationId: corpA },
          body: { id: 'x', workspace_id: wsB },
        })
      ).status,
    ).toBe(400); // strict: no mass assignment
    expect(
      (
        await call(createDocument, 'POST', '/', {
          token: alice.token,
          params: { corporationId: corpA },
          body: { fileName: '../x.pdf', contentType: 'application/pdf', fileSize: 5 },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call(createDocument, 'POST', '/', {
          token: alice.token,
          params: { corporationId: corpA },
          body: { fileName: 'x.exe', contentType: 'application/x-msdownload', fileSize: 5 },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call(createDocument, 'POST', '/', {
          token: alice.token,
          params: { corporationId: corpA },
          body: { fileName: 'x.pdf', contentType: 'application/pdf', fileSize: 20 * 1024 * 1024 },
        })
      ).status,
    ).toBe(400);
  });

  it('database rule failures come back as a generic 400 with no SQL', async () => {
    const r = await call(patchCorporation, 'PATCH', '/', {
      token: alice.token,
      params: { corporationId: corpA },
      body: { fiscalYearEndMonth: 2, fiscalYearEndDay: 30 },
    });
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.json)).not.toMatch(/violates|constraint|relation|corporations_/);
  });

  it('a corporation setting change is audited and visible to the owner', async () => {
    const p = await call(patchCorporation, 'PATCH', '/', {
      token: alice.token,
      params: { corporationId: corpA },
      body: { operatingName: 'Alice Ops' },
    });
    expect(p.status).toBe(200);
    const log = await call(auditLog, 'GET', '/', {
      token: alice.token,
      params: { corporationId: corpA },
    });
    expect(log.status).toBe(200);
    expect(log.json.items.map((i: { action: string }) => i.action)).toContain(
      'corporation.updated',
    );
  });
});

describe('cookie sessions need a same-origin request (CSRF)', () => {
  it('a cookie-authenticated mutation without same-origin evidence is refused; with it, accepted', async () => {
    const cookie = await alice.cookieHeader();
    expect((await call(me, 'GET', '/me', { cookie })).status).toBe(200);
    const blocked = await call(createWorkspace, 'POST', '/workspaces', {
      cookie,
      body: { name: 'CSRF Co' },
    });
    expect(blocked.status).toBe(403);
    expect(blocked.json.code).toBe('cross_site_request');
    expect(
      (
        await call(createWorkspace, 'POST', '/workspaces', {
          cookie,
          body: { name: 'CSRF Co' },
          headers: { 'sec-fetch-site': 'cross-site' },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call(createWorkspace, 'POST', '/workspaces', {
          cookie,
          body: { name: 'Same Origin Co' },
          headers: { 'sec-fetch-site': 'same-origin' },
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await call(createWorkspace, 'POST', '/workspaces', {
          token: alice.token,
          body: { name: 'Bearer Co' },
        })
      ).status,
    ).toBe(201); // bearer is exempt
  });
});

describe('what logging out does and does not do', () => {
  it('signing out revokes the refresh token, but an already-issued access token stays valid until it expires (documented limitation)', async () => {
    const u = await createUser('signout');
    expect((await call(me, 'GET', '/me', { token: u.token })).status).toBe(200);
    expect((await u.client.auth.signOut()).error).toBeNull();
    // getClaims() verifies the signature locally, so the old access token still passes until its expiry (<= 1 hour).
    expect((await call(me, 'GET', '/me', { token: u.token })).status).toBe(200);
    // ...but it carries no tenant authority beyond live membership, and a new session cannot be made from it
    const refresh = await u.client.auth.refreshSession();
    expect(refresh.error).not.toBeNull();
  });
});

describe('invitations over the API', () => {
  it('the token appears only in the creation response; acceptance needs the matching verified account', async () => {
    const W = { workspaceId: wsA };
    const target = await createUser('invitee');
    const stranger = await createUser('stranger');
    const inv = await call(invite, 'POST', '/', {
      token: alice.token,
      params: W,
      body: { email: target.email, role: 'viewer' },
    });
    expect(inv.status).toBe(201);
    const list = await call(listInvitations, 'GET', '/', { token: alice.token, params: W });
    expect(JSON.stringify(list.json)).not.toContain(inv.json.token);
    expect(
      (
        await call(acceptInvitation, 'POST', '/', {
          token: stranger.token,
          body: { token: inv.json.token },
        })
      ).json.code,
    ).toBe('invalid_invitation');
    expect(
      (await call(acceptInvitation, 'POST', '/', { token: target.token, body: { token: 'nope' } }))
        .status,
    ).toBe(400);
    expect(
      (
        await call(acceptInvitation, 'POST', '/', {
          token: target.token,
          body: { token: inv.json.token },
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await call(acceptInvitation, 'POST', '/', {
          token: target.token,
          body: { token: inv.json.token },
        })
      ).status,
    ).toBe(400); // single use
  });

  it('an owner can revoke a pending invitation; the token then fails', async () => {
    const W = { workspaceId: wsA };
    const t = await createUser('revokee');
    const inv = await call(invite, 'POST', '/', {
      token: alice.token,
      params: W,
      body: { email: t.email, role: 'viewer' },
    });
    expect(
      (
        await call(revokeInvitation, 'DELETE', '/', {
          token: alice.token,
          params: { ...W, invitationId: inv.json.id },
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await call(acceptInvitation, 'POST', '/', {
          token: t.token,
          body: { token: inv.json.token },
        })
      ).status,
    ).toBe(400);
  });

  it('invitation acceptance is rate limited per user', async () => {
    const u = await createUser('guesser');
    const codes: number[] = [];
    for (let i = 0; i < 12; i++)
      codes.push(
        (
          await call(acceptInvitation, 'POST', '/', {
            token: u.token,
            body: { token: 'a'.repeat(64) },
          })
        ).status,
      );
    expect(codes.slice(0, 10).every((c) => c === 400)).toBe(true);
    expect(codes.slice(10)).toEqual([429, 429]);
  });
});

describe('documents end to end', () => {
  it('create → signed upload → finalize (server verifies the bytes) → list → signed download', async () => {
    const C = { corporationId: corpA };
    const c = await call(createDocument, 'POST', '/', {
      token: alice.token,
      params: C,
      body: {
        fileName: 'receipt.pdf',
        contentType: 'application/pdf',
        fileSize: 15,
        documentType: 'receipt',
      },
    });
    expect(c.status).toBe(201);
    expect(c.json.upload.path.startsWith(`${wsA}/${corpA}/${c.json.id}/`)).toBe(true);
    const up = await alice.client.storage
      .from('documents')
      .uploadToSignedUrl(c.json.upload.path, c.json.upload.token, pdfBytes(), {
        contentType: 'application/pdf',
      });
    expect(up.error).toBeNull();
    expect(
      (await call(listDocuments, 'GET', '/', { token: alice.token, params: C })).json.items.map(
        (d: { id: string }) => d.id,
      ),
    ).not.toContain(c.json.id); // pending is not listed
    expect(
      (
        await call(finalize, 'POST', '/', {
          token: alice.token,
          params: { ...C, documentId: c.json.id },
        })
      ).status,
    ).toBe(200);
    expect(
      (await call(listDocuments, 'GET', '/', { token: alice.token, params: C })).json.items.map(
        (d: { id: string }) => d.id,
      ),
    ).toContain(c.json.id);
    const dl = await call(download, 'GET', '/', {
      token: alice.token,
      params: { ...C, documentId: c.json.id },
    });
    expect(dl.status).toBe(200);
    const bytes = await (await fetch(dl.json.url)).text();
    expect(bytes.startsWith('%PDF-')).toBe(true);
    // another tenant and a viewer (sensitive document) cannot download or finalize
    expect(
      (
        await call(download, 'GET', '/', {
          token: bob.token,
          params: { ...C, documentId: c.json.id },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call(download, 'GET', '/', {
          token: viewer.token,
          params: { ...C, documentId: c.json.id },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call(finalize, 'POST', '/', {
          token: bob.token,
          params: { ...C, documentId: c.json.id },
        })
      ).status,
    ).toBe(404);
  });

  it('a file whose bytes do not match its declared type is rejected and deleted', async () => {
    const C = { corporationId: corpA };
    const c = await call(createDocument, 'POST', '/', {
      token: alice.token,
      params: C,
      body: { fileName: 'fake.pdf', contentType: 'application/pdf', fileSize: 12 },
    });
    const html = new Blob([Buffer.from('<html>evil</html>')], { type: 'application/pdf' });
    expect(
      (
        await alice.client.storage
          .from('documents')
          .uploadToSignedUrl(c.json.upload.path, c.json.upload.token, html, {
            contentType: 'application/pdf',
          })
      ).error,
    ).toBeNull();
    const f = await call(finalize, 'POST', '/', {
      token: alice.token,
      params: { ...C, documentId: c.json.id },
    });
    expect(f.status).toBe(400);
    const row = await admin().schema('public').from('documents').select('status'); // the secret key has no table access
    expect(row.error?.code).toBe('42501');
    expect(
      (await alice.client.from('documents').select('status').eq('id', c.json.id).single()).data
        ?.status,
    ).toBe('rejected');
    const gone = await admin().storage.from('documents').download(c.json.upload.path);
    expect(gone.error).not.toBeNull();
  });

  it('finalizing without an upload fails cleanly', async () => {
    const C = { corporationId: corpA };
    const c = await call(createDocument, 'POST', '/', {
      token: alice.token,
      params: C,
      body: { fileName: 'never.pdf', contentType: 'application/pdf', fileSize: 12 },
    });
    expect(
      (
        await call(finalize, 'POST', '/', {
          token: alice.token,
          params: { ...C, documentId: c.json.id },
        })
      ).status,
    ).toBe(400);
  });
});
