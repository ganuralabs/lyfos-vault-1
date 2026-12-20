-- Sealed Recovery Kit, one per user, so "restore on a new phone" can fetch it.
-- kit_blob is ciphertext (XChaCha20-Poly1305 under a key derived from the 24 words, see
-- apps/mobile/src/lib/keys/recoveryKit.ts). The server never sees the phrase or the vault key.
--
-- Policies (RLS on; no anon access):
--   select : authenticated, own row only (user_id = auth.uid())
--   insert : authenticated, own row only
--   update : authenticated, own row only (cannot move a row to another user)
--   delete : NONE for clients. Rows go away only via auth.users cascade or service role.
-- Quick check (psql, as a signed-in role): see supabase/tests/vault_kits.sql.

create table if not exists public.vault_kits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  kit_blob text not null,
  identity_public_key text not null,
  device_public_key text,
  e2ee_backup boolean not null default false,
  kit_version int not null default 1,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter table public.vault_kits enable row level security;

revoke all on public.vault_kits from anon;
revoke all on public.vault_kits from authenticated;
grant select, insert, update on public.vault_kits to authenticated;

drop policy if exists vault_kits_select_own on public.vault_kits;
create policy vault_kits_select_own on public.vault_kits
  for select to authenticated using (user_id = auth.uid());

drop policy if exists vault_kits_insert_own on public.vault_kits;
create policy vault_kits_insert_own on public.vault_kits
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists vault_kits_update_own on public.vault_kits;
create policy vault_kits_update_own on public.vault_kits
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.vault_kits_touch() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

drop trigger if exists vault_kits_touch on public.vault_kits;
create trigger vault_kits_touch before update on public.vault_kits
  for each row execute function public.vault_kits_touch();
