-- v2 nominees: owner identity public key (follows 0034).
-- A nominee phone must learn the owner's identity public key to verify the owner's box signatures
-- (nomineeStore.openReleasedBoxes pins it on first use). The owner supplies it at invite time and the
-- server checks it equals vault_kits.identity_public_key for that owner, so a bogus key cannot be
-- registered. Public key only; nothing secret.
--
--   * Column is nullable so rows created before this migration stay valid; the trigger below makes it
--     required for every NEW row. Re-applying is safe.
--   * Owner INSERT grant gains the column; owner and nominee SELECT grants gain it. invite_code_hash stays
--     unreadable.
--   * The identity key is not updatable (no UPDATE grant exists). If the owner later rotates their
--     identity key, existing nominees keep the old value and the nominee client reports a key change.
-- Check with supabase/tests/v2_nominees.sql.

alter table public.v2_nominees add column if not exists owner_identity_pub text;

do $$ begin
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.v2_nominees'::regclass and conname = 'v2_nominees_owner_identity_pub_len') then
    alter table public.v2_nominees add constraint v2_nominees_owner_identity_pub_len
      check (owner_identity_pub is null or length(owner_identity_pub) = 44);
  end if;
end $$;

create or replace function public.v2_nominees_check_owner_identity()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.owner_identity_pub is null then
    raise exception 'owner_identity_pub is required' using errcode = '23502';
  end if;
  if not exists (select 1 from public.vault_kits k
                  where k.user_id = new.owner_id and k.identity_public_key = new.owner_identity_pub) then
    raise exception 'owner_identity_pub does not match the owner''s vault kit' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function public.v2_nominees_check_owner_identity() from public;

drop trigger if exists v2_nominees_owner_identity_bi on public.v2_nominees;
create trigger v2_nominees_owner_identity_bi
  before insert on public.v2_nominees
  for each row execute function public.v2_nominees_check_owner_identity();

grant select (owner_identity_pub) on public.v2_nominees to authenticated;
grant insert (owner_identity_pub) on public.v2_nominees to authenticated;
