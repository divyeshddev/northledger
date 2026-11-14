-- pgTAP skeleton (Phase 1). There are no tables yet, so this only proves the harness runs.
-- Phase 2a adds the real tenant-isolation, RLS and catalog tests (docs/security/TENANT-ISOLATION.md).
begin;
select plan(1);

select ok(true, 'pgTAP harness runs');

select * from finish();
rollback;
