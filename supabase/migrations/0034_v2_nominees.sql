-- v2 nominees (NOMINEE-FLOW-DESIGN sections 2, 3, 7; KEY-DESIGN-v2 sections 4-7).
-- New tables are prefixed v2_ because the older nominee / key_holder tables stay until the old vault is
-- removed. Nothing here touches them.
--
-- The server stores public keys, invite hashes, boxes, signatures and status. Never a private key, never
-- an invite code (only sha256 hex), never document metadata.
--
-- Rules:
--   * Owners select/insert their own rows. No direct UPDATE or DELETE for anyone (no grant at all).
--   * Status changes go through security-definer functions (v2_set_nominee_status, v2_accept_invite,
--     v2_change_nominee_keys, v2_answer_check).
--     TODO (when delete/rename lands): v2_set_nominee_status must also verify a device signature
--     (KEY-DESIGN-v2 section 7). Today it checks only that the caller is the owner.
--   * v2_nominees.released_at is written ONLY by the service role when a release fires. Clients cannot
--     insert a value (insert policy requires null) and have no update path.
--   * invite_code_hash is never selectable by clients (column grants). Clients must list columns
--     explicitly; "select *" on v2_nominees fails by design.
--   * Boxes are immutable (select + insert only) and are server-checked: the nominee must belong to the
--     caller, must be accepted or verified (NOT key_changed or removed, so nothing is boxed to a changed
--     key until the owner re-verifies), the box must target the nominee's current key_version, and the doc
--     version must exist for the owner in vault_docs.
--   * Nominees read boxes only once released_at is set, and not if removed.
-- Check with supabase/tests/v2_nominees.sql.

-- ---------------------------------------------------------------- v2_nominees
create table if not exists public.v2_nominees (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  phone_e164 text not null check (phone_e164 ~ '^\+[1-9][0-9]{6,14}$'),
  relation text not null,
  status text not null default 'invited'
    check (status in ('invited', 'accepted', 'verified', 'key_changed', 'removed')),
  invite_code_hash text not null check (invite_code_hash ~ '^[0-9a-f]{64}$'),
  nominee_user_id uuid references auth.users(id) on delete set null,
  nominee_box_pub text check (nominee_box_pub is null or length(nominee_box_pub) = 44),
  nominee_sign_pub text check (nominee_sign_pub is null or length(nominee_sign_pub) = 44),
  key_version int not null default 0 check (key_version >= 0),
  released_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists v2_nominees_owner_idx on public.v2_nominees (owner_id);
create index if not exists v2_nominees_user_idx on public.v2_nominees (nominee_user_id);
create unique index if not exists v2_nominees_invite_hash_uq on public.v2_nominees (invite_code_hash);

alter table public.v2_nominees enable row level security;
revoke all on public.v2_nominees from anon, authenticated;
-- Column-level: invite_code_hash is deliberately absent from select.
grant select (id, owner_id, name, phone_e164, relation, status, nominee_user_id, nominee_box_pub,
              nominee_sign_pub, key_version, released_at, created_at)
  on public.v2_nominees to authenticated;
grant insert (id, owner_id, name, phone_e164, relation, invite_code_hash)
  on public.v2_nominees to authenticated;

drop policy if exists v2_nominees_select_owner on public.v2_nominees;
create policy v2_nominees_select_owner on public.v2_nominees
  for select to authenticated using (owner_id = auth.uid());

drop policy if exists v2_nominees_select_nominee on public.v2_nominees;
create policy v2_nominees_select_nominee on public.v2_nominees
  for select to authenticated using (nominee_user_id = auth.uid());

drop policy if exists v2_nominees_insert_owner on public.v2_nominees;
create policy v2_nominees_insert_owner on public.v2_nominees
  for insert to authenticated
  with check (
    owner_id = auth.uid()
    and status = 'invited'
    and nominee_user_id is null
    and nominee_box_pub is null
    and nominee_sign_pub is null
    and key_version = 0
    and released_at is null
  );

-- ---------------------------------------------------------------- v2_nominee_boxes
create table if not exists public.v2_nominee_boxes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  nominee_id uuid not null references public.v2_nominees(id) on delete cascade,
  doc_id uuid not null,
  doc_version int not null check (doc_version >= 1),
  key_version int not null check (key_version >= 1),
  box text not null check (length(box) = 140),        -- base64 of 104 bytes
  owner_sig text not null check (length(owner_sig) = 88), -- base64 of 64 bytes
  unverified_at_share boolean not null default false,
  created_at timestamptz not null default now(),
  unique (nominee_id, doc_id, doc_version, key_version),
  foreign key (owner_id, doc_id, doc_version)
    references public.vault_docs (user_id, doc_id, version) on delete cascade
);
create index if not exists v2_nominee_boxes_nominee_idx on public.v2_nominee_boxes (nominee_id);

alter table public.v2_nominee_boxes enable row level security;
revoke all on public.v2_nominee_boxes from anon, authenticated;
grant select, insert on public.v2_nominee_boxes to authenticated;

drop policy if exists v2_boxes_select_owner on public.v2_nominee_boxes;
create policy v2_boxes_select_owner on public.v2_nominee_boxes
  for select to authenticated using (owner_id = auth.uid());

-- Nominee reads boxes only after the service role has set released_at, and never once removed.
drop policy if exists v2_boxes_select_nominee on public.v2_nominee_boxes;
create policy v2_boxes_select_nominee on public.v2_nominee_boxes
  for select to authenticated
  using (exists (
    select 1 from public.v2_nominees n
    where n.id = v2_nominee_boxes.nominee_id
      and n.nominee_user_id = auth.uid()
      and n.released_at is not null
      and n.status <> 'removed'
  ));

drop policy if exists v2_boxes_insert_owner on public.v2_nominee_boxes;
create policy v2_boxes_insert_owner on public.v2_nominee_boxes
  for insert to authenticated
  with check (
    owner_id = auth.uid()
    and exists (
      select 1 from public.v2_nominees n
      where n.id = v2_nominee_boxes.nominee_id
        and n.owner_id = auth.uid()
        and n.status in ('accepted', 'verified')
        and n.key_version = v2_nominee_boxes.key_version
    )
  );

-- ---------------------------------------------------------------- v2_nominee_checks
create table if not exists public.v2_nominee_checks (
  id uuid primary key default gen_random_uuid(),
  nominee_id uuid not null references public.v2_nominees(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  challenge_id text not null unique,
  box text not null,
  expected_hash text not null,
  reply_sig text,
  replied_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists v2_nominee_checks_nominee_idx on public.v2_nominee_checks (nominee_id);

alter table public.v2_nominee_checks enable row level security;
revoke all on public.v2_nominee_checks from anon, authenticated;
grant select on public.v2_nominee_checks to authenticated;
grant insert (id, nominee_id, owner_id, challenge_id, box, expected_hash)
  on public.v2_nominee_checks to authenticated;

drop policy if exists v2_checks_select_owner on public.v2_nominee_checks;
create policy v2_checks_select_owner on public.v2_nominee_checks
  for select to authenticated using (owner_id = auth.uid());

drop policy if exists v2_checks_select_nominee on public.v2_nominee_checks;
create policy v2_checks_select_nominee on public.v2_nominee_checks
  for select to authenticated
  using (exists (
    select 1 from public.v2_nominees n
    where n.id = v2_nominee_checks.nominee_id and n.nominee_user_id = auth.uid()
  ));

drop policy if exists v2_checks_insert_owner on public.v2_nominee_checks;
create policy v2_checks_insert_owner on public.v2_nominee_checks
  for insert to authenticated
  with check (
    owner_id = auth.uid()
    and reply_sig is null
    and replied_at is null
    and exists (
      select 1 from public.v2_nominees n
      where n.id = v2_nominee_checks.nominee_id and n.owner_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------- functions
-- All security definer, empty search_path, callable by authenticated only.

-- Nominee answers a yearly check, once. Returns void; raises if not theirs or already answered.
create or replace function public.v2_answer_check(p_challenge_id text, p_sig text)
returns void language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = 'insufficient_privilege'; end if;
  if p_sig is null or length(p_sig) <> 88 then
    raise exception 'v2_answer_check: signature must be 88 base64 chars' using errcode = 'check_violation';
  end if;
  update public.v2_nominee_checks c
     set reply_sig = p_sig, replied_at = now()
   where c.challenge_id = p_challenge_id
     and c.reply_sig is null
     and c.replied_at is null
     and exists (select 1 from public.v2_nominees x
                  where x.id = c.nominee_id and x.nominee_user_id = auth.uid() and x.status <> 'removed');
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception 'v2_answer_check: unknown challenge or already answered' using errcode = 'no_data_found';
  end if;
end $$;

-- Owner status changes. Allowed matrix (from -> to), anything else is refused:
--   invited     -> removed
--   accepted    -> verified, removed
--   verified    -> removed, key_changed
--   key_changed -> verified (re-verify), removed
--   removed     -> (terminal)
-- 'invited' and 'accepted' are never set here: acceptance is v2_accept_invite. key_changed is normally set
-- by v2_change_nominee_keys; the owner path is allowed from verified for manual flagging.
-- TODO: require a device signature once delete/rename lands (KEY-DESIGN-v2 section 7).
create or replace function public.v2_set_nominee_status(p_nominee_id uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare cur text;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = 'insufficient_privilege'; end if;
  select status into cur from public.v2_nominees where id = p_nominee_id and owner_id = auth.uid() for update;
  if cur is null then
    raise exception 'v2_set_nominee_status: not found' using errcode = 'no_data_found';
  end if;
  if not exists (
    select 1 from (values
      ('invited', 'removed'),
      ('accepted', 'verified'), ('accepted', 'removed'),
      ('verified', 'removed'), ('verified', 'key_changed'),
      ('key_changed', 'verified'), ('key_changed', 'removed')
    ) as m(from_status, to_status)
    where m.from_status = cur and m.to_status = p_status
  ) then
    raise exception 'v2_set_nominee_status: % -> % not allowed', cur, p_status using errcode = 'check_violation';
  end if;
  update public.v2_nominees set status = p_status where id = p_nominee_id;
end $$;

-- Nominee accepts an invite by code. The code is hashed here; only the hash is stored.
-- Single use: requires status invited and no nominee_user_id yet. Returns the nominee row id.
create or replace function public.v2_accept_invite(p_invite_code text, p_box_pub text, p_sign_pub text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare r public.v2_nominees;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = 'insufficient_privilege'; end if;
  if p_invite_code is null or length(p_invite_code) = 0
     or p_box_pub is null or length(p_box_pub) <> 44 or p_sign_pub is null or length(p_sign_pub) <> 44 then
    raise exception 'v2_accept_invite: bad arguments' using errcode = 'check_violation';
  end if;
  select * into r from public.v2_nominees
   where invite_code_hash = encode(sha256(convert_to(p_invite_code, 'UTF8')), 'hex')
   for update;
  if not found or r.status <> 'invited' or r.nominee_user_id is not null then
    raise exception 'v2_accept_invite: invalid or already used invite' using errcode = 'no_data_found';
  end if;
  if r.owner_id = auth.uid() then
    raise exception 'v2_accept_invite: cannot accept your own invite' using errcode = 'check_violation';
  end if;
  update public.v2_nominees
     set nominee_user_id = auth.uid(), nominee_box_pub = p_box_pub, nominee_sign_pub = p_sign_pub,
         key_version = 1, status = 'accepted'
   where id = r.id;
  return r.id;
end $$;

-- Nominee reinstalled / new keys: bumps key_version and flags key_changed on every non-removed row where the
-- caller is the nominee. Identical keys are a no-op. The owner must re-verify (v2_set_nominee_status ->
-- verified) before anything is boxed to the new key: the boxes insert policy only allows accepted/verified
-- and the current key_version, so this is enforced server-side as well as in the client.
-- Returns the number of rows changed.
create or replace function public.v2_change_nominee_keys(p_box_pub text, p_sign_pub text)
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = 'insufficient_privilege'; end if;
  if p_box_pub is null or length(p_box_pub) <> 44 or p_sign_pub is null or length(p_sign_pub) <> 44 then
    raise exception 'v2_change_nominee_keys: bad arguments' using errcode = 'check_violation';
  end if;
  update public.v2_nominees
     set nominee_box_pub = p_box_pub, nominee_sign_pub = p_sign_pub,
         key_version = key_version + 1, status = 'key_changed'
   where nominee_user_id = auth.uid()
     and status in ('accepted', 'verified', 'key_changed')
     and (nominee_box_pub is distinct from p_box_pub or nominee_sign_pub is distinct from p_sign_pub);
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.v2_answer_check(text, text) from public, anon;
revoke all on function public.v2_set_nominee_status(uuid, text) from public, anon;
revoke all on function public.v2_accept_invite(text, text, text) from public, anon;
revoke all on function public.v2_change_nominee_keys(text, text) from public, anon;
grant execute on function public.v2_answer_check(text, text) to authenticated;
grant execute on function public.v2_set_nominee_status(uuid, text) to authenticated;
grant execute on function public.v2_accept_invite(text, text, text) to authenticated;
grant execute on function public.v2_change_nominee_keys(text, text) to authenticated;
