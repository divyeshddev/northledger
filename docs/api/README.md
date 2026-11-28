# NorthLedger API description (Phase 8)

| File | What it is |
|---|---|
| `openapi.json` | OpenAPI 3.1 description of every `/api/v1` operation (178 at the time of writing). **Generated** from the route files by `apps/web/src/server/api/openapi.test.ts`; the test fails when the committed file differs. |
| `CAPABILITY-MAP.md` | The completeness audit: every API call the web UI makes, per screen. **Generated** by `capability-map.test.ts`, which also fails when a screen calls an endpoint that is not in `openapi.json` and when a server action exists. |
| `../../packages/api-client/src/operations.generated.ts` | The typed client's operation table and request types, generated from the same routes. |

Regenerate all three after changing a route or a validation schema:

```
UPDATE_OPENAPI=1 pnpm --filter @northledger/web exec vitest run src/server/api
```

## What the description contains

Every method and path, the guard that protects it (`x-guard`: public, user, workspace or tenant) and the capability that admits the caller (`x-capabilities`), path parameters, query parameters and request bodies as JSON Schema generated from the **same Zod schemas the server validates with** (`packages/validation`), the `Idempotency-Key` header on every `POST`, bearer authentication, and the standard error statuses with the `Problem` shape.

## What it does not contain yet (stated gap)

- **Response bodies** are not described (only the status codes and the error shape). The typed client takes the response type from the caller: `api.call<'getInvoicesById', Invoice>(...)`. Describing responses needs response schemas next to the routes; that is future work, not done.
- Request bodies for 3 operations are validated by a schema local to their route file and are described as such, not as JSON Schema.
- The contract tests check that the description is complete and current (every route and method, a guard on each, request schemas resolved, an Idempotency-Key on each POST). Handler behaviour is covered by the integration tests and by `api-journey.integration.test.ts`; there is no response-shape contract test, because there is no response schema to test against.

## Using the typed client

```ts
import { createApiClient, createEndpoints } from '@northledger/api-client';

const api = createEndpoints(
  createApiClient({ baseUrl: 'https://app.example', getAccessToken: () => session.access_token }),
);
await api.call('postTimeEntries', {
  params: { corporationId },
  body: { contractId, date: '2026-12-01', quantity: '2', unit: 'hours', billable: true },
  idempotencyKey: crypto.randomUUID(),
});
```

Path parameters, `query` and `body` are typed from the shared schemas (`z.input`). See `docs/mobile/SYNC-AND-IDEMPOTENCY.md`.
