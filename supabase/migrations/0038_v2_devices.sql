-- Lyfos v2 multi-device and vault-approved key changes (card 2026-12-20-lyfos-multi-device, builds on 0030, 0033, 0036, 0037).
-- Re-runnable: every statement is idempotent. 0030-0037 are not edited; this supersedes parts of their comments.
--
-- WHY: a signed-in session alone must never be able to change who may check in, remove a phone or replace the
-- Recovery Kit. New authority comes only from the vault (the Ed25519 identity key) and from devices. Postgres
-- cannot verify either signature, so every privileged write is a SERVICE-ROLE RPC called by the edge function
-- v2-device AFTER it verified the signatures (identity key: Ed25519, device keys: ECDSA P-256) with WebCrypto.
-- The RPCs re-check everything SQL can: ts within +-5 minutes of the DATABASE clock, one-time nonce, who the
-- requesting device is, whether it has been registered long enough, and the state of the thing being changed.
--
-- WHAT CHANGES FOR CLIENTS
--   * vault_kits: clients keep SELECT and a one-time INSERT (the primary key already allows one row per user).
--     They lose UPDATE. user_id, identity_public_key and device_public_key can never change for ANY role.
--     An insert that carries a device key also creates that device's row in v2_devices, established at once.
--   * v2_devices, v2_device_changes: clients read their own rows only and write nothing.
--
-- WHEN A CHANGE TAKES EFFECT (decision: the TICK is the only thing that applies pending changes)
--   * register: at once (the new phone can read, add and check in), alert sent. Powers over others start at
--     established_at = added_at + change_delay_hours (72).
--   * revoke a phone / replace the kit: a pending change that takes effect change_delay_hours after the request,
--     applied by v2_apply_due_changes (called by v2-release-tick). Two things are decided by database TIME at read
--     time, so a late tick never changes the answer: v2_record_checkin and v2_active_device_keys already treat a
--     device whose revoke is due as revoked, and cancel refuses a change whose effective_at has passed.
--   * v2_apply_due_changes is idempotent and safe under overlap: it only touches rows still 'pending', takes each
--     row with FOR UPDATE SKIP LOCKED plus a try-lock on the owner (never waits, so it cannot deadlock with a
--     request), and a row leaves 'pending' exactly once (a trigger forbids anything else).
--   * Alerts: written to the owner's log in the same transaction as the change; delivery goes through the
--     provider interface (edge function at request time, tick when it takes effect), tracked by
--     request_alert_at / effect_alert_at so a failed delivery is retried by the tick.
-- Check with supabase/tests/device_e2e.test.ts (real database, real keys, rolled back) and the updated vault_kits.sql / release_engine.sql.

-- ---------------------------------------------------------------- 0. the delay lives in one place
alter table public.v2_release_config add column if not exists change_delay_hours int not null default 72;
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.v2_release_config'::regclass and conname = 'v2_release_config_change_delay_hours_range') then
    alter table public.v2_release_config add constraint v2_release_config_change_delay_hours_range check (change_delay_hours between 1 and 720);
  end if;
end $$;
comment on column public.v2_release_config.change_delay_hours is 'ONE place for the wait on revoking a phone, replacing the Recovery Kit and a new phone gaining powers: 72 (decided).';

create or replace function public.v2_change_delay()
returns interval language plpgsql stable security definer set search_path = '' as $$
declare h int;
begin
  select change_delay_hours into h from public.v2_release_config where id;
  if h is null then raise exception 'v2_release_config is missing' using errcode = 'no_data_found'; end if;   -- fails closed
  return make_interval(hours => h);
end $$;

-- ---------------------------------------------------------------- 1. v2_devices
create table if not exists public.v2_devices (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  device_pub text not null check (length(device_pub) = 124 and device_pub ~ '^[A-Za-z0-9+/]+={0,2}$'),
  label text check (label is null or length(label) between 1 and 40),
  added_at timestamptz not null default now(),
  established_at timestamptz not null,          -- added_at + change_delay_hours at register; added_at for the signup key and the backfill
  revoked_at timestamptz,
  check (established_at >= added_at),
  check (revoked_at is null or revoked_at >= added_at)
);
-- A key is registered once, ever: a revoked key can never come back, and one key cannot belong to two owners.
create unique index if not exists v2_devices_pub_uniq on public.v2_devices (device_pub);
create index if not exists v2_devices_owner_idx on public.v2_devices (owner_id) where revoked_at is null;
alter table public.v2_devices enable row level security;
revoke all on public.v2_devices from anon, authenticated, service_role;
grant select on public.v2_devices to authenticated;
grant select on public.v2_devices to service_role;
drop policy if exists v2_devices_select_owner on public.v2_devices;
create policy v2_devices_select_owner on public.v2_devices for select to authenticated using (owner_id = auth.uid());

create or replace function public.v2_devices_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.id is distinct from old.id or new.owner_id is distinct from old.owner_id or new.device_pub is distinct from old.device_pub
     or new.added_at is distinct from old.added_at or new.established_at is distinct from old.established_at then
    raise exception 'v2_devices: only revoked_at may change' using errcode = 'check_violation';
  end if;
  if old.revoked_at is not null and new.revoked_at is distinct from old.revoked_at then
    raise exception 'v2_devices: a revoked device stays revoked' using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists v2_devices_guard_bu on public.v2_devices;
create trigger v2_devices_guard_bu before update on public.v2_devices for each row execute function public.v2_devices_guard();

-- Backfill: the signup key, established. Only well-formed keys (an old malformed value could never have checked in).
insert into public.v2_devices (owner_id, device_pub, added_at, established_at)
select k.user_id, k.device_public_key, coalesce(k.created_at, now()), coalesce(k.created_at, now())
  from public.vault_kits k
 where k.device_public_key is not null and length(k.device_public_key) = 124 and k.device_public_key ~ '^[A-Za-z0-9+/]+={0,2}$'
on conflict (device_pub) do nothing;

-- ---------------------------------------------------------------- 2. pending changes
create table if not exists public.v2_device_changes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('register', 'revoke', 'rotate_kit')),
  target_device_id uuid references public.v2_devices(id) on delete cascade,   -- register: the new device; revoke: the phone being removed
  requested_by uuid references public.v2_devices(id) on delete set null,      -- the device that signed the request (a new phone for register)
  requested_at timestamptz not null default now(),
  effective_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'applied', 'cancelled', 'void')),
  resolved_at timestamptz,
  cancelled_by uuid references public.v2_devices(id) on delete set null,
  old_kit_hash text,                 -- rotate_kit: hex sha256 of the kit blob this replaces
  new_kit_hash text,
  new_kit_blob text,                 -- ciphertext; dropped once the change leaves 'pending'
  new_e2ee_backup boolean,
  request_alert_at timestamptz,
  effect_alert_at timestamptz,
  check ((status = 'pending') = (resolved_at is null)),
  check (kind <> 'rotate_kit' or status <> 'pending' or (new_kit_blob is not null and old_kit_hash is not null and new_kit_hash is not null)),
  check (kind <> 'revoke' or target_device_id is not null)
);
create unique index if not exists v2_device_changes_one_pending_rotate on public.v2_device_changes (owner_id) where kind = 'rotate_kit' and status = 'pending';
create unique index if not exists v2_device_changes_one_pending_revoke on public.v2_device_changes (target_device_id) where kind = 'revoke' and status = 'pending';
create index if not exists v2_device_changes_due_idx on public.v2_device_changes (effective_at) where status = 'pending';
create index if not exists v2_device_changes_owner_idx on public.v2_device_changes (owner_id, requested_at desc);
alter table public.v2_device_changes enable row level security;
revoke all on public.v2_device_changes from anon, authenticated, service_role;
grant select on public.v2_device_changes to authenticated;
grant select on public.v2_device_changes to service_role;
drop policy if exists v2_device_changes_select_owner on public.v2_device_changes;
create policy v2_device_changes_select_owner on public.v2_device_changes for select to authenticated using (owner_id = auth.uid());

-- a change leaves 'pending' exactly once; its facts never change
create or replace function public.v2_device_changes_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.id is distinct from old.id or new.owner_id is distinct from old.owner_id or new.kind is distinct from old.kind
     or new.target_device_id is distinct from old.target_device_id or new.requested_at is distinct from old.requested_at
     or new.effective_at is distinct from old.effective_at or new.old_kit_hash is distinct from old.old_kit_hash
     or new.new_kit_hash is distinct from old.new_kit_hash then
    raise exception 'v2_device_changes: facts of a change cannot change' using errcode = 'check_violation';
  end if;
  if old.status <> 'pending' and (new.status is distinct from old.status or new.resolved_at is distinct from old.resolved_at
                                  or new.cancelled_by is distinct from old.cancelled_by) then
    raise exception 'v2_device_changes: a resolved change is final' using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists v2_device_changes_guard_bu on public.v2_device_changes;
create trigger v2_device_changes_guard_bu before update on public.v2_device_changes for each row execute function public.v2_device_changes_guard();

-- ---------------------------------------------------------------- 3. one-time nonces
create table if not exists public.v2_device_nonces (
  owner_id uuid not null references auth.users(id) on delete cascade,
  nonce text not null check (length(nonce) between 8 and 128),
  at timestamptz not null default now(),
  primary key (owner_id, nonce)
);
alter table public.v2_device_nonces enable row level security;      -- no policy, no grant: nobody but the definer functions
revoke all on public.v2_device_nonces from anon, authenticated, service_role;

-- ---------------------------------------------------------------- 4. log events
alter table public.v2_release_log drop constraint if exists v2_release_log_event_check;
alter table public.v2_release_log add constraint v2_release_log_event_check
  check (event in ('checkin', 'state_change', 'reminder', 'released', 'settings', 'checkin_refused',
                   'device_registered', 'device_revoke_requested', 'device_revoked', 'kit_replace_requested', 'kit_replaced',
                   'change_cancelled', 'device_refused'));

-- ---------------------------------------------------------------- 5. vault_kits: no client UPDATE, immutable keys
revoke update on public.vault_kits from authenticated;
drop policy if exists vault_kits_update_own on public.vault_kits;

-- user_id, the identity key and the signup device key never change, for any role (clients cannot update at all now;
-- this also stops a service-role slip). The kit blob changes only through v2_apply_due_changes, which also satisfies
-- the 0033 trigger (version + 1, rotated_from = sha256 of the old blob).
create or replace function public.vault_kits_immutable()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.user_id is distinct from old.user_id then
    raise exception 'vault_kits: user_id cannot change' using errcode = 'check_violation';
  end if;
  if new.identity_public_key is distinct from old.identity_public_key then
    raise exception 'vault_kits: the identity key never changes' using errcode = 'check_violation';
  end if;
  if new.device_public_key is distinct from old.device_public_key then
    raise exception 'vault_kits: device keys change only through v2_devices' using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists vault_kits_immutable on public.vault_kits;
create trigger vault_kits_immutable before update on public.vault_kits for each row execute function public.vault_kits_immutable();

-- INSERT is the create path, once. A device key, if present, must be well formed and becomes an established device.
create or replace function public.vault_kits_after_insert_device()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.device_public_key is not null then
    if length(new.device_public_key) <> 124 or new.device_public_key !~ '^[A-Za-z0-9+/]+={0,2}$' then
      raise exception 'vault_kits: malformed device key' using errcode = 'check_violation';
    end if;
    if exists (select 1 from public.v2_devices where device_pub = new.device_public_key) then
      raise exception 'vault_kits: device key already registered' using errcode = 'check_violation';
    end if;
    insert into public.v2_devices (owner_id, device_pub, added_at, established_at) values (new.user_id, new.device_public_key, now(), now());
    insert into public.v2_release_log (owner_id, event, detail) values (new.user_id, 'device_registered', jsonb_build_object('how', 'signup'));
  end if;
  return new;
end $$;
revoke all on function public.vault_kits_after_insert_device() from public, anon, authenticated;
drop trigger if exists vault_kits_after_insert_device on public.vault_kits;
create trigger vault_kits_after_insert_device after insert on public.vault_kits for each row execute function public.vault_kits_after_insert_device();

-- ---------------------------------------------------------------- 6. helpers (not callable by any client role)
-- ts within +-5 minutes of the database clock and a one-time nonce. A replay is a unique_violation (23505).
create or replace function public.v2_device_consume(p_owner uuid, p_ts timestamptz, p_nonce text)
returns void language plpgsql security definer set search_path = '' as $$
declare t timestamptz := now();
begin
  if p_ts is null or abs(extract(epoch from (t - p_ts))) > 300 then
    raise exception 'v2_device: stale_ts' using errcode = 'check_violation';
  end if;
  if p_nonce is null or length(p_nonce) not between 8 and 128 then
    raise exception 'v2_device: invalid' using errcode = 'check_violation';
  end if;
  delete from public.v2_device_nonces where owner_id = p_owner and at < t - interval '1 hour';   -- far outside the ts window: cannot be replayed
  insert into public.v2_device_nonces (owner_id, nonce, at) values (p_owner, p_nonce, t);
end $$;

-- The owner's device for this key if it is registered, not revoked and not already due to be revoked; else null row.
create or replace function public.v2_device_live(p_owner uuid, p_pub text)
returns public.v2_devices language sql stable security definer set search_path = '' as $$
  select d.* from public.v2_devices d
   where d.owner_id = p_owner and d.device_pub = p_pub and d.revoked_at is null
     and not exists (select 1 from public.v2_device_changes c
                      where c.target_device_id = d.id and c.kind = 'revoke' and c.status = 'pending' and c.effective_at <= now());
$$;

-- A device that may request things: live AND registered for the full delay.
create or replace function public.v2_device_requester(p_owner uuid, p_pub text)
returns public.v2_devices language plpgsql stable security definer set search_path = '' as $$
declare d public.v2_devices;
begin
  d := public.v2_device_live(p_owner, p_pub);
  if d.id is null then raise exception 'v2_device: no_device' using errcode = 'check_violation'; end if;
  if d.established_at > now() then raise exception 'v2_device: not_established' using errcode = 'check_violation'; end if;
  return d;
end $$;

create or replace function public.v2_device_owner_lock(p_owner uuid)
returns void language sql security definer set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('v2_device:' || p_owner::text, 0));
$$;

revoke all on function public.v2_change_delay() from public, anon, authenticated;
revoke all on function public.v2_device_consume(uuid, timestamptz, text) from public, anon, authenticated, service_role;
revoke all on function public.v2_device_live(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.v2_device_requester(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.v2_device_owner_lock(uuid) from public, anon, authenticated, service_role;
grant execute on function public.v2_change_delay() to service_role;

-- ---------------------------------------------------------------- 7. service-role RPCs (called by v2-device after it verified the signatures)
create or replace function public.v2_owner_identity_key(p_owner uuid)
returns text language sql stable security definer set search_path = '' as $$
  select identity_public_key from public.vault_kits where user_id = p_owner;
$$;

create or replace function public.v2_active_device_keys(p_owner uuid)
returns setof text language sql stable security definer set search_path = '' as $$
  select d.device_pub from public.v2_devices d
   where d.owner_id = p_owner and d.revoked_at is null
     and not exists (select 1 from public.v2_device_changes c
                      where c.target_device_id = d.id and c.kind = 'revoke' and c.status = 'pending' and c.effective_at <= now())
   order by d.added_at;
$$;

-- Register a new phone: works at once, is NOT a check-in, never touches release state.
create or replace function public.v2_device_register(p_owner uuid, p_device_pub text, p_label text, p_ts timestamptz, p_nonce text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t timestamptz := now(); est timestamptz := now() + public.v2_change_delay(); d uuid; c uuid;
begin
  perform public.v2_device_owner_lock(p_owner);
  perform public.v2_device_consume(p_owner, p_ts, p_nonce);
  if not exists (select 1 from public.vault_kits where user_id = p_owner) then
    raise exception 'v2_device: no_vault' using errcode = 'check_violation';
  end if;
  if p_device_pub is null or length(p_device_pub) <> 124 or p_device_pub !~ '^[A-Za-z0-9+/]+={0,2}$'
     or (p_label is not null and length(p_label) not between 1 and 40) then
    raise exception 'v2_device: invalid' using errcode = 'check_violation';
  end if;
  if (select count(*) from public.v2_devices where owner_id = p_owner and revoked_at is null) >= 8 then
    raise exception 'v2_device: limit' using errcode = 'check_violation';
  end if;
  begin
    insert into public.v2_devices (owner_id, device_pub, label, added_at, established_at) values (p_owner, p_device_pub, p_label, t, est) returning id into d;
  exception when unique_violation then
    raise exception 'v2_device: conflict' using errcode = 'check_violation';
  end;
  insert into public.v2_device_changes (owner_id, kind, target_device_id, requested_by, requested_at, effective_at, status, resolved_at)
    values (p_owner, 'register', d, d, t, t, 'applied', t) returning id into c;
  insert into public.v2_release_log (owner_id, event, detail)
    values (p_owner, 'device_registered', jsonb_build_object('device_id', d, 'change_id', c, 'limited_until', est));
  return jsonb_build_object('device_id', d, 'change_id', c, 'established_at', est);
end $$;

-- Request removal of a phone. Needs a requesting device registered for the full delay. Takes effect after the delay.
create or replace function public.v2_device_revoke_request(p_owner uuid, p_requester_pub text, p_target_pub text, p_ts timestamptz, p_nonce text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t timestamptz := now(); req public.v2_devices; tgt public.v2_devices; c uuid; eff timestamptz := now() + public.v2_change_delay(); others int;
begin
  perform public.v2_device_owner_lock(p_owner);
  perform public.v2_device_consume(p_owner, p_ts, p_nonce);
  req := public.v2_device_requester(p_owner, p_requester_pub);
  tgt := public.v2_device_live(p_owner, p_target_pub);
  if tgt.id is null then raise exception 'v2_device: not_found' using errcode = 'check_violation'; end if;
  -- never leave the owner with nothing that can check in: at least one other live phone that is not itself being removed
  select count(*) into others from public.v2_devices d
   where d.owner_id = p_owner and d.revoked_at is null and d.id <> tgt.id
     and not exists (select 1 from public.v2_device_changes x where x.target_device_id = d.id and x.kind = 'revoke' and x.status = 'pending');
  if others < 1 then raise exception 'v2_device: would_lock_out' using errcode = 'check_violation'; end if;
  begin
    insert into public.v2_device_changes (owner_id, kind, target_device_id, requested_by, requested_at, effective_at)
      values (p_owner, 'revoke', tgt.id, req.id, t, eff) returning id into c;
  exception when unique_violation then
    raise exception 'v2_device: conflict' using errcode = 'check_violation';
  end;
  insert into public.v2_release_log (owner_id, event, detail)
    values (p_owner, 'device_revoke_requested', jsonb_build_object('change_id', c, 'target', tgt.id, 'requested_by', req.id, 'effective_at', eff));
  return jsonb_build_object('change_id', c, 'effective_at', eff);
end $$;

-- Request a Recovery Kit replacement. The old kit stays in force until it takes effect.
create or replace function public.v2_kit_rotate_request(p_owner uuid, p_requester_pub text, p_old_hash text, p_new_blob text, p_new_hash text, p_e2ee boolean, p_ts timestamptz, p_nonce text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t timestamptz := now(); req public.v2_devices; cur text; c uuid; eff timestamptz := now() + public.v2_change_delay();
begin
  perform public.v2_device_owner_lock(p_owner);
  perform public.v2_device_consume(p_owner, p_ts, p_nonce);
  req := public.v2_device_requester(p_owner, p_requester_pub);
  select kit_blob into cur from public.vault_kits where user_id = p_owner for update;
  if not found then raise exception 'v2_device: no_vault' using errcode = 'check_violation'; end if;
  if p_new_blob is null or length(p_new_blob) not between 1 and 65536 or p_e2ee is null
     or p_new_hash is distinct from encode(sha256(convert_to(p_new_blob, 'UTF8')), 'hex')
     or p_new_hash = p_old_hash then
    raise exception 'v2_device: invalid' using errcode = 'check_violation';
  end if;
  if p_old_hash is distinct from encode(sha256(convert_to(cur, 'UTF8')), 'hex') then
    raise exception 'v2_device: conflict' using errcode = 'check_violation';     -- the kit changed under the requester
  end if;
  begin
    insert into public.v2_device_changes (owner_id, kind, requested_by, requested_at, effective_at, old_kit_hash, new_kit_hash, new_kit_blob, new_e2ee_backup)
      values (p_owner, 'rotate_kit', req.id, t, eff, p_old_hash, p_new_hash, p_new_blob, p_e2ee) returning id into c;
  exception when unique_violation then
    raise exception 'v2_device: conflict' using errcode = 'check_violation';
  end;
  insert into public.v2_release_log (owner_id, event, detail)
    values (p_owner, 'kit_replace_requested', jsonb_build_object('change_id', c, 'requested_by', req.id, 'effective_at', eff));
  return jsonb_build_object('change_id', c, 'effective_at', eff);
end $$;

-- Cancel a pending change. A device may cancel a change if it asked for it, or if it was already registered for the
-- full delay when the change was requested (so a phone that became powerful LATER cannot cancel its own removal).
create or replace function public.v2_device_cancel(p_owner uuid, p_requester_pub text, p_change uuid, p_ts timestamptz, p_nonce text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t timestamptz := now(); req public.v2_devices; ch public.v2_device_changes;
begin
  perform public.v2_device_owner_lock(p_owner);
  perform public.v2_device_consume(p_owner, p_ts, p_nonce);
  req := public.v2_device_live(p_owner, p_requester_pub);
  if req.id is null then raise exception 'v2_device: no_device' using errcode = 'check_violation'; end if;
  select * into ch from public.v2_device_changes where id = p_change and owner_id = p_owner for update;
  if not found then raise exception 'v2_device: not_found' using errcode = 'check_violation'; end if;
  if ch.status <> 'pending' or ch.effective_at <= t then raise exception 'v2_device: conflict' using errcode = 'check_violation'; end if;
  if not (ch.requested_by = req.id or req.established_at <= ch.requested_at) then
    raise exception 'v2_device: not_established' using errcode = 'check_violation';
  end if;
  update public.v2_device_changes set status = 'cancelled', resolved_at = t, cancelled_by = req.id, new_kit_blob = null where id = ch.id;
  insert into public.v2_release_log (owner_id, event, detail)
    values (p_owner, 'change_cancelled', jsonb_build_object('change_id', ch.id, 'kind', ch.kind, 'cancelled_by', req.id));
  return jsonb_build_object('change_id', ch.id);
end $$;

-- ---------------------------------------------------------------- 8. applying due changes (tick)
create or replace function public.v2_apply_due_changes(p_limit int)
returns table (change_id uuid, owner_id uuid, kind text, outcome text) language plpgsql security definer set search_path = '' as $$
declare ch public.v2_device_changes; t timestamptz := now(); cur text; remaining int; n int := 0; lim int := greatest(1, least(coalesce(p_limit, 100), 500)); res text;
begin
  for ch in
    select * from public.v2_device_changes x
     where x.status = 'pending' and x.kind in ('revoke', 'rotate_kit') and x.effective_at <= now()
     order by x.effective_at limit lim for update skip locked
  loop
    if not pg_try_advisory_xact_lock(hashtextextended('v2_device:' || ch.owner_id::text, 0)) then continue; end if;   -- a request is in flight for this owner: next tick
    res := null;
    if ch.kind = 'revoke' then
      select count(*) into remaining from public.v2_devices d where d.owner_id = ch.owner_id and d.revoked_at is null and d.id <> ch.target_device_id;
      if exists (select 1 from public.v2_devices d where d.id = ch.target_device_id and d.revoked_at is not null) then res := 'void';
      elsif remaining < 1 then res := 'void';                 -- would leave nothing able to check in: refuse, owner sees it in the log
      else
        update public.v2_devices set revoked_at = t where id = ch.target_device_id;
        res := 'applied';
      end if;
      update public.v2_device_changes set status = res, resolved_at = t where id = ch.id;
      insert into public.v2_release_log (owner_id, event, detail)
        values (ch.owner_id, case when res = 'applied' then 'device_revoked' else 'device_refused' end,
                jsonb_build_object('change_id', ch.id, 'target', ch.target_device_id) || case when res = 'void' then jsonb_build_object('reason', 'revoke_not_applied') else '{}'::jsonb end);
    else
      select kit_blob into cur from public.vault_kits where user_id = ch.owner_id for update;
      if not found or encode(sha256(convert_to(cur, 'UTF8')), 'hex') is distinct from ch.old_kit_hash then
        res := 'void';
      else
        update public.vault_kits set kit_blob = ch.new_kit_blob, kit_version = kit_version + 1, rotated_from = ch.old_kit_hash,
               e2ee_backup = coalesce(ch.new_e2ee_backup, e2ee_backup)
         where user_id = ch.owner_id;
        res := 'applied';
      end if;
      update public.v2_device_changes set status = res, resolved_at = t, new_kit_blob = null where id = ch.id;
      insert into public.v2_release_log (owner_id, event, detail)
        values (ch.owner_id, case when res = 'applied' then 'kit_replaced' else 'device_refused' end,
                jsonb_build_object('change_id', ch.id) || case when res = 'void' then jsonb_build_object('reason', 'kit_replace_not_applied') else '{}'::jsonb end);
    end if;
    n := n + 1;
    change_id := ch.id; owner_id := ch.owner_id; kind := ch.kind; outcome := res;
    return next;
  end loop;
end $$;

-- ---------------------------------------------------------------- 9. alerts bookkeeping (delivery itself is the provider interface)
create or replace function public.v2_device_alerts_due(p_limit int)
returns table (change_id uuid, owner_id uuid, kind text, phase text, effective_at timestamptz) language sql stable security definer set search_path = '' as $$
  select a.id, a.owner_id, a.kind, a.phase, a.effective_at from (
    select c.id, c.owner_id, c.kind, 'requested'::text as phase, c.effective_at, c.requested_at as at
      from public.v2_device_changes c where c.request_alert_at is null and c.requested_at > now() - interval '7 days'
    union all
    select c.id, c.owner_id, c.kind, 'effective'::text, c.effective_at, c.resolved_at
      from public.v2_device_changes c
     where c.kind in ('revoke', 'rotate_kit') and c.status = 'applied' and c.effect_alert_at is null and c.resolved_at > now() - interval '7 days'
  ) a(id, owner_id, kind, phase, effective_at, at)
  order by a.at limit greatest(1, least(coalesce(p_limit, 100), 500));
$$;

create or replace function public.v2_device_alert_mark(p_change uuid, p_phase text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_phase = 'requested' then update public.v2_device_changes set request_alert_at = coalesce(request_alert_at, now()) where id = p_change;
  elsif p_phase = 'effective' then update public.v2_device_changes set effect_alert_at = coalesce(effect_alert_at, now()) where id = p_change;
  else raise exception 'v2_device_alert_mark: unknown phase' using errcode = 'check_violation'; end if;
end $$;

-- A refused device request, for an AUTHENTICATED owner: closed list of reasons, at most one log row per action+reason per hour.
create or replace function public.v2_device_refusal(p_owner uuid, p_action text, p_reason text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare t timestamptz := now();
begin
  if p_action not in ('register', 'revoke', 'rotate_kit', 'cancel', 'unknown')
     or p_reason not in ('malformed', 'bad_signature', 'stale_ts', 'no_device', 'not_established', 'not_found', 'conflict', 'limit', 'no_vault', 'would_lock_out', 'replayed', 'server_error') then
    raise exception 'v2_device_refusal: unknown action or reason' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from auth.users where id = p_owner) then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended('v2_dev_refusal:' || p_owner::text || p_action || p_reason, 0));
  if exists (select 1 from public.v2_release_log where owner_id = p_owner and event = 'device_refused'
              and detail->>'action' = p_action and detail->>'reason' = p_reason and at > t - interval '1 hour') then return false; end if;
  insert into public.v2_release_log (owner_id, event, detail) values (p_owner, 'device_refused', jsonb_build_object('action', p_action, 'reason', p_reason));
  return true;
end $$;

-- ---------------------------------------------------------------- 10. check-in: any live device of the owner (0036/0037 rules unchanged)
create or replace function public.v2_record_checkin(p_owner uuid, p_device_pub text, p_ts timestamptz, p_nonce text, p_sig text)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare t timestamptz := now(); prev text; d public.v2_devices;
begin
  if not exists (select 1 from public.v2_active_device_keys(p_owner)) then
    raise exception 'v2_record_checkin: no registered device key' using errcode = 'no_data_found';
  end if;
  d := public.v2_device_live(p_owner, p_device_pub);
  if d.id is null then
    raise exception 'v2_record_checkin: device key is not the registered key' using errcode = 'check_violation';
  end if;
  if p_ts is null or abs(extract(epoch from (t - p_ts))) > 300 then
    raise exception 'v2_record_checkin: ts outside +-5 minutes of server time' using errcode = 'check_violation';
  end if;
  insert into public.v2_checkins (owner_id, device_pub, ts, nonce, sig, received_at)
    values (p_owner, p_device_pub, p_ts, p_nonce, p_sig, t);   -- unique (owner_id, nonce) rejects replays

  select state into prev from public.v2_release_state where owner_id = p_owner for update;
  if not found then
    insert into public.v2_release_state (owner_id, state, state_since, last_checkin_at, reminders_sent)
      values (p_owner, 'active', t, t, jsonb_build_object('cycleCheckinAt', null, 'inactivity', '[]'::jsonb, 'hold', '[]'::jsonb));
  elsif prev <> 'released' then
    update public.v2_release_state
       set state = 'active', state_since = case when prev = 'active' then state_since else t end,
           last_checkin_at = t, hold_reminder_delivered = false,
           reminders_sent = jsonb_build_object('cycleCheckinAt', null, 'inactivity', '[]'::jsonb, 'hold', '[]'::jsonb),
           updated_at = t
     where owner_id = p_owner;
  else
    update public.v2_release_state set last_checkin_at = t, updated_at = t where owner_id = p_owner;
  end if;
  insert into public.v2_release_log (owner_id, event, from_state, to_state, detail)
    values (p_owner, 'checkin', prev, case when prev = 'released' then 'released' else 'active' end,
            jsonb_build_object('nonce', p_nonce));
  return t;
end $$;

-- ---------------------------------------------------------------- 11. privileges: service role only, none for any client
do $$
declare f text;
begin
  foreach f in array array[
    'v2_owner_identity_key(uuid)',
    'v2_active_device_keys(uuid)',
    'v2_device_register(uuid, text, text, timestamptz, text)',
    'v2_device_revoke_request(uuid, text, text, timestamptz, text)',
    'v2_kit_rotate_request(uuid, text, text, text, text, boolean, timestamptz, text)',
    'v2_device_cancel(uuid, text, uuid, timestamptz, text)',
    'v2_apply_due_changes(int)',
    'v2_device_alerts_due(int)',
    'v2_device_alert_mark(uuid, text)',
    'v2_device_refusal(uuid, text, text)',
    'v2_record_checkin(uuid, text, timestamptz, text, text)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
