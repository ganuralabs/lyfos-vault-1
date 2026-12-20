\set ON_ERROR_STOP on
-- Run against a LOCAL database that has migration 0030 applied.
begin;
insert into auth.users (id, email) values
  ('20000000-0000-0000-0000-00000000000a', 'a@vaultkits.test'),
  ('20000000-0000-0000-0000-00000000000b', 'b@vaultkits.test');

set local role authenticated;
select set_config('request.jwt.claim.sub', '20000000-0000-0000-0000-00000000000a', true);
insert into public.vault_kits (user_id, kit_blob, identity_public_key) values ('20000000-0000-0000-0000-00000000000a', 'x', 'k');
do $$ begin
  begin
    insert into public.vault_kits (user_id, kit_blob, identity_public_key) values ('20000000-0000-0000-0000-00000000000b', 'x', 'k');
    raise exception 'FAIL: inserted for another user';
  exception when insufficient_privilege then null; end;
end $$;
update public.vault_kits set kit_blob = 'y';
do $$ begin
  begin delete from public.vault_kits; raise exception 'FAIL: client delete allowed';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', '20000000-0000-0000-0000-00000000000b', true);
do $$ begin
  if (select count(*) from public.vault_kits) <> 0 then raise exception 'FAIL: user B can see user A kit'; end if;
end $$;
reset role;
set local role anon;
do $$ begin
  begin perform 1 from public.vault_kits; raise exception 'FAIL: anon can read';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
\echo vault_kits policies OK
