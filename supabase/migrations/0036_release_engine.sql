-- Release engine, server side (RELEASE-ENGINE-DESIGN sections 2, 3, 5; builds on 0030 and 0034/0035).
-- State machine logic lives in apps/mobile/src/lib/release/releaseMachine.ts; this migration stores its state
-- and enforces the rules that must hold even if a client or function misbehaves.
--
-- Trust model (read this first):
--   * Postgres here has no ed25519 verify (pgcrypto has none), so a device signature CANNOT be verified in SQL.
--     v2_record_checkin is therefore SERVICE ROLE ONLY: the edge function v2-checkin (slice 3) verifies the
--     signature over {device_id, ts, nonce} against vault_kits.device_public_key, then calls the RPC. The RPC
--     re-checks what SQL can: the claimed public key equals the registered one, ts is within +-5 minutes of the
--     database clock, the nonce is unused. Clients (authenticated/anon) cannot call it and cannot write any
--     check-in or state row, so nothing a client sends can reset the clock.
--   * "received time" is now() in the database, never the client's ts.
--   * v2_nominees.released_at (0034) is written only by v2_release_owner below, which is service role only,
--     requires state pending_release and that the hold window has fully elapsed. Clients never get an UPDATE
--     grant on it (0034).
--   * The device registry is vault_kits.device_public_key (one device key per user today). A multi-device
--     v2_devices table is a later item; when it lands, v2_record_checkin switches its lookup.
-- Owners read their own settings, state, check-ins and log. Owner changes inactivity_days only through
-- v2_set_inactivity_days (30..365). hold_days is NOT owner-settable (still a Signor decision, default 7 in
-- releaseMachine.ts HOLD_DAYS and here).
-- Check with supabase/tests/release_engine.sql.

-- ---------------------------------------------------------------- v2_release_settings
create table if not exists public.v2_release_settings (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  inactivity_days int not null default 90 check (inactivity_days between 30 and 365),
  hold_days int not null default 7 check (hold_days between 1 and 60),
  paused_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.v2_release_settings enable row level security;
revoke all on public.v2_release_settings from anon, authenticated, service_role;
grant select on public.v2_release_settings to authenticated;
grant select, insert, update, delete on public.v2_release_settings to service_role;
drop policy if exists v2_release_settings_select_owner on public.v2_release_settings;
create policy v2_release_settings_select_owner on public.v2_release_settings
  for select to authenticated using (owner_id = auth.uid());

-- ---------------------------------------------------------------- v2_checkins
create table if not exists public.v2_checkins (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  device_pub text not null check (length(device_pub) = 44),
  ts timestamptz not null,                 -- the signed client time: bounds replay only
  nonce text not null check (length(nonce) between 8 and 128),
  sig text not null check (length(sig) = 88),
  received_at timestamptz not null default now(), -- database clock; this is what counts
  unique (owner_id, nonce)
);
create index if not exists v2_checkins_owner_received_idx on public.v2_checkins (owner_id, received_at desc);
alter table public.v2_checkins enable row level security;
revoke all on public.v2_checkins from anon, authenticated, service_role;   -- Supabase default privileges give service_role everything: narrow it
grant select on public.v2_checkins to authenticated;
grant select, insert on public.v2_checkins to service_role;
drop policy if exists v2_checkins_select_owner on public.v2_checkins;
create policy v2_checkins_select_owner on public.v2_checkins
  for select to authenticated using (owner_id = auth.uid());

-- ---------------------------------------------------------------- v2_release_state
create table if not exists public.v2_release_state (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  state text not null default 'active' check (state in ('active', 'reminding', 'pending_release', 'released')),
  state_since timestamptz not null default now(),
  last_checkin_at timestamptz not null default now(),
  reminders_sent jsonb not null default '{"cycleCheckinAt":null,"inactivity":[],"hold":[]}'::jsonb,
  hold_reminder_delivered boolean not null default false,
  released_at timestamptz,
  updated_at timestamptz not null default now(),
  check ((state = 'released') = (released_at is not null))
);
alter table public.v2_release_state enable row level security;
revoke all on public.v2_release_state from anon, authenticated, service_role;
grant select on public.v2_release_state to authenticated;
grant select, insert, update on public.v2_release_state to service_role;
drop policy if exists v2_release_state_select_owner on public.v2_release_state;
create policy v2_release_state_select_owner on public.v2_release_state
  for select to authenticated using (owner_id = auth.uid());

-- released is final: nothing may move a row out of it or change its released_at (not even the service role by accident)
create or replace function public.v2_release_state_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.state = 'released' and (new.state <> 'released' or new.released_at is distinct from old.released_at) then
    raise exception 'v2_release_state: released is final' using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists v2_release_state_guard_bu on public.v2_release_state;
create trigger v2_release_state_guard_bu before update on public.v2_release_state
  for each row execute function public.v2_release_state_guard();

-- ---------------------------------------------------------------- v2_release_log (append-only, no content)
create table if not exists public.v2_release_log (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  at timestamptz not null default now(),
  event text not null check (event in ('checkin', 'state_change', 'reminder', 'released', 'settings')),
  from_state text,
  to_state text,
  detail jsonb not null default '{}'::jsonb
);
create index if not exists v2_release_log_owner_idx on public.v2_release_log (owner_id, at desc);
alter table public.v2_release_log enable row level security;
revoke all on public.v2_release_log from anon, authenticated, service_role;
grant select on public.v2_release_log to authenticated;
grant select, insert on public.v2_release_log to service_role;     -- no update, no delete: append-only
grant usage on sequence public.v2_release_log_id_seq to service_role;
drop policy if exists v2_release_log_select_owner on public.v2_release_log;
create policy v2_release_log_select_owner on public.v2_release_log
  for select to authenticated using (owner_id = auth.uid());

-- ---------------------------------------------------------------- functions
-- Owner: change the inactivity window (30..365). Creates the settings row on first use. Does not touch state:
-- the next tick re-evaluates with the new value (releaseMachine handles shortening and lengthening).
create or replace function public.v2_set_inactivity_days(p_days int)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = 'insufficient_privilege'; end if;
  if p_days is null or p_days < 30 or p_days > 365 then
    raise exception 'v2_set_inactivity_days: must be 30..365' using errcode = 'check_violation';
  end if;
  insert into public.v2_release_settings (owner_id, inactivity_days) values (auth.uid(), p_days)
    on conflict (owner_id) do update set inactivity_days = excluded.inactivity_days, updated_at = now();
  insert into public.v2_release_log (owner_id, event, detail)
    values (auth.uid(), 'settings', jsonb_build_object('inactivity_days', p_days));
end $$;

-- Service role (edge function v2-checkin) after it VERIFIED the device signature. Records the check-in and,
-- unless already released, resets the owner to active with a clean reminder slate. A released owner still
-- gets the check-in row (so the app can show they are alive) but the state stays released.
-- Raises: no_data_found (no vault kit / no registered device key), check_violation (key mismatch, stale or
-- future ts), unique_violation (replayed nonce).
create or replace function public.v2_record_checkin(p_owner uuid, p_device_pub text, p_ts timestamptz, p_nonce text, p_sig text)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare reg text; t timestamptz := now(); prev text;
begin
  select device_public_key into reg from public.vault_kits where user_id = p_owner;
  if not found or reg is null then
    raise exception 'v2_record_checkin: no registered device key' using errcode = 'no_data_found';
  end if;
  if reg <> p_device_pub then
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

-- Service role (edge function v2-release-tick): persist a state transition computed by releaseMachine.
-- The table of legal moves is enforced here too. Moving to released is NOT possible here: that is only
-- v2_release_owner, which also checks the hold window. Returns void.
create or replace function public.v2_apply_release_transition(p_owner uuid, p_to text, p_reminders jsonb, p_hold_delivered boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare cur text;
begin
  select state into cur from public.v2_release_state where owner_id = p_owner for update;
  if not found then raise exception 'v2_apply_release_transition: no state row' using errcode = 'no_data_found'; end if;
  if p_to = 'released' then
    raise exception 'v2_apply_release_transition: use v2_release_owner for released' using errcode = 'check_violation';
  end if;
  if cur = 'released' then
    raise exception 'v2_apply_release_transition: released is final' using errcode = 'check_violation';
  end if;
  if cur <> p_to and not exists (
    select 1 from (values
      ('active', 'reminding'), ('active', 'pending_release'),
      ('reminding', 'active'), ('reminding', 'pending_release'),
      ('pending_release', 'active'), ('pending_release', 'reminding')
    ) m(f, t) where m.f = cur and m.t = p_to
  ) then
    raise exception 'v2_apply_release_transition: % -> % not allowed', cur, p_to using errcode = 'check_violation';
  end if;
  update public.v2_release_state
     set state = p_to,
         state_since = case when cur = p_to then state_since else now() end,
         reminders_sent = coalesce(p_reminders, reminders_sent),
         hold_reminder_delivered = coalesce(p_hold_delivered, hold_reminder_delivered),
         updated_at = now()
   where owner_id = p_owner;
  if cur <> p_to then
    insert into public.v2_release_log (owner_id, event, from_state, to_state) values (p_owner, 'state_change', cur, p_to);
  end if;
end $$;

-- Service role only, the single writer of v2_nominees.released_at. Requires pending_release and a fully elapsed
-- hold window (hold_days from settings, default 7, measured from state_since by the DATABASE clock), and at
-- least one delivered hold reminder. Sets released_at on every non-removed nominee that does not have it yet.
-- Returns the number of nominee rows released.
create or replace function public.v2_release_owner(p_owner uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare st public.v2_release_state; hold int; n int; t timestamptz := now();
begin
  select * into st from public.v2_release_state where owner_id = p_owner for update;
  if not found or st.state <> 'pending_release' then
    raise exception 'v2_release_owner: owner is not pending_release' using errcode = 'check_violation';
  end if;
  select coalesce((select hold_days from public.v2_release_settings where owner_id = p_owner), 7) into hold;
  if t < st.state_since + make_interval(days => hold) then
    raise exception 'v2_release_owner: hold window has not elapsed' using errcode = 'check_violation';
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

revoke all on function public.v2_set_inactivity_days(int) from public, anon;
revoke all on function public.v2_record_checkin(uuid, text, timestamptz, text, text) from public, anon, authenticated;
revoke all on function public.v2_apply_release_transition(uuid, text, jsonb, boolean) from public, anon, authenticated;
revoke all on function public.v2_release_owner(uuid) from public, anon, authenticated;
grant execute on function public.v2_set_inactivity_days(int) to authenticated;
grant execute on function public.v2_record_checkin(uuid, text, timestamptz, text, text) to service_role;
grant execute on function public.v2_apply_release_transition(uuid, text, jsonb, boolean) to service_role;
grant execute on function public.v2_release_owner(uuid) to service_role;
