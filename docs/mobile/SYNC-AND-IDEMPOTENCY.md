# Sync and idempotency (Phase 8)

How a mobile client (or an offline queue) talks to `/api/v1` safely. Built and tested in Phase 8; the design differs from the
Phase 0 draft in two places, recorded as D-8A-2 and D-8A-3 in `docs/architecture/DECISIONS.md`.

## Idempotency: retry any create safely

- Send `Idempotency-Key: <8 to 128 chars of letters, digits . _ : ->` on any `POST` (a new random id per user action, reused on every retry of that action).
- First call with a key runs normally and, if it succeeded (2xx), the response is stored for 24 hours.
- A retry with the **same key and the same request** returns the stored response again, with the header `Idempotent-Replayed: true`. Nothing is created twice.
- The **same key with a different request** (method, path, query or body) is `422 idempotency_key_reused`.
- A twin that arrives while the first is still running is `409 conflict` (retry after a moment). A crashed attempt older than 2 minutes is taken over.
- A failed call (4xx or 5xx) is not stored: the key is released and a retry runs for real.
- Keys are per user. Storage: `ops.idempotency_keys`, reached only by `workflow.idempotency_begin` and `workflow.idempotency_finish` (pgTAP 117).
- Endpoints that already took a `clientRequestId` in the body (payments, time entries, mileage, refunds and the other financial creates) keep that de-duplication too; the header works on top of it and on every other `POST`.
- Not covered: `PATCH`, `PUT` and `DELETE`. They are naturally repeatable (same result on a retry) or guarded by `row_version` (409 on a stale write).

## Incremental sync on lists

Seven list endpoints page and sync: `invoices`, `expenses`, `clients`, `suppliers`, `contracts`, `time-entries`, `documents`.

- `limit` (default 50) and `offset` page through a list.
- `updatedSince=<ISO 8601 instant>` returns only rows whose `updated_at` is at or after it, **oldest change first** (ordered by `updated_at, id`), so paging is a stable cursor.
- Every response carries `total`, `nextOffset` (null on the last page) and `syncedAt`: the server time the request **started**.
- To sync: remember the `syncedAt` of the **first** page of a pass; request pages until `nextOffset` is null; next time use that remembered value as `updatedSince`. Rows that change while you page are picked up by the next pass.
- Apply the rows by `id` (insert or replace). `status` carries archived, void and similar states.
- **Deletes (tombstones, Phase 9).** Rows are voided or archived rather than deleted, with a few exceptions that can be hard-deleted: draft invoices, draft expenses, unbilled time entries, mileage logs (trips), documents, and clients and contracts (an import revert removes clients). `GET /corporations/{id}/sync/deletions?since=...` returns `{ items: [{ table, id, deletedAt }], horizon, syncedAt }` for those tables (`invoices`, `expenses`, `time_entries`, `clients`, `contracts`, `documents`, `mileage_logs`), oldest first (up to 1000). Call it with the same `since` as `updatedSince` and remove those ids locally. Tombstones are kept 90 days: when the client's last sync is older than `horizon`, it does a full refresh instead.
- Other lists (payments, mileage, accounts and so on) are small, ordered and unpaged; they are not part of the offline set in the version-one app.

## Receipts and files (signed upload, native-safe)

1. `POST /corporations/{id}/documents` with `{ fileName, contentType, fileSize, documentType: 'receipt' }`. The database creates the row and the storage path (a client can never choose a path); the response carries a signed upload `{ path, token }`.
2. Upload the bytes straight to Storage with that token (`uploadToSignedUrl` in supabase-js, or the signed URL with a plain `PUT`). No secret key is involved.
3. `POST /corporations/{id}/documents/{documentId}/finalize`: the server verifies size and magic bytes and records the result.
4. `POST /corporations/{id}/expenses/{expenseId}/receipts` with `{ documentId }` attaches it.
Verified end to end from a non-browser client in `api-journey.integration.test.ts`.

## Push device tokens (storage and API only)

`POST /me/devices { platform: 'ios'|'android'|'web', token, deviceName?, appVersion? }` registers or refreshes a device (the same token returns the same id; a token that moves to another signed-in user moves with them). `GET /me/devices` lists the caller's active devices **without the token**. `DELETE /me/devices/{id}` revokes one (call it on sign-out). At most 20 active devices per user. Nothing sends a push yet: the provider is chosen in Phase 9.
