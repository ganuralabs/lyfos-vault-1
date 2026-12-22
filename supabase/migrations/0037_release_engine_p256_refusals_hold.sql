-- Release engine, slice 3 corrections and additions (builds on 0036; 0036 is not edited, this supersedes its comments).
-- Re-runnable: every statement is idempotent.
--
-- 1. DEVICE KEY FORMAT FIX. 0036 assumed an Ed25519 key (44-char public key, 88-char signature). That is wrong.
--    The device key (apps/mobile/modules/lyfos-keystore, Swift and Kotlin) is ECDSA P-256:
--      * public key  = X.509 SubjectPublicKeyInfo DER, 91 bytes, base64 with padding = exactly 124 characters
--      * signature   = ASN.1 DER ECDSA over SHA-256, variable length (about 68-72 bytes, 92-96 base64 chars)
--    (The vault IDENTITY key in vault_kits.identity_public_key IS Ed25519 / 44 chars; only the DEVICE key is P-256.)
--    Postgres cannot verify P-256 either, so the trust model of 0036 stands: v2_record_checkin is service role
--    only and the edge function v2-checkin verifies the signature with WebCrypto before calling it.
-- 2. REFUSED CHECK-INS are visible: v2_record_checkin_refusal writes a rate-limited log row with a coarse reason
--    code, and remembers the latest refusal time. A refusal never resets the clock and never changes state, and
--    while one is newer than the last valid check-in, v2_release_owner will not release until a full hold window
--    has passed since it.
-- 3. HOLD LENGTH lives in exactly one place: the single-row table v2_release_config (14 days, decided).
--    The per-owner v2_release_settings.hold_days column is dropped. v2_release_owner and the tick read the table.
-- 4. TICK SUPPORT for the edge function v2-release-tick: a batch reader that returns database time, a per-owner
--    lease so two overlapping ticks cannot process the same owner at once, and a compare-and-set apply so a
--    check-in that lands mid-tick is never overwritten by a stale decision.

-- ---------------------------------------------------------------- 1. P-256 lengths
alter table public.v2_checkins drop constraint if exists v2_checkins_device_pub_check;
alter table public.v2_checkins drop constraint if exists v2_checkins_sig_check;
alter table public.v2_checkins add constraint v2_checkins_device_pub_check
  check (length(device_pub) = 124) not valid;     -- base64 of a 91-byte P-256 SPKI
alter table public.v2_checkins add constraint v2_checkins_sig_check
  check (length(sig) between 80 and 100) not valid; -- base64 of a DER ECDSA signature (~68-72 bytes -> 92-96 chars)
comment on column public.v2_checkins.device_pub is 'Device public key: ECDSA P-256, X.509 SPKI DER (91 bytes), base64, exactly 124 chars.';
comment on column public.v2_checkins.sig is 'ECDSA P-256 / SHA-256 signature, ASN.1 DER (variable, ~68-72 bytes), base64, 80-100 chars. Verified in the edge function, not in SQL.';
comment on function public.v2_record_checkin(uuid, text, timestamptz, text, text) is
  'Service role only, called by v2-checkin AFTER it verified the ECDSA P-256 (SHA-256, DER) signature with WebCrypto. Rechecks the registered key, ts within +-5 min of database time, unused nonce.';

-- ---------------------------------------------------------------- 3. single hold-length config
create table if not exists public.v2_release_config (
  id boolean primary key default true check (id),            -- one row only
  hold_days int not null check (hold_days between 1 and 60),
  updated_at timestamptz not null default now()
);
alter table public.v2_release_config enable row level security;
revoke all on public.v2_release_config from anon, authenticated, service_role;
grant select on public.v2_release_config to authenticated;   -- owners may read the value; nobody but the service role writes it
grant select, insert, update on public.v2_release_config to service_role;
drop policy if exists v2_release_config_select on public.v2_release_config;
create policy v2_release_config_select on public.v2_release_config for select to authenticated using (true);
insert into public.v2_release_config (id, hold_days) values (true, 14) on conflict (id) do nothing;
comment on table public.v2_release_config is
  'Single row. hold_days is the ONLY place the release hold window length is defined (decided: 14 days). Read by v2_release_owner and the tick.';

alter table public.v2_release_settings drop column if exists hold_days;

-- fails closed: no config row means no release
create or replace function public.v2_release_hold_days()
returns int language plpgsql stable security definer set search_path = '' as $$
declare h int;
begin
  select hold_days into h from public.v2_release_config where id;
  if h is null then raise exception 'v2_release_config is missing' using errcode = 'no_data_found'; end if;
  return h;
end $$;
revoke all on function public.v2_release_hold_days() from public, anon, authenticated;
grant execute on function public.v2_release_hold_days() to service_role;

-- ---------------------------------------------------------------- 2. refusals
alter table public.v2_release_log drop constraint if exists v2_release_log_event_check;
alter table public.v2_release_log add constraint v2_release_log_event_check
  check (event in ('checkin', 'state_change', 'reminder', 'released', 'settings', 'checkin_refused'));

alter table public.v2_release_state add column if not exists last_refusal_at timestamptz;
alter table public.v2_release_state add column if not exists tick_lease_until timestamptz;

-- Service role (edge function v2-checkin) for an AUTHENTICATED owner whose check-in was refused.
-- Reasons are a closed list (no signature, key or token ever lands here). The log row is rate limited to one per
-- reason per owner per hour; last_refusal_at (used by the release gate) is updated on EVERY refusal, but only on an
-- existing, not yet released state row: a refusal never creates release state. Returns true if a log row was written.
create or replace function public.v2_record_checkin_refusal(p_owner uuid, p_reason text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare t timestamptz := now(); logged boolean := false;
begin
  if p_reason is null or p_reason not in ('malformed', 'no_key', 'key_mismatch', 'bad_signature', 'stale_ts', 'server_error') then
    raise exception 'v2_record_checkin_refusal: unknown reason' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from auth.users where id = p_owner) then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended('v2_refusal:' || p_owner::text || ':' || p_reason, 0));
  update public.v2_release_state set last_refusal_at = t
   where owner_id = p_owner and state <> 'released';
  if not exists (
    select 1 from public.v2_release_log
     where owner_id = p_owner and event = 'checkin_refused' and detail->>'reason' = p_reason and at > t - interval '1 hour'
  ) then
    insert into public.v2_release_log (owner_id, event, detail) values (p_owner, 'checkin_refused', jsonb_build_object('reason', p_reason));
    logged := true;
  end if;
  return logged;
end $$;
revoke all on function public.v2_record_checkin_refusal(uuid, text) from public, anon, authenticated;
grant execute on function public.v2_record_checkin_refusal(uuid, text) to service_role;

-- Release: the hold length comes from v2_release_config; a refusal newer than the last valid check-in postpones
-- release until a full hold window has passed since that refusal. (Replaces the 0036 definition.)
create or replace function public.v2_release_owner(p_owner uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare st public.v2_release_state; hold int := public.v2_release_hold_days(); n int; t timestamptz := now();
begin
  select * into st from public.v2_release_state where owner_id = p_owner for update;
  if not found or st.state <> 'pending_release' then
    raise exception 'v2_release_owner: owner is not pending_release' using errcode = 'check_violation';
  end if;
  if t < st.state_since + make_interval(days => hold) then
    raise exception 'v2_release_owner: hold window has not elapsed' using errcode = 'check_violation';
  end if;
  if st.last_refusal_at is not null and st.last_refusal_at > st.last_checkin_at
     and t < st.last_refusal_at + make_interval(days => hold) then
    raise exception 'v2_release_owner: a refused check-in is newer than the last valid one; waiting a full hold window'
      using errcode = 'check_violation';
  end if;
  if not st.hold_reminder_delivered then
    raise exception 'v2_release_owner: no hold reminder was delivered' using errcode = 'check_violation';
  end if;
  update public.v2_nominees set released_at = t
   where owner_id = p_owner and status <> 'removed' and released_at is null;
  get diagnostics n = row_count;
  update public.v2_release_state set state = 'released', state_since = t, released_at = t, updated_at = t
   where owner_id = p_owner;
  insert into public.v2_release_log (owner_id, event, from_state, to_state, detail)
    values (p_owner, 'released', 'pending_release', 'released', jsonb_build_object('nominees', n));
  return n;
end $$;

-- ---------------------------------------------------------------- 4. tick support
-- Database time, in epoch ms, plus every fact the machine needs. Only owners that already have a release_state row
-- (created by a first valid check-in) are listed: the tick can never arm an owner. Keyset paging by owner_id.
create or replace function public.v2_release_tick_batch(p_after uuid, p_limit int)
returns table (
  owner_id uuid, state text, state_since_ms bigint, last_checkin_ms bigint, reminders_sent jsonb,
  hold_reminder_delivered boolean, last_refusal_ms bigint, inactivity_days int, paused_until_ms bigint,
  hold_days int, now_ms bigint
) language plpgsql security definer set search_path = '' as $$
declare hold int := public.v2_release_hold_days();
begin
  return query
  select s.owner_id, s.state,
         floor(extract(epoch from s.state_since) * 1000)::bigint,
         floor(extract(epoch from s.last_checkin_at) * 1000)::bigint,
         s.reminders_sent, s.hold_reminder_delivered,
         case when s.last_refusal_at is null then null else floor(extract(epoch from s.last_refusal_at) * 1000)::bigint end,
         coalesce(c.inactivity_days, 90),
         case when c.paused_until is null then null else floor(extract(epoch from c.paused_until) * 1000)::bigint end,
         hold,
         floor(extract(epoch from now()) * 1000)::bigint
    from public.v2_release_state s
    left join public.v2_release_settings c on c.owner_id = s.owner_id
   where s.state <> 'released' and (p_after is null or s.owner_id > p_after)
   order by s.owner_id
   limit greatest(1, least(coalesce(p_limit, 100), 500));
end $$;

-- Per-owner lease: only one tick at a time may work on an owner. Expires by itself if a tick crashes.
create or replace function public.v2_release_tick_claim(p_owner uuid, p_lease_seconds int)
returns boolean language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  update public.v2_release_state
     set tick_lease_until = now() + make_interval(secs => greatest(10, least(coalesce(p_lease_seconds, 120), 900)))
   where owner_id = p_owner and state <> 'released' and (tick_lease_until is null or tick_lease_until <= now());
  get diagnostics n = row_count;
  return n = 1;
end $$;
create or replace function public.v2_release_tick_done(p_owner uuid)
returns void language sql security definer set search_path = '' as $$
  update public.v2_release_state set tick_lease_until = null where owner_id = p_owner;
$$;

-- Compare-and-set apply: persists the machine's decision only if the row is still what the decision was computed
-- from (same state, same last_checkin). A check-in that landed mid-tick makes this return false and change nothing.
create or replace function public.v2_release_tick_apply(
  p_owner uuid, p_from text, p_expected_checkin_ms bigint, p_to text, p_reminders jsonb, p_hold_delivered boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare cur text; lc timestamptz;
begin
  select state, last_checkin_at into cur, lc from public.v2_release_state where owner_id = p_owner for update;
  if not found or cur <> p_from or floor(extract(epoch from lc) * 1000)::bigint <> p_expected_checkin_ms then
    return false;
  end if;
  perform public.v2_apply_release_transition(p_owner, p_to, p_reminders, p_hold_delivered);
  return true;
end $$;

revoke all on function public.v2_release_tick_batch(uuid, int) from public, anon, authenticated;
revoke all on function public.v2_release_tick_claim(uuid, int) from public, anon, authenticated;
revoke all on function public.v2_release_tick_done(uuid) from public, anon, authenticated;
revoke all on function public.v2_release_tick_apply(uuid, text, bigint, text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.v2_release_tick_batch(uuid, int) to service_role;
grant execute on function public.v2_release_tick_claim(uuid, int) to service_role;
grant execute on function public.v2_release_tick_done(uuid) to service_role;
grant execute on function public.v2_release_tick_apply(uuid, text, bigint, text, jsonb, boolean) to service_role;
-- v2_release_owner keeps its 0036 grants (create or replace preserves them); restate for clarity
revoke all on function public.v2_release_owner(uuid) from public, anon, authenticated;
grant execute on function public.v2_release_owner(uuid) to service_role;
