\set ON_ERROR_STOP on
-- Run against a LOCAL database that has migrations 0030, 0031, 0034, 0035, 0036 and 0037 applied.
-- The device key is ECDSA P-256 (SPKI DER, 91 bytes = 124 base64 chars); signatures are DER (~96 chars).
begin;
insert into auth.users (id, email) values
  ('80000000-0000-0000-0000-00000000000a', 'a@rel.test'),
  ('80000000-0000-0000-0000-00000000000b', 'b@rel.test');
insert into public.vault_kits (user_id, kit_blob, identity_public_key, device_public_key) values
  ('80000000-0000-0000-0000-00000000000a', 'kit', repeat('K', 43) || '=', repeat('D', 122) || '=='),
  ('80000000-0000-0000-0000-00000000000b', 'kit', repeat('L', 43) || '=', null);
-- two nominees for A (one removed), one for B
insert into public.v2_nominees (id, owner_id, name, phone_e164, relation, invite_code_hash, status, owner_identity_pub) values
  ('90000000-0000-4000-8000-0000000000a1', '80000000-0000-0000-0000-00000000000a', 'N1', '+919800000011', 'x',
   repeat('1', 64), 'verified', repeat('K', 43) || '='),
  ('90000000-0000-4000-8000-0000000000a2', '80000000-0000-0000-0000-00000000000a', 'N2', '+919800000012', 'x',
   repeat('2', 64), 'removed', repeat('K', 43) || '='),
  ('90000000-0000-4000-8000-0000000000b1', '80000000-0000-0000-0000-00000000000b', 'N3', '+919800000013', 'x',
   repeat('3', 64), 'verified', repeat('L', 43) || '=');

-- ===== owner A (authenticated) =====
set local role authenticated;
select set_config('request.jwt.claim.sub', '80000000-0000-0000-0000-00000000000a', true);
do $$ declare s text := repeat('S', 94) || '=='; begin
  -- no direct writes to any release table
  begin insert into public.v2_release_settings (owner_id) values ('80000000-0000-0000-0000-00000000000a');
    raise exception 'FAIL: owner inserted settings'; exception when insufficient_privilege then null; end;
  begin insert into public.v2_release_state (owner_id, state) values ('80000000-0000-0000-0000-00000000000a', 'active');
    raise exception 'FAIL: owner inserted state'; exception when insufficient_privilege then null; end;
  begin insert into public.v2_checkins (owner_id, device_pub, ts, nonce, sig)
    values ('80000000-0000-0000-0000-00000000000a', repeat('D', 122) || '==', now(), 'nonce-abc-123', s);
    raise exception 'FAIL: owner inserted a check-in directly'; exception when insufficient_privilege then null; end;
  begin insert into public.v2_release_log (owner_id, event) values ('80000000-0000-0000-0000-00000000000a', 'checkin');
    raise exception 'FAIL: owner wrote the log'; exception when insufficient_privilege then null; end;
  -- cannot call the service-role functions
  begin perform public.v2_record_checkin('80000000-0000-0000-0000-00000000000a', repeat('D', 122) || '==', now(), 'nonce-abc-123', s);
    raise exception 'FAIL: owner called v2_record_checkin'; exception when insufficient_privilege then null; end;
  begin perform public.v2_release_owner('80000000-0000-0000-0000-00000000000a');
    raise exception 'FAIL: owner called v2_release_owner'; exception when insufficient_privilege then null; end;
  begin perform public.v2_apply_release_transition('80000000-0000-0000-0000-00000000000a', 'reminding', null, null);
    raise exception 'FAIL: owner called v2_apply_release_transition'; exception when insufficient_privilege then null; end;
  -- inactivity_days only via the RPC, 30..365
  begin perform public.v2_set_inactivity_days(29); raise exception 'FAIL: 29 accepted'; exception when check_violation then null; end;
  begin perform public.v2_set_inactivity_days(366); raise exception 'FAIL: 366 accepted'; exception when check_violation then null; end;
  perform public.v2_set_inactivity_days(120);
  if (select inactivity_days from public.v2_release_settings) <> 120 then raise exception 'FAIL: inactivity not set'; end if;
  if (select hold_days from public.v2_release_config) <> 14 then raise exception 'FAIL: hold_days config is not 14'; end if;
  begin update public.v2_release_config set hold_days = 1; raise exception 'FAIL: owner changed hold_days';
  exception when insufficient_privilege then null; end;
  begin insert into public.v2_release_config (id, hold_days) values (false, 1); raise exception 'FAIL: owner inserted config';
  exception when insufficient_privilege then null; end;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'v2_release_settings' and column_name = 'hold_days')
    then raise exception 'FAIL: per-owner hold_days column still exists'; end if;
  -- the owner can read the log of that change and only own rows
  if (select count(*) from public.v2_release_log where event = 'settings') <> 1 then raise exception 'FAIL: owner log count'; end if;   -- (the signup device key also logs device_registered since 0038)
end $$;
reset role;

-- ===== service role: check-in rules =====
set local role service_role;
do $$ declare s text := repeat('S', 94) || '=='; a uuid := '80000000-0000-0000-0000-00000000000a'; r timestamptz; begin
  -- wrong key, no key, stale ts, future ts
  begin perform public.v2_record_checkin(a, repeat('X', 122) || '==', now(), 'nonce-wrongkey', s);
    raise exception 'FAIL: wrong device key accepted'; exception when check_violation then null; end;
  begin perform public.v2_record_checkin('80000000-0000-0000-0000-00000000000b', repeat('D', 122) || '==', now(), 'nonce-nokey-1', s);
    raise exception 'FAIL: owner without device key accepted'; exception when no_data_found then null; end;
  begin perform public.v2_record_checkin(a, repeat('D', 122) || '==', now() - interval '6 minutes', 'nonce-stale-1', s);
    raise exception 'FAIL: stale ts accepted'; exception when check_violation then null; end;
  begin perform public.v2_record_checkin(a, repeat('D', 122) || '==', now() + interval '6 minutes', 'nonce-future', s);
    raise exception 'FAIL: future ts accepted'; exception when check_violation then null; end;
  if (select count(*) from public.v2_checkins) <> 0 then raise exception 'FAIL: rejected check-ins were stored'; end if;
  -- good check-in; state row appears, active
  r := public.v2_record_checkin(a, repeat('D', 122) || '==', now() - interval '1 minute', 'nonce-good-01', s);
  if (select state from public.v2_release_state where owner_id = a) <> 'active' then raise exception 'FAIL: not active after check-in'; end if;
  if (select last_checkin_at from public.v2_release_state where owner_id = a) <> r then raise exception 'FAIL: last_checkin_at is not server time'; end if;
  -- replay
  begin perform public.v2_record_checkin(a, repeat('D', 122) || '==', now(), 'nonce-good-01', s);
    raise exception 'FAIL: nonce replay accepted'; exception when unique_violation then null; end;
end $$;
reset role;

-- ===== transitions and the release gate =====
set local role service_role;
do $$ declare s text := repeat('S', 94) || '=='; a uuid := '80000000-0000-0000-0000-00000000000a'; n int; begin
  -- released is not reachable through the transition function, and not from active
  begin perform public.v2_apply_release_transition(a, 'released', null, null);
    raise exception 'FAIL: transition fn reached released'; exception when check_violation then null; end;
  begin perform public.v2_release_owner(a); raise exception 'FAIL: released from active'; exception when check_violation then null; end;
  perform public.v2_apply_release_transition(a, 'reminding', '{"cycleCheckinAt":1,"inactivity":[60],"hold":[]}'::jsonb, null);
  perform public.v2_apply_release_transition(a, 'pending_release', null, null);
  begin perform public.v2_release_owner(a); raise exception 'FAIL: released inside hold window'; exception when check_violation then null; end;
  -- window elapsed (backdate as table owner below), but no delivered reminder yet: still refused
end $$;
reset role;
update public.v2_release_state set state_since = now() - interval '15 days'
 where owner_id = '80000000-0000-0000-0000-00000000000a';
-- the owner set inactivity 120; the hold (14 days) is the single config value
set local role service_role;
do $$ declare a uuid := '80000000-0000-0000-0000-00000000000a'; n int; begin
  begin perform public.v2_release_owner(a); raise exception 'FAIL: released with no delivered reminder'; exception when check_violation then null; end;
  perform public.v2_apply_release_transition(a, 'pending_release', null, true);
  n := public.v2_release_owner(a);
  if n <> 1 then raise exception 'FAIL: expected 1 nominee released, got %', n; end if;
  if (select released_at from public.v2_nominees where id = '90000000-0000-4000-8000-0000000000a1') is null then raise exception 'FAIL: N1 not released'; end if;
  if (select released_at from public.v2_nominees where id = '90000000-0000-4000-8000-0000000000a2') is not null then raise exception 'FAIL: removed nominee released'; end if;
  if (select released_at from public.v2_nominees where id = '90000000-0000-4000-8000-0000000000b1') is not null then raise exception 'FAIL: other owner released'; end if;
  if (select state from public.v2_release_state where owner_id = a) <> 'released' then raise exception 'FAIL: state not released'; end if;
  -- final: no second release, no way out
  begin perform public.v2_release_owner(a); raise exception 'FAIL: double release'; exception when check_violation then null; end;
  begin perform public.v2_apply_release_transition(a, 'active', null, null); raise exception 'FAIL: left released'; exception when check_violation then null; end;
  begin update public.v2_release_state set state = 'active', released_at = null where owner_id = a;
    raise exception 'FAIL: direct update left released'; exception when check_violation then null; end;
  -- a check-in after release is recorded but does not change state
  perform public.v2_record_checkin(a, repeat('D', 122) || '==', now(), 'nonce-after-rel', repeat('S', 94) || '==');
  if (select state from public.v2_release_state where owner_id = a) <> 'released' then raise exception 'FAIL: check-in undid release'; end if;
  -- log is append-only even for service role
  begin delete from public.v2_release_log; raise exception 'FAIL: log delete'; exception when insufficient_privilege then null; end;
  begin update public.v2_release_log set event = 'checkin'; raise exception 'FAIL: log update'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- ===== check-in resets a pending release =====
update public.v2_nominees set released_at = null where owner_id = '80000000-0000-0000-0000-00000000000a';
alter table public.v2_release_state disable trigger v2_release_state_guard_bu;  -- fixture only, rolled back
update public.v2_release_state set state = 'pending_release', released_at = null
 where owner_id = '80000000-0000-0000-0000-00000000000a';
alter table public.v2_release_state enable trigger v2_release_state_guard_bu;
set local role service_role;
do $$ declare a uuid := '80000000-0000-0000-0000-00000000000a'; begin
  perform public.v2_record_checkin(a, repeat('D', 122) || '==', now(), 'nonce-reset-01', repeat('S', 94) || '==');
  if (select state from public.v2_release_state where owner_id = a) <> 'active' then raise exception 'FAIL: check-in did not reset'; end if;
  if (select reminders_sent->'hold' from public.v2_release_state where owner_id = a) <> '[]'::jsonb then raise exception 'FAIL: reminders not cleared'; end if;
end $$;
reset role;

-- ===== refused check-ins: logged, rate limited, never a step towards release =====
set local role service_role;
do $$ declare a uuid := '80000000-0000-0000-0000-00000000000a'; b uuid := '80000000-0000-0000-0000-00000000000b';
  before_chk timestamptz; before_state text; r text; ok boolean; begin
  select last_checkin_at, state into before_chk, before_state from public.v2_release_state where owner_id = a;
  foreach r in array array['malformed','no_key','key_mismatch','bad_signature','stale_ts', 'server_error'] loop
    ok := public.v2_record_checkin_refusal(a, r);
    if not ok then raise exception 'FAIL: first refusal % not logged', r; end if;
    if public.v2_record_checkin_refusal(a, r) then raise exception 'FAIL: refusal % not rate limited', r; end if;
  end loop;
  if (select count(*) from public.v2_release_log where owner_id = a and event = 'checkin_refused') <> 6 then raise exception 'FAIL: refusal log rows'; end if;
  begin perform public.v2_record_checkin_refusal(a, 'because the signature was ' || repeat('Z', 40)); raise exception 'FAIL: free text reason accepted';
  exception when check_violation then null; end;
  if (select last_checkin_at from public.v2_release_state where owner_id = a) <> before_chk then raise exception 'FAIL: refusal moved the clock'; end if;
  if (select state from public.v2_release_state where owner_id = a) <> before_state then raise exception 'FAIL: refusal changed state'; end if;
  if (select last_refusal_at from public.v2_release_state where owner_id = a) is null then raise exception 'FAIL: last_refusal_at not set'; end if;
  -- detail holds only the coarse code
  if exists (select 1 from public.v2_release_log where event = 'checkin_refused' and (detail - 'reason') <> '{}'::jsonb) then raise exception 'FAIL: refusal detail has extra data'; end if;
  -- an owner with no release state is NOT armed by a refusal
  perform public.v2_record_checkin_refusal(b, 'bad_signature');
  if exists (select 1 from public.v2_release_state where owner_id = b) then raise exception 'FAIL: refusal armed an owner'; end if;
end $$;
reset role;
delete from public.v2_release_log where owner_id = '80000000-0000-0000-0000-00000000000b';
-- rate limit expires after an hour
update public.v2_release_log set at = now() - interval '2 hours' where event = 'checkin_refused';
set local role service_role;
do $$ begin
  if not public.v2_record_checkin_refusal('80000000-0000-0000-0000-00000000000a', 'bad_signature') then raise exception 'FAIL: refusal not logged after the hour'; end if;
end $$;
reset role;
-- the owner sees the refusals under RLS
set local role authenticated;
select set_config('request.jwt.claim.sub', '80000000-0000-0000-0000-00000000000a', true);
do $$ begin
  if (select count(*) from public.v2_release_log where event = 'checkin_refused') < 5 then raise exception 'FAIL: owner cannot read refusals'; end if;
end $$;
reset role;

-- a refusal newer than the last check-in postpones release by a full hold window
update public.v2_nominees set released_at = null where owner_id = '80000000-0000-0000-0000-00000000000a';
alter table public.v2_release_state disable trigger v2_release_state_guard_bu;
update public.v2_release_state set state = 'pending_release', released_at = null, hold_reminder_delivered = true,
  state_since = now() - interval '15 days', last_refusal_at = now() - interval '1 day', last_checkin_at = now() - interval '110 days'
 where owner_id = '80000000-0000-0000-0000-00000000000a';
alter table public.v2_release_state enable trigger v2_release_state_guard_bu;
set local role service_role;
do $$ declare a uuid := '80000000-0000-0000-0000-00000000000a'; begin
  begin perform public.v2_release_owner(a); raise exception 'FAIL: released although a refusal is 1 day old'; exception when check_violation then null; end;
end $$;
reset role;
update public.v2_release_state set last_refusal_at = now() - interval '15 days' where owner_id = '80000000-0000-0000-0000-00000000000a';
set local role service_role;
do $$ declare a uuid := '80000000-0000-0000-0000-00000000000a'; begin
  if public.v2_release_owner(a) <> 1 then raise exception 'FAIL: not released once the refusal is a full hold old'; end if;
end $$;
reset role;

-- ONE hold setting: changing the single config value changes v2_release_owner and the tick batch
alter table public.v2_release_state disable trigger v2_release_state_guard_bu;
update public.v2_nominees set released_at = null where owner_id = '80000000-0000-0000-0000-00000000000a';
update public.v2_release_state set state = 'pending_release', released_at = null, hold_reminder_delivered = true,
  state_since = now() - interval '10 days', last_refusal_at = null, last_checkin_at = now() - interval '100 days'
 where owner_id = '80000000-0000-0000-0000-00000000000a';
alter table public.v2_release_state enable trigger v2_release_state_guard_bu;
set local role service_role;
do $$ declare a uuid := '80000000-0000-0000-0000-00000000000a'; row_ record; begin
  begin perform public.v2_release_owner(a); raise exception 'FAIL: released after 10 days with a 14 day hold'; exception when check_violation then null; end;
  select * into row_ from public.v2_release_tick_batch(null, 10) where owner_id = a;
  if row_.hold_days <> 14 then raise exception 'FAIL: batch hold_days %', row_.hold_days; end if;
  if row_.now_ms is null or abs(row_.now_ms - floor(extract(epoch from now()) * 1000)) > 5000 then raise exception 'FAIL: batch now_ms is not database time'; end if;
  update public.v2_release_config set hold_days = 9;
  select * into row_ from public.v2_release_tick_batch(null, 10) where owner_id = a;
  if row_.hold_days <> 9 then raise exception 'FAIL: batch did not follow the config'; end if;
  if public.v2_release_owner(a) <> 1 then raise exception 'FAIL: 10 days elapsed with a 9 day hold should release'; end if;
end $$;
reset role;
update public.v2_release_config set hold_days = 14;

-- tick support: only armed owners are listed, lease, compare-and-set
alter table public.v2_release_state disable trigger v2_release_state_guard_bu;
update public.v2_release_state set state = 'reminding', released_at = null, hold_reminder_delivered = false, last_refusal_at = null
 where owner_id = '80000000-0000-0000-0000-00000000000a';
alter table public.v2_release_state enable trigger v2_release_state_guard_bu;
set local role service_role;
do $$ declare a uuid := '80000000-0000-0000-0000-00000000000a'; b uuid := '80000000-0000-0000-0000-00000000000b'; lc bigint; begin
  if exists (select 1 from public.v2_release_tick_batch(null, 100) where owner_id = b) then raise exception 'FAIL: batch lists an unarmed owner'; end if;
  if not public.v2_release_tick_claim(a, 60) then raise exception 'FAIL: first claim refused'; end if;
  if public.v2_release_tick_claim(a, 60) then raise exception 'FAIL: second overlapping claim granted'; end if;
  perform public.v2_release_tick_done(a);
  if not public.v2_release_tick_claim(a, 60) then raise exception 'FAIL: claim after done refused'; end if;
  perform public.v2_release_tick_done(a);
  select floor(extract(epoch from last_checkin_at) * 1000)::bigint into lc from public.v2_release_state where owner_id = a;
  if public.v2_release_tick_apply(a, 'reminding', lc - 1, 'active', null, false) then raise exception 'FAIL: CAS applied against a stale check-in'; end if;
  if public.v2_release_tick_apply(a, 'active', lc, 'reminding', null, false) then raise exception 'FAIL: CAS applied against a stale state'; end if;
  if not public.v2_release_tick_apply(a, 'reminding', lc, 'active', null, false) then raise exception 'FAIL: CAS refused a current decision'; end if;
end $$;
reset role;

-- ===== owner B isolation, nominee cannot write, anon denied =====
set local role authenticated;
select set_config('request.jwt.claim.sub', '80000000-0000-0000-0000-00000000000b', true);
do $$ begin
  if (select count(*) from public.v2_release_state) <> 0 then raise exception 'FAIL: B sees A state'; end if;
  if (select count(*) from public.v2_checkins) <> 0 then raise exception 'FAIL: B sees A checkins'; end if;
  if (select count(*) from public.v2_release_log) <> 0 then raise exception 'FAIL: B sees A log'; end if;
  if (select count(*) from public.v2_release_settings) <> 0 then raise exception 'FAIL: B sees A settings'; end if;
  begin update public.v2_nominees set released_at = now(); raise exception 'FAIL: B set released_at';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
do $$ begin
  begin perform 1 from public.v2_release_state; raise exception 'FAIL: anon reads state'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.v2_release_settings; raise exception 'FAIL: anon reads settings'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.v2_checkins; raise exception 'FAIL: anon reads checkins'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.v2_release_log; raise exception 'FAIL: anon reads log'; exception when insufficient_privilege then null; end;
  begin perform public.v2_set_inactivity_days(90); raise exception 'FAIL: anon sets days'; exception when insufficient_privilege then null; end;
end $$;
rollback;
\echo release_engine policies OK
