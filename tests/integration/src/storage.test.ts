// Spike 5: signed upload URLs versus storage RLS, createSignedUploadUrl behaviour, and the tenant-aware read policy,
// over HTTP with real sessions. The flow mirrors the API: the DATABASE makes the path (create_document); the server
// (secret key) mints a signed upload URL for exactly that path; the client uploads; the server verifies and finalizes.
import { beforeAll, describe, expect, it } from 'vitest';
import {
  adminClient,
  buildTwoTenants,
  createUser,
  inviteAndAccept,
  type World,
  type TestUser,
} from './harness';

const pdf = () => new Blob([Buffer.from('%PDF-1.4\n% test file\n')], { type: 'application/pdf' });
let w: World;
let viewer: TestUser;
let path: string;
let docId: string;
let uploadToken: string;
const svc = adminClient();

async function newDocument(u: TestUser, corp: string, sensitive = true) {
  const r = await u.client.rpc('create_document', {
    p_corporation_id: corp,
    p_file_name: 'receipt.pdf',
    p_content_type: 'application/pdf',
    p_file_size: 21,
    p_is_sensitive: sensitive,
  });
  expect(r.error).toBeNull();
  const row = (r.data as { document_id: string; storage_path: string }[])[0]!;
  return { id: row.document_id, path: row.storage_path };
}

beforeAll(async () => {
  w = await buildTwoTenants();
  viewer = await createUser('viewer');
  await inviteAndAccept(w.alice, w.wsA, viewer, 'viewer');
});

describe('upload', () => {
  it("the database generates the path; its prefix is the row's own workspace, corporation and document ids", async () => {
    const d = await newDocument(w.alice, w.corpA);
    docId = d.id;
    path = d.path;
    expect(path.startsWith(`${w.wsA}/${w.corpA}/${docId}/`)).toBe(true);
    expect(path).toMatch(/\.pdf$/);
  });

  it('a user token cannot create a signed upload URL or upload directly (no INSERT policy)', async () => {
    const s = await w.alice.client.storage.from('documents').createSignedUploadUrl(path);
    expect(s.error).not.toBeNull();
    const up = await w.alice.client.storage
      .from('documents')
      .upload(path, pdf(), { contentType: 'application/pdf' });
    expect(up.error).not.toBeNull();
    const other = await w.bob.client.storage
      .from('documents')
      .upload(path, pdf(), { contentType: 'application/pdf' });
    expect(other.error).not.toBeNull();
  });

  it('the server mints a signed upload URL (secret key) and the upload lands at that exact path', async () => {
    const s = await svc.storage.from('documents').createSignedUploadUrl(path);
    expect(s.error).toBeNull();
    uploadToken = s.data!.token;
    const up = await svc.storage
      .from('documents')
      .uploadToSignedUrl(path, s.data!.token, pdf(), { contentType: 'application/pdf' });
    expect(up.error).toBeNull();
    expect(up.data?.path).toBe(path);
  });

  it('reusing the SAME signed upload token to overwrite the object fails (no upsert)', async () => {
    const again = await svc.storage
      .from('documents')
      .uploadToSignedUrl(
        path,
        uploadToken,
        new Blob([Buffer.from('%PDF-1.4\n% replaced\n')], { type: 'application/pdf' }),
        { contentType: 'application/pdf' },
      );
    expect(again.error).not.toBeNull();
  });

  it('a signed upload URL for another path cannot write to this one (the URL is bound to a single path)', async () => {
    const other = await newDocument(w.alice, w.corpA);
    const s = await svc.storage.from('documents').createSignedUploadUrl(other.path);
    const wrong = await svc.storage
      .from('documents')
      .uploadToSignedUrl(path, s.data!.token, pdf(), { contentType: 'application/pdf' });
    expect(wrong.error).not.toBeNull();
  });

  it('the bucket refuses a content type outside the allowlist and a file over the size limit', async () => {
    const d = await newDocument(w.alice, w.corpA);
    const s = await svc.storage.from('documents').createSignedUploadUrl(d.path);
    const html = await svc.storage
      .from('documents')
      .uploadToSignedUrl(
        d.path,
        s.data!.token,
        new Blob(['<script>x</script>'], { type: 'text/html' }),
        { contentType: 'text/html' },
      );
    expect(html.error).not.toBeNull();
    const d2 = await newDocument(w.alice, w.corpA);
    const s2 = await svc.storage.from('documents').createSignedUploadUrl(d2.path);
    const big = await svc.storage
      .from('documents')
      .uploadToSignedUrl(
        d2.path,
        s2.data!.token,
        new Blob([new Uint8Array(10 * 1024 * 1024 + 1)], { type: 'application/pdf' }),
        { contentType: 'application/pdf' },
      );
    expect(big.error).not.toBeNull();
  });
});

describe('read (the object is readable only once the document is finalized, and only by those who may read it)', () => {
  it('before finalize nobody can read the object, not even the uploader', async () => {
    const r = await w.alice.client.storage.from('documents').download(path);
    expect(r.error).not.toBeNull();
  });

  it('finalize (secret key, actor re-verified) makes it available', async () => {
    const bad = await svc.schema('workflow').rpc('finalize_document', {
      p_actor_user_id: viewer.id,
      p_corporation_id: w.corpA,
      p_document_id: docId,
      p_accepted: true,
      p_sha256: 'a'.repeat(64),
      p_file_size: 21,
    });
    expect(bad.error?.code).toBe('P0002'); // a viewer holds no document.write
    const ok = await svc.schema('workflow').rpc('finalize_document', {
      p_actor_user_id: w.alice.id,
      p_corporation_id: w.corpA,
      p_document_id: docId,
      p_accepted: true,
      p_sha256: 'a'.repeat(64),
      p_file_size: 21,
    });
    expect(ok.error).toBeNull();
  });

  it('after finalize, the old upload token still cannot replace the file', async () => {
    const again = await svc.storage.from('documents').uploadToSignedUrl(
      path,
      uploadToken,
      new Blob([Buffer.from('%PDF-1.4\n% swapped after finalize\n')], {
        type: 'application/pdf',
      }),
      { contentType: 'application/pdf' },
    );
    expect(again.error).not.toBeNull();
    const body = await (await w.alice.client.storage.from('documents').download(path)).data!.text();
    expect(body).toContain('% test file');
  });

  it('the owner downloads it; a viewer cannot (the document is sensitive); another tenant cannot', async () => {
    expect((await w.alice.client.storage.from('documents').download(path)).error).toBeNull();
    expect((await viewer.client.storage.from('documents').download(path)).error).not.toBeNull();
    expect((await w.bob.client.storage.from('documents').download(path)).error).not.toBeNull();
  });

  it('a non-sensitive document is readable by the viewer', async () => {
    const d = await newDocument(w.alice, w.corpA, false);
    const s = await svc.storage.from('documents').createSignedUploadUrl(d.path);
    await svc.storage
      .from('documents')
      .uploadToSignedUrl(d.path, s.data!.token, pdf(), { contentType: 'application/pdf' });
    await svc.schema('workflow').rpc('finalize_document', {
      p_actor_user_id: w.alice.id,
      p_corporation_id: w.corpA,
      p_document_id: d.id,
      p_accepted: true,
      p_sha256: 'b'.repeat(64),
      p_file_size: 21,
    });
    expect((await viewer.client.storage.from('documents').download(d.path)).error).toBeNull();
  });

  it('another tenant cannot mint a signed download URL for this path, and cannot list it', async () => {
    expect(
      (await w.bob.client.storage.from('documents').createSignedUrl(path, 60)).error,
    ).not.toBeNull();
    const listed = await w.bob.client.storage
      .from('documents')
      .list(`${w.wsA}/${w.corpA}/${docId}`);
    expect(listed.data ?? []).toEqual([]);
    const guess = await w.bob.client.storage
      .from('documents')
      .download(`${w.wsA}/${w.corpA}/${docId}/../${docId}/x.pdf`);
    expect(guess.error).not.toBeNull();
  });

  it('SPIKE FINDING: a member who may read an object can mint a signed URL with ANY expiry through Storage directly', async () => {
    // The server's 60-300 s limit is therefore a rule for URLs minted by our API, not something Storage enforces for a
    // member's own token. Equivalent to the member downloading the file and sharing it; recorded as a limitation.
    const s = await w.alice.client.storage
      .from('documents')
      .createSignedUrl(path, 60 * 60 * 24 * 7);
    expect(s.error).toBeNull();
  });

  it('a member cannot overwrite, move, copy into, or delete objects', async () => {
    const up = await w.alice.client.storage
      .from('documents')
      .upload(path, pdf(), { upsert: true, contentType: 'application/pdf' });
    expect(up.error).not.toBeNull();
    expect((await w.alice.client.storage.from('documents').remove([path])).data ?? []).toEqual([]);
    expect(
      (
        await w.alice.client.storage
          .from('documents')
          .move(path, `${w.wsA}/${w.corpA}/${docId}/moved.pdf`)
      ).error,
    ).not.toBeNull();
    expect(
      (
        await w.alice.client.storage
          .from('documents')
          .copy(path, `${w.wsA}/${w.corpA}/${docId}/copy.pdf`)
      ).error,
    ).not.toBeNull();
    expect((await w.alice.client.storage.from('documents').download(path)).error).toBeNull(); // still there, unchanged
  });

  it('an anonymous caller reads nothing and a public-URL request is refused (the bucket is private)', async () => {
    const pub = w.alice.client.storage.from('documents').getPublicUrl(path).data.publicUrl;
    expect((await fetch(pub)).ok).toBe(false);
  });
});
