\set ON_ERROR_STOP on
-- Run against a LOCAL database that has migrations 0030 and 0033 applied.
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
do $$ begin
  begin
    insert into public.vault_kits (user_id, kit_blob, identity_public_key) values ('20000000-0000-0000-0000-00000000000a', 'z', 'k');
    raise exception 'FAIL: second insert for same user allowed';
  exception when unique_violation then null; end;
end $$;
do $$ begin
  begin update public.vault_kits set kit_blob = 'y'; raise exception 'FAIL: update without rotated_from allowed';
  exception when check_violation then null; end;
end $$;
do $$ begin
  begin update public.vault_kits set kit_blob = 'y', kit_version = kit_version + 1, rotated_from = 'deadbeef';
    raise exception 'FAIL: update with wrong hash allowed';
  exception when check_violation then null; end;
end $$;
do $$ begin
  begin update public.vault_kits set kit_blob = 'y', rotated_from = encode(sha256(convert_to('x','UTF8')),'hex');
    raise exception 'FAIL: update without version bump allowed';
  exception when check_violation then null; end;
end $$;
do $$ begin
  begin update public.vault_kits set user_id = '20000000-0000-0000-0000-00000000000b', kit_version = kit_version + 1, rotated_from = encode(sha256(convert_to('x','UTF8')),'hex');
    raise exception 'FAIL: user_id change allowed';
  exception when check_violation or insufficient_privilege then null; end;
end $$;
update public.vault_kits set kit_blob = 'y', kit_version = kit_version + 1, rotated_from = encode(sha256(convert_to('x','UTF8')),'hex');
do $$ begin
  if (select kit_version from public.vault_kits) <> 2 or (select kit_blob from public.vault_kits) <> 'y' then raise exception 'FAIL: valid rotation not applied'; end if;
end $$;
do $$ begin
  begin delete from public.vault_kits; raise exception 'FAIL: client delete allowed';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', '20000000-0000-0000-0000-00000000000b', true);
do $$ begin
  if (select count(*) from public.vault_kits) <> 0 then raise exception 'FAIL: user B can see user A kit'; end if;
end $$;
do $$ declare n int; begin
  update public.vault_kits set kit_blob = 'hacked', kit_version = kit_version + 1, rotated_from = encode(sha256(convert_to('y','UTF8')),'hex');
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: user B updated user A kit'; end if;
end $$;
reset role;
set local role anon;
do $$ begin
  begin perform 1 from public.vault_kits; raise exception 'FAIL: anon can read';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
\echo vault_kits policies OK
