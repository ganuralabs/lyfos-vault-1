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
-- Since 0038 clients cannot UPDATE vault_kits at all (kit replacement is the service-role path v2-device -> v2_apply_due_changes).
do $$ begin
  begin update public.vault_kits set kit_blob = 'y'; raise exception 'FAIL: client update allowed';
  exception when insufficient_privilege then null; end;
  begin update public.vault_kits set kit_blob = 'y', kit_version = kit_version + 1, rotated_from = encode(sha256(convert_to('x','UTF8')),'hex');
    raise exception 'FAIL: client update with a valid proof allowed';
  exception when insufficient_privilege then null; end;
  begin update public.vault_kits set identity_public_key = 'z'; raise exception 'FAIL: client identity key update allowed';
  exception when insufficient_privilege then null; end;
  begin update public.vault_kits set device_public_key = 'z'; raise exception 'FAIL: client device key update allowed';
  exception when insufficient_privilege then null; end;
  begin update public.vault_kits set user_id = '20000000-0000-0000-0000-00000000000b'; raise exception 'FAIL: user_id change allowed';
  exception when insufficient_privilege then null; end;
end $$;
-- The 0033 proof still guards the server-side path (here as the table owner, standing in for v2_apply_due_changes).
reset role;
do $$ begin
  begin update public.vault_kits set kit_blob = 'y'; raise exception 'FAIL: update without rotated_from allowed';
  exception when check_violation then null; end;
  begin update public.vault_kits set kit_blob = 'y', kit_version = kit_version + 1, rotated_from = 'deadbeef';
    raise exception 'FAIL: update with wrong hash allowed';
  exception when check_violation then null; end;
  begin update public.vault_kits set kit_blob = 'y', rotated_from = encode(sha256(convert_to('x','UTF8')),'hex');
    raise exception 'FAIL: update without version bump allowed';
  exception when check_violation then null; end;
  begin update public.vault_kits set identity_public_key = 'z', kit_version = kit_version + 1, rotated_from = encode(sha256(convert_to('x','UTF8')),'hex');
    raise exception 'FAIL: identity key change allowed';
  exception when check_violation then null; end;
  begin update public.vault_kits set user_id = '20000000-0000-0000-0000-00000000000b', kit_version = kit_version + 1, rotated_from = encode(sha256(convert_to('x','UTF8')),'hex');
    raise exception 'FAIL: user_id change allowed';
  exception when check_violation then null; end;
end $$;
update public.vault_kits set kit_blob = 'y', kit_version = kit_version + 1, rotated_from = encode(sha256(convert_to('x','UTF8')),'hex') where user_id = '20000000-0000-0000-0000-00000000000a';
do $$ begin
  if (select kit_version from public.vault_kits where user_id = '20000000-0000-0000-0000-00000000000a') <> 2 or (select kit_blob from public.vault_kits where user_id = '20000000-0000-0000-0000-00000000000a') <> 'y' then raise exception 'FAIL: valid rotation not applied'; end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub', '20000000-0000-0000-0000-00000000000a', true);
do $$ begin
  begin delete from public.vault_kits; raise exception 'FAIL: client delete allowed';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', '20000000-0000-0000-0000-00000000000b', true);
do $$ begin
  if (select count(*) from public.vault_kits) <> 0 then raise exception 'FAIL: user B can see user A kit'; end if;
end $$;
do $$ begin
  begin update public.vault_kits set kit_blob = 'hacked', kit_version = kit_version + 1, rotated_from = encode(sha256(convert_to('y','UTF8')),'hex');
    raise exception 'FAIL: user B updated user A kit';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role anon;
do $$ begin
  begin perform 1 from public.vault_kits; raise exception 'FAIL: anon can read';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
\echo vault_kits policies OK
