-- Phase 2a / 7 of 8: the private `documents` bucket and its tenant-aware read policy.
-- docs/security/RLS-POLICIES.md §4. Uploads never go through a client INSERT policy: the server issues a signed
-- upload URL for a path the DATABASE generated (public.create_document) after a tenant and capability check.
-- Nothing here lets an authenticated user insert, update or delete an object.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- A readable object is one whose path matches an AVAILABLE `documents` row that the caller can read. The
-- `documents` policy (document.read / document.read_sensitive per corporation) is the single rule; it applies
-- here because the subquery runs as the caller. Pending or rejected uploads are never readable.
create policy documents_bucket_read on storage.objects for select to authenticated
  using (
    bucket_id = 'documents'
    and exists (
      select 1 from public.documents d
      where d.storage_path = storage.objects.name and d.status = 'available'
    )
  );
