\set ON_ERROR_STOP on
-- Run against a LOCAL database that has migrations 0030, 0031, 0034 and 0035 applied.
begin;
insert into auth.users (id, email) values
  ('50000000-0000-0000-0000-00000000000a', 'a@v2nom.test'),
  ('50000000-0000-0000-0000-00000000000b', 'b@v2nom.test'),
  ('50000000-0000-0000-0000-00000000000c', 'c@v2nom.test'),
  ('50000000-0000-0000-0000-00000000000d', 'd@v2nom.test');

-- vault kits: the owner identity key a nominee row must carry (A real, B real; C has none)
insert into public.vault_kits (user_id, kit_blob, identity_public_key) values
  ('50000000-0000-0000-0000-00000000000a', 'kit', repeat('K', 43) || '='),
  ('50000000-0000-0000-0000-00000000000b', 'kit', repeat('L', 43) || '=');

-- fixtures as the table owner: docs for A and B (boxes reference vault_docs), B's nominee + box
insert into public.vault_docs (user_id, doc_id, version, wrapped_key, meta_blob, object_path, size_bytes) values
  ('50000000-0000-0000-0000-00000000000a', '60000000-0000-4000-8000-000000000001', 1, 'w', 'm',
   '50000000-0000-0000-0000-00000000000a/60000000-0000-4000-8000-000000000001/1', 1),
  ('50000000-0000-0000-0000-00000000000a', '60000000-0000-4000-8000-000000000001', 2, 'w', 'm',
   '50000000-0000-0000-0000-00000000000a/60000000-0000-4000-8000-000000000001/2', 1),
  ('50000000-0000-0000-0000-00000000000b', '60000000-0000-4000-8000-000000000002', 1, 'w', 'm',
   '50000000-0000-0000-0000-00000000000b/60000000-0000-4000-8000-000000000002/1', 1);
insert into public.v2_nominees (id, owner_id, name, phone_e164, relation, invite_code_hash, status, owner_identity_pub,
                                nominee_user_id, nominee_box_pub, nominee_sign_pub, key_version) values
  ('70000000-0000-4000-8000-0000000000b1', '50000000-0000-0000-0000-00000000000b', 'Bnom', '+919800000002', 'friend',
   encode(sha256(convert_to('code-b', 'UTF8')), 'hex'), 'accepted', repeat('L', 43) || '=',
   '50000000-0000-0000-0000-00000000000d', repeat('B', 43) || '=', repeat('S', 43) || '=', 1);
insert into public.v2_nominee_boxes (owner_id, nominee_id, doc_id, doc_version, key_version, box, owner_sig) values
  ('50000000-0000-0000-0000-00000000000b', '70000000-0000-4000-8000-0000000000b1',
   '60000000-0000-4000-8000-000000000002', 1, 1, repeat('A', 140), repeat('A', 88));

-- ===== owner A =====
set local role authenticated;
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-00000000000a', true);

insert into public.v2_nominees (id, owner_id, name, phone_e164, relation, invite_code_hash, owner_identity_pub) values
  ('70000000-0000-4000-8000-0000000000a1', '50000000-0000-0000-0000-00000000000a', 'Priya', '+919800000001', 'sister',
   encode(sha256(convert_to('code-1', 'UTF8')), 'hex'), repeat('K', 43) || '=');
do $$ begin
  if (select count(*) from public.v2_nominees) <> 1 then raise exception 'FAIL: A cannot see exactly own nominee'; end if;
  -- cannot insert for another owner
  begin
    insert into public.v2_nominees (owner_id, name, phone_e164, relation, invite_code_hash, owner_identity_pub) values
      ('50000000-0000-0000-0000-00000000000b', 'x', '+919800000009', 'x', repeat('a', 64), repeat('L', 43) || '=');
    raise exception 'FAIL: A inserted a nominee for B';
  exception when insufficient_privilege then null; end;
  -- cannot insert pre-accepted / pre-released rows (columns are not granted)
  begin
    insert into public.v2_nominees (owner_id, name, phone_e164, relation, invite_code_hash, status, owner_identity_pub) values
      ('50000000-0000-0000-0000-00000000000a', 'x', '+919800000008', 'x', repeat('b', 64), 'verified', repeat('K', 43) || '=');
    raise exception 'FAIL: A inserted with status';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.v2_nominees (owner_id, name, phone_e164, relation, invite_code_hash, released_at, owner_identity_pub) values
      ('50000000-0000-0000-0000-00000000000a', 'x', '+919800000008', 'x', repeat('c', 64), now(), repeat('K', 43) || '=');
    raise exception 'FAIL: A set released_at';
  exception when insufficient_privilege then null; end;
  -- no direct update / delete
  begin update public.v2_nominees set status = 'removed'; raise exception 'FAIL: A direct update';
  exception when insufficient_privilege then null; end;
  begin update public.v2_nominees set released_at = now(); raise exception 'FAIL: A set released_at by update';
  exception when insufficient_privilege then null; end;
  begin delete from public.v2_nominees; raise exception 'FAIL: A direct delete';
  exception when insufficient_privilege then null; end;
  -- the identity key must be supplied, and must equal the owner's own vault kit key
  begin
    insert into public.v2_nominees (owner_id, name, phone_e164, relation, invite_code_hash) values
      ('50000000-0000-0000-0000-00000000000a', 'x', '+919800000007', 'x', repeat('d', 64));
    raise exception 'FAIL: invite without owner_identity_pub';
  exception when not_null_violation then null; end;
  begin
    insert into public.v2_nominees (owner_id, name, phone_e164, relation, invite_code_hash, owner_identity_pub) values
      ('50000000-0000-0000-0000-00000000000a', 'x', '+919800000007', 'x', repeat('e', 64), repeat('Z', 43) || '=');
    raise exception 'FAIL: invite with a key that is not the owner kit key';
  exception when check_violation then null; end;
  begin
    insert into public.v2_nominees (owner_id, name, phone_e164, relation, invite_code_hash, owner_identity_pub) values
      ('50000000-0000-0000-0000-00000000000a', 'x', '+919800000007', 'x', repeat('f', 64), repeat('L', 43) || '=');
    raise exception 'FAIL: invite with another owner''s kit key';
  exception when check_violation then null; end;
  begin
    insert into public.v2_nominees (owner_id, name, phone_e164, relation, invite_code_hash, owner_identity_pub) values
      ('50000000-0000-0000-0000-00000000000a', 'x', '+919800000007', 'x', repeat('f', 64), 'short');
    raise exception 'FAIL: bad key length accepted';
  exception when check_violation then null; end;
  -- the owner reads the key back
  if (select owner_identity_pub from public.v2_nominees) <> repeat('K', 43) || '=' then raise exception 'FAIL: owner cannot read owner_identity_pub'; end if;
  -- the invite hash is not readable, even by the owner
  begin perform invite_code_hash from public.v2_nominees; raise exception 'FAIL: A read invite_code_hash';
  exception when insufficient_privilege then null; end;
  begin perform * from public.v2_nominees; raise exception 'FAIL: select * allowed (hash column)';
  exception when insufficient_privilege then null; end;
end $$;

-- box before the nominee accepted: refused (status invited)
do $$ begin
  begin
    insert into public.v2_nominee_boxes (owner_id, nominee_id, doc_id, doc_version, key_version, box, owner_sig) values
      ('50000000-0000-0000-0000-00000000000a', '70000000-0000-4000-8000-0000000000a1',
       '60000000-0000-4000-8000-000000000001', 1, 1, repeat('A', 140), repeat('A', 88));
    raise exception 'FAIL: box to an invited (not accepted) nominee';
  exception when insufficient_privilege then null; end;
end $$;

-- status matrix: invited -> verified is not allowed
do $$ begin
  begin perform public.v2_set_nominee_status('70000000-0000-4000-8000-0000000000a1', 'verified');
    raise exception 'FAIL: invited -> verified allowed';
  exception when check_violation then null; end;
  begin perform public.v2_set_nominee_status('70000000-0000-4000-8000-0000000000b1', 'removed');
    raise exception 'FAIL: A changed B''s nominee';
  exception when no_data_found then null; end;
end $$;

-- ===== nominee C accepts =====
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-00000000000c', true);
do $$ declare nid uuid; begin
  begin perform public.v2_accept_invite('wrong-code', repeat('B', 43) || '=', repeat('S', 43) || '=');
    raise exception 'FAIL: wrong code accepted';
  exception when no_data_found then null; end;
  begin perform public.v2_accept_invite('code-1', 'short', repeat('S', 43) || '=');
    raise exception 'FAIL: bad key length accepted';
  exception when check_violation then null; end;
  nid := public.v2_accept_invite('code-1', repeat('B', 43) || '=', repeat('S', 43) || '=');
  if nid <> '70000000-0000-4000-8000-0000000000a1' then raise exception 'FAIL: wrong id returned'; end if;
  begin perform public.v2_accept_invite('code-1', repeat('B', 43) || '=', repeat('S', 43) || '=');
    raise exception 'FAIL: second accept by same user';
  exception when no_data_found then null; end;
end $$;
-- C sees own row (without hash), nothing else; no direct writes
do $$ begin
  if (select count(*) from public.v2_nominees) <> 1 then raise exception 'FAIL: C should see exactly one row'; end if;
  if (select status from public.v2_nominees) <> 'accepted' or (select key_version from public.v2_nominees) <> 1
    then raise exception 'FAIL: accept did not set status/key_version'; end if;
  if (select owner_identity_pub from public.v2_nominees) <> repeat('K', 43) || '=' then raise exception 'FAIL: nominee cannot read owner_identity_pub'; end if;
  begin update public.v2_nominees set owner_identity_pub = repeat('Z', 43) || '='; raise exception 'FAIL: C changed owner_identity_pub';
  exception when insufficient_privilege then null; end;
  begin perform invite_code_hash from public.v2_nominees; raise exception 'FAIL: C read invite_code_hash';
  exception when insufficient_privilege then null; end;
  begin update public.v2_nominees set status = 'verified'; raise exception 'FAIL: C direct update';
  exception when insufficient_privilege then null; end;
  begin perform public.v2_set_nominee_status('70000000-0000-4000-8000-0000000000a1', 'verified');
    raise exception 'FAIL: C acted as owner';
  exception when no_data_found then null; end;
end $$;
-- a different user cannot reuse the already accepted code
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-00000000000d', true);
do $$ begin
  begin perform public.v2_accept_invite('code-1', repeat('B', 43) || '=', repeat('S', 43) || '=');
    raise exception 'FAIL: used code accepted by another user';
  exception when no_data_found then null; end;
end $$;

-- ===== owner A: verify, box, duplicates, checks =====
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-00000000000a', true);
do $$ begin
  if (select count(*) from public.v2_nominees) <> 1 then raise exception 'FAIL: A sees wrong rows'; end if;
  perform public.v2_set_nominee_status('70000000-0000-4000-8000-0000000000a1', 'verified');
  if (select status from public.v2_nominees) <> 'verified' then raise exception 'FAIL: verify did not apply'; end if;

  insert into public.v2_nominee_boxes (owner_id, nominee_id, doc_id, doc_version, key_version, box, owner_sig) values
    ('50000000-0000-0000-0000-00000000000a', '70000000-0000-4000-8000-0000000000a1',
     '60000000-0000-4000-8000-000000000001', 1, 1, repeat('A', 140), repeat('A', 88));
  -- duplicate
  begin
    insert into public.v2_nominee_boxes (owner_id, nominee_id, doc_id, doc_version, key_version, box, owner_sig) values
      ('50000000-0000-0000-0000-00000000000a', '70000000-0000-4000-8000-0000000000a1',
       '60000000-0000-4000-8000-000000000001', 1, 1, repeat('B', 140), repeat('B', 88));
    raise exception 'FAIL: duplicate box accepted';
  exception when unique_violation then null; end;
  -- wrong key_version
  begin
    insert into public.v2_nominee_boxes (owner_id, nominee_id, doc_id, doc_version, key_version, box, owner_sig) values
      ('50000000-0000-0000-0000-00000000000a', '70000000-0000-4000-8000-0000000000a1',
       '60000000-0000-4000-8000-000000000001', 2, 2, repeat('A', 140), repeat('A', 88));
    raise exception 'FAIL: box to a stale/future key_version';
  exception when insufficient_privilege then null; end;
  -- nominee_id not owned by caller (B's nominee)
  begin
    insert into public.v2_nominee_boxes (owner_id, nominee_id, doc_id, doc_version, key_version, box, owner_sig) values
      ('50000000-0000-0000-0000-00000000000a', '70000000-0000-4000-8000-0000000000b1',
       '60000000-0000-4000-8000-000000000001', 2, 1, repeat('A', 140), repeat('A', 88));
    raise exception 'FAIL: box into B''s nominee';
  exception when insufficient_privilege then null; end;
  -- owner_id spoof
  begin
    insert into public.v2_nominee_boxes (owner_id, nominee_id, doc_id, doc_version, key_version, box, owner_sig) values
      ('50000000-0000-0000-0000-00000000000b', '70000000-0000-4000-8000-0000000000a1',
       '60000000-0000-4000-8000-000000000002', 1, 1, repeat('A', 140), repeat('A', 88));
    raise exception 'FAIL: spoofed owner_id';
  exception when insufficient_privilege then null; end;
  -- doc that does not exist for A
  begin
    insert into public.v2_nominee_boxes (owner_id, nominee_id, doc_id, doc_version, key_version, box, owner_sig) values
      ('50000000-0000-0000-0000-00000000000a', '70000000-0000-4000-8000-0000000000a1',
       '60000000-0000-4000-8000-000000000099', 1, 1, repeat('A', 140), repeat('A', 88));
    raise exception 'FAIL: box for a missing doc';
  exception when foreign_key_violation then null; end;
  -- bad lengths
  begin
    insert into public.v2_nominee_boxes (owner_id, nominee_id, doc_id, doc_version, key_version, box, owner_sig) values
      ('50000000-0000-0000-0000-00000000000a', '70000000-0000-4000-8000-0000000000a1',
       '60000000-0000-4000-8000-000000000001', 2, 1, 'short', repeat('A', 88));
    raise exception 'FAIL: short box accepted';
  exception when check_violation then null; end;
  -- immutable
  begin update public.v2_nominee_boxes set box = box; raise exception 'FAIL: box update';
  exception when insufficient_privilege then null; end;
  begin delete from public.v2_nominee_boxes; raise exception 'FAIL: box delete';
  exception when insufficient_privilege then null; end;
  if (select count(*) from public.v2_nominee_boxes) <> 1 then raise exception 'FAIL: A sees wrong boxes'; end if;
end $$;

-- challenge: owner inserts (not for B's nominee, not pre-answered)
do $$ begin
  insert into public.v2_nominee_checks (nominee_id, owner_id, challenge_id, box, expected_hash) values
    ('70000000-0000-4000-8000-0000000000a1', '50000000-0000-0000-0000-00000000000a', 'chal-1', 'bx', 'hh');
  begin
    insert into public.v2_nominee_checks (nominee_id, owner_id, challenge_id, box, expected_hash) values
      ('70000000-0000-4000-8000-0000000000b1', '50000000-0000-0000-0000-00000000000a', 'chal-2', 'bx', 'hh');
    raise exception 'FAIL: challenge for B''s nominee';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.v2_nominee_checks (nominee_id, owner_id, challenge_id, box, expected_hash, reply_sig) values
      ('70000000-0000-4000-8000-0000000000a1', '50000000-0000-0000-0000-00000000000a', 'chal-3', 'bx', 'hh', repeat('A', 88));
    raise exception 'FAIL: pre-answered challenge';
  exception when insufficient_privilege then null; end;
  begin update public.v2_nominee_checks set reply_sig = 'x'; raise exception 'FAIL: owner updated check';
  exception when insufficient_privilege then null; end;
  begin perform public.v2_answer_check('chal-1', repeat('A', 88)); raise exception 'FAIL: owner answered own check';
  exception when no_data_found then null; end;
end $$;

-- ===== B cannot see A's anything =====
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-00000000000b', true);
do $$ begin
  if (select count(*) from public.v2_nominees where owner_id = '50000000-0000-0000-0000-00000000000a') <> 0
    then raise exception 'FAIL: B sees A nominees'; end if;
  if (select count(*) from public.v2_nominee_boxes where owner_id = '50000000-0000-0000-0000-00000000000a') <> 0
    then raise exception 'FAIL: B sees A boxes'; end if;
  if (select count(*) from public.v2_nominee_checks) <> 0 then raise exception 'FAIL: B sees A checks'; end if;
end $$;

-- ===== nominee C: boxes hidden before release, check answered once =====
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-00000000000c', true);
do $$ begin
  if (select count(*) from public.v2_nominee_boxes) <> 0 then raise exception 'FAIL: C sees boxes before release'; end if;
  if (select count(*) from public.v2_nominee_checks) <> 1 then raise exception 'FAIL: C cannot see own challenge'; end if;
  begin perform public.v2_answer_check('chal-1', 'short'); raise exception 'FAIL: short sig accepted';
  exception when check_violation then null; end;
  begin perform public.v2_answer_check('nope', repeat('A', 88)); raise exception 'FAIL: unknown challenge answered';
  exception when no_data_found then null; end;
  perform public.v2_answer_check('chal-1', repeat('A', 88));
  if (select reply_sig from public.v2_nominee_checks) is null or (select replied_at from public.v2_nominee_checks) is null
    then raise exception 'FAIL: answer not stored'; end if;
  begin perform public.v2_answer_check('chal-1', repeat('B', 88)); raise exception 'FAIL: second answer accepted';
  exception when no_data_found then null; end;
  begin update public.v2_nominee_checks set reply_sig = 'x'; raise exception 'FAIL: nominee direct check update';
  exception when insufficient_privilege then null; end;
end $$;
-- D (nominee of B) cannot answer A's challenge
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-00000000000d', true);
do $$ begin
  begin perform public.v2_answer_check('chal-1', repeat('A', 88)); raise exception 'FAIL: D answered C''s challenge';
  exception when no_data_found then null; end;
end $$;

-- ===== release fires (service role / table owner) =====
reset role;
update public.v2_nominees set released_at = now() where id = '70000000-0000-4000-8000-0000000000a1';

set local role authenticated;
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-00000000000c', true);
do $$ begin
  if (select count(*) from public.v2_nominee_boxes) <> 1 then raise exception 'FAIL: C cannot see boxes after release'; end if;
  if (select count(*) from public.v2_nominee_boxes where owner_id <> '50000000-0000-0000-0000-00000000000a') <> 0
    then raise exception 'FAIL: C sees another owner''s boxes'; end if;
  begin
    insert into public.v2_nominee_boxes (owner_id, nominee_id, doc_id, doc_version, key_version, box, owner_sig) values
      ('50000000-0000-0000-0000-00000000000a', '70000000-0000-4000-8000-0000000000a1',
       '60000000-0000-4000-8000-000000000001', 2, 1, repeat('A', 140), repeat('A', 88));
    raise exception 'FAIL: nominee inserted a box';
  exception when insufficient_privilege then null; end;
end $$;
-- D sees B's box? D's nominee row has no released_at, so no.
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-00000000000d', true);
do $$ begin
  if (select count(*) from public.v2_nominee_boxes) <> 0 then raise exception 'FAIL: D sees unreleased boxes'; end if;
end $$;

-- ===== key change flow =====
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-00000000000c', true);
do $$ begin
  if public.v2_change_nominee_keys(repeat('B', 43) || '=', repeat('S', 43) || '=') <> 0
    then raise exception 'FAIL: identical keys should be a no-op'; end if;
  if public.v2_change_nominee_keys(repeat('N', 43) || '=', repeat('M', 43) || '=') <> 1
    then raise exception 'FAIL: key change did not apply'; end if;
  if (select status from public.v2_nominees) <> 'key_changed' or (select key_version from public.v2_nominees) <> 2
    then raise exception 'FAIL: key change state'; end if;
end $$;
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-00000000000a', true);
do $$ begin
  -- nothing is boxed to the new key until re-verified
  begin
    insert into public.v2_nominee_boxes (owner_id, nominee_id, doc_id, doc_version, key_version, box, owner_sig) values
      ('50000000-0000-0000-0000-00000000000a', '70000000-0000-4000-8000-0000000000a1',
       '60000000-0000-4000-8000-000000000001', 2, 2, repeat('A', 140), repeat('A', 88));
    raise exception 'FAIL: boxed to a key_changed nominee';
  exception when insufficient_privilege then null; end;
  perform public.v2_set_nominee_status('70000000-0000-4000-8000-0000000000a1', 'verified');
  insert into public.v2_nominee_boxes (owner_id, nominee_id, doc_id, doc_version, key_version, box, owner_sig) values
    ('50000000-0000-0000-0000-00000000000a', '70000000-0000-4000-8000-0000000000a1',
     '60000000-0000-4000-8000-000000000001', 2, 2, repeat('A', 140), repeat('A', 88));
  -- remove is terminal
  perform public.v2_set_nominee_status('70000000-0000-4000-8000-0000000000a1', 'removed');
  begin perform public.v2_set_nominee_status('70000000-0000-4000-8000-0000000000a1', 'verified');
    raise exception 'FAIL: removed -> verified allowed';
  exception when check_violation then null; end;
end $$;
-- removed nominee loses box access even after release
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-00000000000c', true);
do $$ begin
  if (select count(*) from public.v2_nominee_boxes) <> 0 then raise exception 'FAIL: removed nominee still sees boxes'; end if;
end $$;
reset role;

-- ===== anon denied =====
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
do $$ begin
  begin perform 1 from public.v2_nominees; raise exception 'FAIL: anon reads nominees';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.v2_nominee_boxes; raise exception 'FAIL: anon reads boxes';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.v2_nominee_checks; raise exception 'FAIL: anon reads checks';
  exception when insufficient_privilege then null; end;
  begin perform public.v2_accept_invite('code-1', repeat('B', 43) || '=', repeat('S', 43) || '=');
    raise exception 'FAIL: anon accepts invite';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
\echo v2_nominees policies OK
