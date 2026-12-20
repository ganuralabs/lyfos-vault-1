-- Found by running the migrations on a real local Supabase stack (2026-12-20):
-- the "death_cert admin read" policy on storage.objects selects from auth.users. Policies on one command are
-- OR-ed and Postgres need not short-circuit on bucket_id, so EVERY authenticated read of storage.objects
-- (any bucket, including vault-docs createSignedUrl / list) failed with "permission denied for table users".
-- Same meaning, read from the signed-in user's JWT (app_metadata, server-controlled) instead of auth.users.

drop policy if exists "death_cert admin read" on storage.objects;
create policy "death_cert admin read"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'death_certificates'
    and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
  );
