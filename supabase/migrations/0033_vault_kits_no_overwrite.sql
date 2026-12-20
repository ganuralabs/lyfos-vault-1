-- A sealed kit can never be silently replaced. The old client upserted on "Create my vault", so a
-- returning user on a new phone could overwrite their only copy and be locked out for good.
--
-- Now: INSERT is the create path (the primary key on user_id already blocks a second row), and an UPDATE
-- is allowed only as a rotation that proves the caller holds the previous blob:
--   new.kit_version = old.kit_version + 1
--   new.rotated_from = hex(sha256(utf8(old.kit_blob)))
-- A create path that never saw the old blob cannot produce that hash, so it cannot overwrite.
-- RLS is unchanged (own row only). Check with supabase/tests/vault_kits.sql.

alter table public.vault_kits add column if not exists rotated_from text;

create or replace function public.vault_kits_no_overwrite() returns trigger language plpgsql as $$
begin
  if new.user_id is distinct from old.user_id then
    raise exception 'vault_kits: user_id cannot change' using errcode = 'check_violation';
  end if;
  if new.kit_version is distinct from old.kit_version + 1 then
    raise exception 'vault_kits: kit_version must be old + 1' using errcode = 'check_violation';
  end if;
  if new.rotated_from is distinct from encode(sha256(convert_to(old.kit_blob, 'UTF8')), 'hex') then
    raise exception 'vault_kits: rotated_from does not match the current kit' using errcode = 'check_violation';
  end if;
  return new;
end $$;

drop trigger if exists vault_kits_no_overwrite on public.vault_kits;
create trigger vault_kits_no_overwrite before update on public.vault_kits
  for each row execute function public.vault_kits_no_overwrite();
