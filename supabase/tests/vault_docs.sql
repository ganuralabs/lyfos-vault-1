\set ON_ERROR_STOP on
-- Run against a LOCAL database that has migrations 0030 and 0031 applied.
begin;
insert into auth.users (id, email) values
  ('30000000-0000-0000-0000-00000000000a', 'a@vaultdocs.test'),
  ('30000000-0000-0000-0000-00000000000b', 'b@vaultdocs.test');

set local role authenticated;
select set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-00000000000a', true);

-- own insert + select OK
insert into public.vault_docs (user_id, doc_id, version, wrapped_key, meta_blob, object_path, size_bytes) values
  ('30000000-0000-0000-0000-00000000000a', '40000000-0000-4000-8000-000000000001', 1, 'w', 'm',
   '30000000-0000-0000-0000-00000000000a/40000000-0000-4000-8000-000000000001/1', 10);
do $$ begin
  if (select count(*) from public.vault_docs) <> 1 then raise exception 'FAIL: owner cannot see own row'; end if;
end $$;

-- other user's insert denied
do $$ begin
  begin
    insert into public.vault_docs values ('30000000-0000-0000-0000-00000000000b', '40000000-0000-4000-8000-000000000002', 1, 'w', 'm',
      '30000000-0000-0000-0000-00000000000b/40000000-0000-4000-8000-000000000002/1', 1, now());
    raise exception 'FAIL: inserted for another user';
  exception when insufficient_privilege then null; end;
end $$;
-- object_path mismatch denied
do $$ begin
  begin
    insert into public.vault_docs (user_id, doc_id, version, wrapped_key, meta_blob, object_path, size_bytes) values
      ('30000000-0000-0000-0000-00000000000a', '40000000-0000-4000-8000-000000000003', 1, 'w', 'm', 'other/path/1', 1);
    raise exception 'FAIL: path mismatch accepted';
  exception when insufficient_privilege then null; end;
end $$;
-- version < 1 denied; duplicate version denied
do $$ begin
  begin
    insert into public.vault_docs (user_id, doc_id, version, wrapped_key, meta_blob, object_path, size_bytes) values
      ('30000000-0000-0000-0000-00000000000a', '40000000-0000-4000-8000-000000000004', 0, 'w', 'm',
       '30000000-0000-0000-0000-00000000000a/40000000-0000-4000-8000-000000000004/0', 1);
    raise exception 'FAIL: version 0 accepted';
  exception when check_violation then null; end;
  begin
    insert into public.vault_docs (user_id, doc_id, version, wrapped_key, meta_blob, object_path, size_bytes) values
      ('30000000-0000-0000-0000-00000000000a', '40000000-0000-4000-8000-000000000001', 1, 'w2', 'm',
       '30000000-0000-0000-0000-00000000000a/40000000-0000-4000-8000-000000000001/1', 1);
    raise exception 'FAIL: duplicate version accepted';
  exception when unique_violation then null; end;
end $$;
-- update and delete denied (no privilege at all)
do $$ begin
  begin update public.vault_docs set wrapped_key = 'x'; raise exception 'FAIL: client update allowed';
  exception when insufficient_privilege then null; end;
  begin delete from public.vault_docs; raise exception 'FAIL: client delete allowed';
  exception when insufficient_privilege then null; end;
end $$;

-- storage: own folder insert/select OK, other folder denied, update/delete affect nothing
insert into storage.objects (bucket_id, name, owner) values
  ('vault-docs', '30000000-0000-0000-0000-00000000000a/40000000-0000-4000-8000-000000000001/1', '30000000-0000-0000-0000-00000000000a');
do $$ begin
  if (select count(*) from storage.objects where bucket_id = 'vault-docs') <> 1 then raise exception 'FAIL: owner cannot see own object'; end if;
  begin
    insert into storage.objects (bucket_id, name) values ('vault-docs', '30000000-0000-0000-0000-00000000000b/x/1');
    raise exception 'FAIL: wrote into another user folder';
  exception when insufficient_privilege then null; end;
  begin
    insert into storage.objects (bucket_id, name) values ('other-bucket', '30000000-0000-0000-0000-00000000000a/x/1');
    raise exception 'FAIL: policy applied outside vault-docs';
  exception when insufficient_privilege then null; end;
  update storage.objects set name = name || 'z' where bucket_id = 'vault-docs';
  if exists (select 1 from storage.objects where name like '%z') then raise exception 'FAIL: object update allowed'; end if;
  -- Real Supabase raises on any direct delete (storage.protect_delete); the stub just matches no rows. Either is a denial.
  begin delete from storage.objects where bucket_id = 'vault-docs'; exception when others then null; end;
  if (select count(*) from storage.objects where bucket_id = 'vault-docs') <> 1 then raise exception 'FAIL: object delete allowed'; end if;
end $$;

-- user B sees nothing of A
select set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-00000000000b', true);
do $$ begin
  if (select count(*) from public.vault_docs) <> 0 then raise exception 'FAIL: B sees A rows'; end if;
  if (select count(*) from storage.objects where bucket_id = 'vault-docs') <> 0 then raise exception 'FAIL: B sees A objects'; end if;
end $$;
reset role;

-- anon denied
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
do $$ begin
  begin perform 1 from public.vault_docs; raise exception 'FAIL: anon can read rows';
  exception when insufficient_privilege then null; end;
  begin insert into storage.objects (bucket_id, name) values ('vault-docs', 'x/y/1'); raise exception 'FAIL: anon wrote object';
  exception when insufficient_privilege then null; end;
  if (select count(*) from storage.objects where bucket_id = 'vault-docs') <> 0 then raise exception 'FAIL: anon sees objects'; end if;
end $$;
rollback;
\echo vault_docs policies OK
