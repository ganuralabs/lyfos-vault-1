-- Encrypted per-document storage (KEY-DESIGN-v2 sections 1, 6, 7).
-- The server stores only ciphertext, wrapped document keys, ids, sizes and timestamps.
-- Titles, file names, types and keys never reach it: they live inside meta_blob / the object,
-- both sealed on the phone (apps/mobile/src/lib/keys/docStore.ts).
--
-- Versions are IMMUTABLE. Clients may select and insert their own rows only; there is NO update
-- and NO delete from clients (destructive actions need device signatures, a later card).
-- Rows and objects go away only via the auth.users cascade (rows) or the service role.
-- Object path: {user_id}/{doc_id}/{version}. Anon has no access.
-- Quick check: supabase/tests/vault_docs.sql.

create table if not exists public.vault_docs (
  user_id uuid not null references auth.users(id) on delete cascade,
  doc_id uuid not null,
  version int not null check (version >= 1),
  wrapped_key text not null,
  meta_blob text not null,
  object_path text not null,
  size_bytes bigint not null,
  created_at timestamptz default now(),
  primary key (user_id, doc_id, version)
);

alter table public.vault_docs enable row level security;

revoke all on public.vault_docs from anon;
revoke all on public.vault_docs from authenticated;
grant select, insert on public.vault_docs to authenticated;

drop policy if exists vault_docs_select_own on public.vault_docs;
create policy vault_docs_select_own on public.vault_docs
  for select to authenticated using (user_id = auth.uid());

drop policy if exists vault_docs_insert_own on public.vault_docs;
create policy vault_docs_insert_own on public.vault_docs
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and object_path = user_id::text || '/' || doc_id::text || '/' || version::text
  );

-- Private bucket, 50 MB per object.
insert into storage.buckets (id, name, public, file_size_limit)
  values ('vault-docs', 'vault-docs', false, 52428800)
  on conflict (id) do update set public = false, file_size_limit = 52428800;

drop policy if exists "vault_docs objects select own" on storage.objects;
create policy "vault_docs objects select own"
  on storage.objects for select to authenticated
  using (bucket_id = 'vault-docs' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "vault_docs objects insert own" on storage.objects;
create policy "vault_docs objects insert own"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'vault-docs' and (storage.foldername(name))[1] = auth.uid()::text);
-- No update / delete policies on purpose.
