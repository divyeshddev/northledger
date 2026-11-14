// Prints the SQL that seeds ref.role_capabilities from packages/domain/src/permissions/matrix.ts.
// Usage (Node >= 22.18 or 24+): node scripts/gen-capability-seed.mjs
// The matrix is the source of truth. Migrations are immutable once applied, so a later matrix
// change ships as a new migration generated from this script; the drift test catches a mismatch.
import { matrixRows } from '../packages/domain/src/permissions/matrix.ts';

const rows = matrixRows().map(
  (r) => `  ('${r.role}', '${r.capability}', ${r.isWrite}, ${r.workspaceLevel})`,
);
console.log(
  `insert into ref.role_capabilities (role, capability, is_write, workspace_level) values\n${rows.join(',\n')};`,
);
