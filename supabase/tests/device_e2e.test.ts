// End-to-end device and kit change test against the REAL local Postgres (container supabase_db_lyfos-vault-local) with
// NO mocks of the thing under test: real Ed25519 identity keys (the client library @noble/curves), real P-256 device
// keys (WebCrypto, DER signatures like the keystores), the real client byte builders (apps/mobile/src/lib/release),
// the real v2-device and v2-checkin handlers and verifiers (_shared/*.ts), the real RPCs and RLS in migration 0038, and
// the real tick logic (_shared/deviceTick.ts). Everything runs inside ONE transaction that is rolled back, so no data
// remains. Time passing is simulated by shifting the stored timestamps back inside that transaction.
//
// Needs the container with 0038 applied, so it is NOT part of `npm test`. It fails loudly (never skips) if docker or the
// database is unreachable. Run:
//   cd apps/mobile && node --import tsx --test ../../supabase/tests/device_e2e.test.ts
import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { checkinBytes } from "../../apps/mobile/src/lib/release/checkin";
import { cancelFields, deviceBytes, registerFields, revokeFields, rotateFields, type DeviceAction, type SignerRole } from "../../apps/mobile/src/lib/release/deviceBytes";
import { canonicalBytes } from "../../apps/mobile/src/lib/keys/deviceSign";
import { handleCheckin, mapRecordError, type CheckinDeps, type RecordResult } from "../functions/_shared/checkinHandler.ts";
import { handleDevice, mapDeviceError, type DeviceDeps, type DeviceOutcome } from "../functions/_shared/deviceHandler.ts";
import { rpcFor } from "../functions/_shared/deviceRpc.ts";
import { runDeviceTick, sendDeviceAlert, changeInfo, type DeviceTickDb } from "../functions/_shared/deviceTick.ts";
import { verifyP256 } from "../functions/_shared/p256.ts";
import { verifyEd25519 } from "../functions/_shared/ed25519.ts";
import type { ReminderMessage, ReminderProvider } from "../functions/_shared/releaseProviders.ts";
import { Psql, lit } from "./support/psql.ts";
import { b64, newDeviceKey, signDer } from "./support/p256Sign.ts";
import { newIdentity, signEd } from "./support/ed25519Sign.ts";

const db = new Psql();
type Dev = Awaited<ReturnType<typeof newDeviceKey>>;
const sha = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");

before(async () => {
  await db.raw("\\set VERBOSITY verbose\nbegin;");
  await db.ok("set local role service_role");
});
after(() => db.end());

/** Run as the table owner (to assert or to shift time), then go back to the service role the edge functions use. */
async function own<T>(f: () => Promise<T>): Promise<T> {
  await db.ok("reset role");
  try { return await f(); } finally { await db.ok("set local role service_role"); }
}
const q = (sql: string) => own(() => db.ok(sql));
const dbNowMs = async () => Number(await q("select floor(extract(epoch from now()) * 1000)::bigint"));

// ---------------------------------------------------------------- worlds
interface World {
  owner: string; seed: Uint8Array; idPub: string; o1: Dev; kit: string;
  alerts: { kind: string; changeId: string }[];
  /** who the sign-in token belongs to */
  tokenOwner: string;
  dd: DeviceDeps; cd: CheckinDeps;
}
let nWorld = 0, nNonce = 0;
const nonce = (p: string) => `${p}-${++nNonce}-${Math.random().toString(36).slice(2, 10)}`;

async function asAuthed<T>(sub: string, f: () => Promise<T>): Promise<T> {
  await db.ok("reset role");
  await db.ok("set local role authenticated");
  await db.ok(`select set_config('request.jwt.claim.sub', ${lit(sub)}, true)`);
  try { return await f(); } finally { await db.ok("reset role"); await db.ok("set local role service_role"); }
}

async function newWorld(): Promise<World> {
  const owner = `82000000-0000-4000-8000-${String(++nWorld).padStart(12, "0")}`;
  const id = newIdentity();
  const o1 = await newDeviceKey();
  const kit = `kit-blob-v1-${nWorld}`;
  await q(`insert into auth.users (id, email) values (${lit(owner)}, ${lit(`dev${nWorld}@device.test`)})`);
  // The real client create path: an authenticated INSERT with the signup device key. It must create the device row.
  await asAuthed(owner, () => db.ok(`insert into public.vault_kits (user_id, kit_blob, identity_public_key, device_public_key, e2ee_backup, kit_version)
                                      values (${lit(owner)}, ${lit(kit)}, ${lit(id.pubB64)}, ${lit(o1.spkiB64)}, false, 1)`));
  const w: World = { owner, seed: id.seed, idPub: id.pubB64, o1, kit, alerts: [], tokenOwner: owner } as World;
  w.dd = {
    authenticate: async (h) => (h?.startsWith("Bearer ") ? w.tokenOwner : null),
    identityKey: async (o) => (await db.ok(`select public.v2_owner_identity_key(${lit(o)})`)) || null,
    verifyIdentity: verifyEd25519,
    verifyDevice: verifyP256,
    async run(ownerId, call): Promise<DeviceOutcome> {
      const { fn, args } = rpcFor(ownerId, call);
      const named = Object.entries(args).map(([k, v]) => `${k} => ${v === null ? "null" : typeof v === "boolean" ? String(v) : lit(String(v))}`).join(", ");
      const r = await db.run(`select public.${fn}(${named})`);
      if (!r.err) return { ok: true, data: JSON.parse(r.out) };
      const kind = mapDeviceError(r.err.code, r.err.msg);
      if (kind) return { ok: false, kind };
      throw new Error(`unexpected database error ${r.err.code}: ${r.err.msg}`);
    },
    async recordRefusal(o, action, reason) { await db.ok(`select public.v2_device_refusal(${lit(o)}, ${lit(action)}, ${lit(reason)})`); },
    async alertRequested(_o, kind, changeId) { w.alerts.push({ kind, changeId }); },
  };
  w.cd = {
    authenticate: async (h) => (h?.startsWith("Bearer ") ? w.tokenOwner : null),
    getDevicePublicKeys: async (o) => {
      const out = await db.ok(`select string_agg(k, ',') from public.v2_active_device_keys(${lit(o)}) k`);
      return out ? out.split(",") : [];
    },
    verify: verifyP256,
    async record({ ownerId, devicePub, tsMs, nonce: n, sig }): Promise<RecordResult> {
      const r = await db.run(`select public.v2_record_checkin(${lit(ownerId)}, ${lit(devicePub)}, to_timestamp(${tsMs}/1000.0), ${lit(n)}, ${lit(sig)})`);
      if (!r.err) return { ok: true };
      const mapped = mapRecordError(r.err.code, r.err.msg);
      if (mapped) return mapped;
      throw new Error(`unexpected database error ${r.err.code}: ${r.err.msg}`);
    },
    async recordRefusal(o, reason) { await db.ok(`select public.v2_record_checkin_refusal(${lit(o)}, ${lit(reason)})`); },
  };
  return w;
}

// ---------------------------------------------------------------- client side request builders (what keyService will do)
interface Opt {
  ts?: number; nonce?: string; bytesOwner?: string;
  idSeed?: Uint8Array | null; idRole?: SignerRole; devRole?: SignerRole; idAction?: DeviceAction; devAction?: DeviceAction;
}
async function reg(w: World, dev: Dev, label: string | null = "My phone", o: Opt = {}) {
  const ts = o.ts ?? await dbNowMs(), n = o.nonce ?? nonce("reg"), bo = o.bytesOwner ?? w.owner, f = registerFields(dev.spkiB64, label);
  return {
    action: "register", ts, nonce: n, device: dev.spkiB64, ...(label ? { label } : {}),
    identity_sig: signEd(o.idSeed ?? w.seed, deviceBytes(o.idRole ?? "identity", o.idAction ?? "register", bo, f, ts, n)),
    device_sig: b64(await signDer(dev.priv, deviceBytes(o.devRole ?? "new_device", o.devAction ?? "register", bo, f, ts, n))),
  } as Record<string, unknown>;
}
async function revoke(w: World, req: Dev, targetPub: string, o: Opt = {}) {
  const ts = o.ts ?? await dbNowMs(), n = o.nonce ?? nonce("rev"), bo = o.bytesOwner ?? w.owner, f = revokeFields(req.spkiB64, targetPub);
  return {
    action: "revoke", ts, nonce: n, requester: req.spkiB64, target: targetPub,
    identity_sig: signEd(o.idSeed ?? w.seed, deviceBytes(o.idRole ?? "identity", o.idAction ?? "revoke", bo, f, ts, n)),
    requester_sig: b64(await signDer(req.priv, deviceBytes(o.devRole ?? "requester", o.devAction ?? "revoke", bo, f, ts, n))),
  } as Record<string, unknown>;
}
async function rotate(w: World, req: Dev, newBlob: string, o: Opt & { oldHash?: string; e2ee?: boolean } = {}) {
  const ts = o.ts ?? await dbNowMs(), n = o.nonce ?? nonce("rot"), bo = o.bytesOwner ?? w.owner;
  const oldHash = o.oldHash ?? sha(await q(`select kit_blob from public.vault_kits where user_id = ${lit(w.owner)}`));
  const newHash = sha(newBlob), e2ee = o.e2ee ?? false, f = rotateFields(req.spkiB64, oldHash, newHash, e2ee);
  return {
    action: "rotate_kit", ts, nonce: n, requester: req.spkiB64, old_hash: oldHash, new_blob: newBlob, new_hash: newHash, e2ee_backup: e2ee,
    identity_sig: signEd(o.idSeed ?? w.seed, deviceBytes(o.idRole ?? "identity", o.idAction ?? "rotate_kit", bo, f, ts, n)),
    requester_sig: b64(await signDer(req.priv, deviceBytes(o.devRole ?? "requester", o.devAction ?? "rotate_kit", bo, f, ts, n))),
  } as Record<string, unknown>;
}
async function cancel(w: World, req: Dev, changeId: string, o: Opt = {}) {
  const ts = o.ts ?? await dbNowMs(), n = o.nonce ?? nonce("can"), bo = o.bytesOwner ?? w.owner, f = cancelFields(req.spkiB64, changeId);
  return {
    action: "cancel", ts, nonce: n, requester: req.spkiB64, change: changeId,
    requester_sig: b64(await signDer(req.priv, deviceBytes(o.devRole ?? "requester", o.devAction ?? "cancel", bo, f, ts, n))),
  } as Record<string, unknown>;
}
const dreq = (body: unknown, headers: Record<string, string> = { authorization: "Bearer t" }) =>
  new Request("http://x/v2-device", { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) });
async function post(w: World, body: unknown): Promise<{ status: number; body: any }> {
  const res = await handleDevice(dreq(body), w.dd);
  return { status: res.status, body: await res.json() };
}
async function checkin(w: World, dev: Dev, n = nonce("ci")): Promise<number> {
  const ts = await dbNowMs();
  const sig = b64(await signDer(dev.priv, checkinBytes(w.owner, ts, n)));
  return (await handleCheckin(new Request("http://x/v2-checkin", { method: "POST", headers: { authorization: "Bearer t" }, body: JSON.stringify({ ts, nonce: n, sig }) }), w.cd)).status;
}

// ---------------------------------------------------------------- database facts
const devCount = (w: World, live = true) => q(`select count(*) from public.v2_devices where owner_id = ${lit(w.owner)}${live ? " and revoked_at is null" : ""}`).then(Number);
const kitRow = (w: World) => q(`select kit_blob || '|' || kit_version || '|' || coalesce(rotated_from, '-') from public.vault_kits where user_id = ${lit(w.owner)}`);
const lastCheckinAge = (w: World) => q(`select coalesce(floor(extract(epoch from (now() - last_checkin_at)) / 86400)::int::text, 'none') from public.v2_release_state where owner_id = ${lit(w.owner)}`)
  .then((x) => x || "none");
const logCount = (w: World, event: string) => q(`select count(*) from public.v2_release_log where owner_id = ${lit(w.owner)} and event = ${lit(event)}`).then(Number);
const pendingCount = (w: World) => q(`select count(*) from public.v2_device_changes where owner_id = ${lit(w.owner)} and status = 'pending'`).then(Number);
/** Simulate time passing: move every stored timestamp of this owner's devices and changes into the past (the transaction's now() is frozen). */
async function age(w: World, hours: number) {
  const i = `interval '${hours} hours'`;
  await q(`set local session_replication_role = replica;
           update public.v2_devices set added_at = added_at - ${i}, established_at = established_at - ${i}, revoked_at = revoked_at - ${i} where owner_id = ${lit(w.owner)};
           update public.v2_device_changes set requested_at = requested_at - ${i}, effective_at = effective_at - ${i}, resolved_at = resolved_at - ${i} where owner_id = ${lit(w.owner)};
           set local session_replication_role = origin`);
}
const applyDue = async () => JSON.parse(await q(`select coalesce(json_agg(json_build_object('change', change_id, 'owner', owner_id, 'kind', kind, 'outcome', outcome)), '[]'::json) from public.v2_apply_due_changes(500)`)) as { change: string; owner: string; kind: string; outcome: string }[];

// ================================================================= tests
test("a sign-in alone cannot write any key or device state through RLS and grants; keys never change for any role", async () => {
  const w = await newWorld(), other = await newWorld();
  assert.equal(await devCount(w), 1, "the INSERT with a device key created the established signup device");
  assert.equal(await q(`select (established_at = added_at)::text from public.v2_devices where owner_id = ${lit(w.owner)}`), "true");
  const denied = async (sql: string, code = "42501") => {
    const r = await asAuthed(w.owner, () => db.run(sql));
    assert.equal(r.err?.code, code, `expected ${code} for: ${sql} (got ${JSON.stringify(r.err)})`);
  };
  await denied(`update public.vault_kits set kit_blob = 'x', kit_version = kit_version + 1, rotated_from = ${lit(sha(w.kit))}`);
  await denied(`update public.vault_kits set identity_public_key = ${lit("A".repeat(43) + "=")}`);
  await denied(`update public.vault_kits set device_public_key = ${lit(other.o1.spkiB64)}`);
  await denied(`update public.vault_kits set device_public_key = null`);
  await denied(`delete from public.vault_kits`);
  await denied(`insert into public.vault_kits (user_id, kit_blob, identity_public_key) values (${lit(w.owner)}, 'again', 'k')`, "23505");   // INSERT only once
  await denied(`insert into public.v2_devices (owner_id, device_pub, established_at) values (${lit(w.owner)}, ${lit("B".repeat(124))}, now())`);
  await denied(`update public.v2_devices set revoked_at = now()`);
  await denied(`delete from public.v2_devices`);
  await denied(`insert into public.v2_device_changes (owner_id, kind, effective_at) values (${lit(w.owner)}, 'rotate_kit', now())`);
  await denied(`update public.v2_device_changes set status = 'cancelled'`);
  await denied(`insert into public.v2_device_nonces (owner_id, nonce) values (${lit(w.owner)}, 'abcdefgh')`);
  await denied(`update public.v2_release_config set change_delay_hours = 1`);
  for (const call of [
    `select public.v2_device_register(${lit(w.owner)}, ${lit(other.o1.spkiB64)}, null, now(), 'nonce-12345678')`,
    `select public.v2_device_revoke_request(${lit(w.owner)}, ${lit(w.o1.spkiB64)}, ${lit(w.o1.spkiB64)}, now(), 'nonce-12345678')`,
    `select public.v2_device_cancel(${lit(w.owner)}, ${lit(w.o1.spkiB64)}, gen_random_uuid(), now(), 'nonce-12345678')`,
    `select public.v2_apply_due_changes(10)`,
    `select public.v2_active_device_keys(${lit(w.owner)})`,
    `select public.v2_record_checkin(${lit(w.owner)}, ${lit(w.o1.spkiB64)}, now(), 'nonce-12345678', 'x')`,
  ]) await denied(call);
  // reads: own rows only
  assert.equal(await asAuthed(w.owner, () => db.ok("select count(*) from public.v2_devices")), "1");
  assert.equal(await asAuthed(other.owner, () => db.ok(`select count(*) from public.v2_devices where owner_id = ${lit(w.owner)}`)), "0");
  assert.equal(await asAuthed(other.owner, () => db.ok(`select count(*) from public.v2_device_changes where owner_id = ${lit(w.owner)}`)), "0");
  // identity key, device key and user_id never change, even for the service role and the table owner
  for (const role of ["service_role", "postgres"]) {
    for (const set of [`identity_public_key = ${lit("C".repeat(43) + "=")}`, `device_public_key = ${lit(other.o1.spkiB64)}`, `device_public_key = null`, `user_id = ${lit(other.owner)}`]) {
      await db.ok("reset role"); if (role !== "postgres") await db.ok(`set local role ${role}`);
      const r = await db.run(`update public.vault_kits set ${set} where user_id = ${lit(w.owner)}`);
      assert.equal(r.err?.code, "23514", `${role}: ${set}`);
    }
  }
  await db.ok("set local role service_role");
  assert.equal(await kitRow(w), `${w.kit}|1|-`);
});

test("a sign-in alone through v2-device and v2-checkin: nothing registers, revokes, rotates, cancels or checks in", async () => {
  const w = await newWorld();
  const pending = await post(w, await rotate(w, w.o1, "kit-blob-v2-owner"));      // the owner's own pending change
  assert.equal(pending.status, 200);
  const A = await newDeviceKey(), attacker = newIdentity();                        // the attacker holds the sign-in and keys of their own
  const before = [await devCount(w), await kitRow(w), await pendingCount(w), await lastCheckinAge(w)];
  const bad = [
    await post(w, await reg(w, A, "attacker", { idSeed: attacker.seed })),
    await post(w, await revoke(w, A, w.o1.spkiB64, { idSeed: attacker.seed })),
    await post(w, await revoke(w, w.o1, w.o1.spkiB64, { idSeed: attacker.seed })),   // even naming the owner's real phone as requester
    await post(w, await rotate(w, A, "kit-blob-evil", { idSeed: attacker.seed })),
  ];
  for (const r of bad) { assert.equal(r.status, 403); assert.equal(r.body.code, "bad_signature"); }
  // cancel needs no identity signature, only an established registered device: an unregistered key is refused
  const changeId = await q(`select id from public.v2_device_changes where owner_id = ${lit(w.owner)} and status = 'pending'`);
  const c = await post(w, await cancel(w, A, changeId));
  assert.equal(c.status, 403); assert.equal(c.body.code, "no_device");
  // sign-in alone then check in
  assert.equal(await checkin(w, A), 400);
  assert.deepEqual([await devCount(w), await kitRow(w), await pendingCount(w), await lastCheckinAge(w)], before);
  assert.ok((await logCount(w, "device_refused")) >= 2, "refusals are in the owner's log (rate limited)");
  assert.equal(await logCount(w, "checkin_refused"), 1);
  // and the owner's phone can still check in
  assert.equal(await checkin(w, w.o1), 200);
});

test("paper-kit thief (identity key + sign-in) registers a phone but cannot remove the owner's phone or cancel the owner's changes inside 72 hours; the owner's phone cancels theirs", async () => {
  const w = await newWorld();
  const T = await newDeviceKey();
  const r = await post(w, await reg(w, T, "thief"));
  assert.equal(r.status, 200);
  assert.equal(w.alerts.length, 1, "an alert was raised for the new phone");
  assert.equal(await q(`select (established_at - added_at = interval '72 hours')::text from public.v2_devices where device_pub = ${lit(T.spkiB64)}`), "true");
  assert.equal(await checkin(w, T), 200, "a new phone can check in at once");
  const O2 = await newDeviceKey();                                                     // the owner's second phone, so removing one phone never leaves none
  assert.equal((await post(w, await reg(w, O2, "owner second"))).status, 200);
  // powers over others are refused while the phone is new
  const rv = await post(w, await revoke(w, T, w.o1.spkiB64));
  assert.deepEqual([rv.status, rv.body.code], [403, "not_established"]);
  const rk = await post(w, await rotate(w, T, "kit-blob-thief"));
  assert.deepEqual([rk.status, rk.body.code], [403, "not_established"]);
  // the owner's phone asks for a kit replacement; the thief cannot cancel it
  const owned = await post(w, await rotate(w, w.o1, "kit-blob-v2-owner"));
  assert.equal(owned.status, 200);
  const cx = await post(w, await cancel(w, T, owned.body.change_id));
  assert.deepEqual([cx.status, cx.body.code], [403, "not_established"]);
  assert.equal(await pendingCount(w), 1);
  assert.equal(await devCount(w), 3);
  // the owner's phone removes the thief's phone (pending), and the thief's phone cannot cancel that either, even once it has become established
  await age(w, 10);
  const rm = await post(w, await revoke(w, w.o1, T.spkiB64));
  assert.equal(rm.status, 200);
  await age(w, 63);   // T is now registered for more than 72 hours, but it became established AFTER this removal was requested
  const selfCancel = await post(w, await cancel(w, T, rm.body.change_id));
  assert.deepEqual([selfCancel.status, selfCancel.body.code], [403, "not_established"]);
  // the established thief phone asks to remove the owner's phone; the owner's phone cancels it
  const evil = await post(w, await revoke(w, T, w.o1.spkiB64));
  assert.equal(evil.status, 200);
  const undo = await post(w, await cancel(w, w.o1, evil.body.change_id));
  assert.equal(undo.status, 200);
  assert.equal(await q(`select status from public.v2_device_changes where id = ${lit(evil.body.change_id)}`), "cancelled");
  // time passes: the owner's removal of the thief takes effect, the owner's phone stays
  await age(w, 10);
  const applied = (await applyDue()).filter((x) => x.owner === w.owner);
  assert.ok(applied.some((x) => x.kind === "revoke" && x.outcome === "applied"));
  assert.equal(await checkin(w, T), 400);
  assert.equal(await checkin(w, w.o1), 200);
  assert.equal(await devCount(w), 2);
});

test("a kit replacement keeps the old kit until it takes effect; the device list and identity key are untouched", async () => {
  const w = await newWorld();
  const R = await newDeviceKey();
  assert.equal((await post(w, await reg(w, R, "second"))).status, 200);
  const first = await post(w, await rotate(w, w.o1, "kit-blob-v2-new", { e2ee: true }));
  assert.equal(first.status, 200);
  assert.equal(await kitRow(w), `${w.kit}|1|-`, "old kit still in force");
  // wrong proof of the old kit, a second pending replacement, and a replacement by a phone that is too new are refused
  const stale = await post(w, await rotate(w, w.o1, "kit-blob-v2-other", { oldHash: sha("not the kit") }));
  assert.deepEqual([stale.status, stale.body.code], [409, "conflict"]);
  const second = await post(w, await rotate(w, w.o1, "kit-blob-v2-other"));
  assert.deepEqual([second.status, second.body.code], [409, "conflict"]);
  const tooNew = await post(w, await rotate(w, R, "kit-blob-v2-other"));
  assert.deepEqual([tooNew.status, tooNew.body.code], [403, "not_established"]);
  assert.deepEqual(await applyDue().then((x) => x.filter((y) => y.owner === w.owner)), [], "nothing is due yet");
  // cancelled: the old kit stays for good
  const c = await post(w, await cancel(w, w.o1, first.body.change_id));
  assert.equal(c.status, 200);
  await age(w, 80);
  assert.deepEqual((await applyDue()).filter((y) => y.owner === w.owner), []);
  assert.equal(await kitRow(w), `${w.kit}|1|-`);
  assert.equal(await q(`select coalesce(new_kit_blob, 'dropped') from public.v2_device_changes where id = ${lit(first.body.change_id)}`), "dropped");
  // a fresh request takes effect after the delay and not before
  const again = await post(w, await rotate(w, w.o1, "kit-blob-v2-new"));
  assert.equal(again.status, 200);
  await age(w, 71);
  assert.deepEqual((await applyDue()).filter((y) => y.owner === w.owner), []);
  assert.equal(await kitRow(w), `${w.kit}|1|-`);
  await age(w, 2);
  const done = (await applyDue()).filter((y) => y.owner === w.owner);
  assert.deepEqual(done.map((x) => [x.kind, x.outcome]), [["rotate_kit", "applied"]]);
  assert.equal(await kitRow(w), `kit-blob-v2-new|2|${sha(w.kit)}`);
  assert.deepEqual((await applyDue()).filter((y) => y.owner === w.owner), [], "applying again changes nothing");
  assert.equal(await devCount(w), 2, "rotation keeps devices");
  assert.equal(await q(`select identity_public_key = ${lit(w.idPub)} and device_public_key = ${lit(w.o1.spkiB64)} from public.vault_kits where user_id = ${lit(w.owner)}`), "t");
  assert.equal(await logCount(w, "kit_replaced"), 1);
  // the cancelled one: it cannot be cancelled after it took effect
  const late = await post(w, await cancel(w, w.o1, again.body.change_id));
  assert.deepEqual([late.status, late.body.code], [409, "conflict"]);
});

test("restored phone: registering is not a check-in; then it checks in; two phones both work; a limit protects the table", async () => {
  const w = await newWorld();
  assert.equal(await checkin(w, w.o1), 200);                                           // creates release state
  await q(`update public.v2_release_state set state = 'reminding', last_checkin_at = now() - interval '40 days', state_since = now() - interval '40 days' where owner_id = ${lit(w.owner)}`);
  const R = await newDeviceKey();
  assert.equal(await checkin(w, R), 400, "an unregistered restored phone is refused");
  const reg1 = await reg(w, R, "Restored phone");
  const res = await post(w, reg1);
  assert.equal(res.status, 200);
  assert.equal(await lastCheckinAge(w), "40", "registering did not restart the count");
  assert.equal(await q(`select state from public.v2_release_state where owner_id = ${lit(w.owner)}`), "reminding");
  assert.equal(await checkin(w, R), 200);
  assert.equal(await lastCheckinAge(w), "0", "the check-in right after it did");
  assert.equal(await checkin(w, w.o1), 200, "both phones work");
  assert.equal(await checkin(w, R), 200);
  // replay of the exact register body, and the same key under a new nonce
  const replay = await post(w, reg1);
  assert.deepEqual([replay.status, replay.body.code], [409, "replayed"]);
  const dup = await post(w, await reg(w, R, "again"));
  assert.deepEqual([dup.status, dup.body.code], [409, "conflict"]);
  // no more than 8 live phones
  for (let i = 0; i < 6; i++) assert.equal((await post(w, await reg(w, await newDeviceKey(), `p${i}`))).status, 200);
  const nine = await post(w, await reg(w, await newDeviceKey(), "ninth"));
  assert.deepEqual([nine.status, nine.body.code], [409, "limit"]);
  assert.equal(await devCount(w), 8);
});

test("a revoked phone is refused: removal waits the delay, takes effect by database time even before the tick, and never leaves nothing", async () => {
  const w = await newWorld();
  const R = await newDeviceKey();
  assert.equal((await post(w, await reg(w, R, "second"))).status, 200);
  const lock = await post(w, await revoke(w, w.o1, w.o1.spkiB64));                     // would leave only the new phone... allowed? the new phone counts
  assert.equal(lock.status, 200, "removing yourself is fine while another phone exists");
  assert.equal((await post(w, await cancel(w, w.o1, lock.body.change_id))).status, 200);
  const rm = await post(w, await revoke(w, w.o1, R.spkiB64));
  assert.equal(rm.status, 200);
  const dupRm = await post(w, await revoke(w, w.o1, R.spkiB64));
  assert.deepEqual([dupRm.status, dupRm.body.code], [409, "conflict"]);
  const last = await post(w, await revoke(w, w.o1, w.o1.spkiB64));                       // the only other phone is already being removed
  assert.deepEqual([last.status, last.body.code], [409, "would_lock_out"]);
  assert.equal(await checkin(w, R), 200, "still counts until the removal takes effect");
  await age(w, 73);
  assert.equal(await checkin(w, R), 400, "refused by database time even though the tick has not run");
  assert.equal(await q(`select count(*) from public.v2_devices where device_pub = ${lit(R.spkiB64)} and revoked_at is null`), "1", "not yet applied");
  const direct = await db.run(`select public.v2_record_checkin(${lit(w.owner)}, ${lit(R.spkiB64)}, now(), 'direct-nonce-0001', 'x')`);
  assert.equal(direct.err?.code, "23514");
  const late = await post(w, await cancel(w, w.o1, rm.body.change_id));
  assert.deepEqual([late.status, late.body.code], [409, "conflict"], "a change whose time has come can no longer be cancelled");
  assert.deepEqual((await applyDue()).filter((x) => x.owner === w.owner).map((x) => x.outcome), ["applied"]);
  assert.equal(await q(`select count(*) from public.v2_devices where device_pub = ${lit(R.spkiB64)} and revoked_at is not null`), "1");
  assert.equal(await checkin(w, R), 400);
  assert.equal(await checkin(w, w.o1), 200);
  // a revoked key can never come back
  const back = await post(w, await reg(w, R, "back"));
  assert.deepEqual([back.status, back.body.code], [409, "conflict"]);
  assert.equal(await logCount(w, "device_revoked"), 1);
});

test("replay, stale ts, wrong owner and cross-domain signatures are refused; parsing is strict", async () => {
  const w = await newWorld(), other = await newWorld();
  const R = await newDeviceKey();
  const ok = await reg(w, R, "r");
  assert.equal((await post(w, ok)).status, 200);
  assert.deepEqual(await post(w, ok).then((x) => [x.status, x.body.code]), [409, "replayed"]);
  // stale and future ts (database time)
  const now = await dbNowMs();
  for (const ts of [now - 10 * 60_000, now + 10 * 60_000]) {
    const r = await post(w, await reg(w, await newDeviceKey(), "x", { ts }));
    assert.deepEqual([r.status, r.body.code], [422, "stale_ts"]);
  }
  // wrong owner: bytes built for another owner, or a request signed for the other account used with this token
  const wrongBytes = await post(w, await reg(w, await newDeviceKey(), "x", { bytesOwner: other.owner }));
  assert.deepEqual([wrongBytes.status, wrongBytes.body.code], [403, "bad_signature"]);
  const forOther = await reg(other, await newDeviceKey(), "x");                        // valid for `other`
  assert.deepEqual(await post(w, forOther).then((x) => [x.status, x.body.code]), [403, "bad_signature"]);
  // role and action separation
  const N = await newDeviceKey();
  for (const o of [{ idRole: "requester" as const }, { devRole: "requester" as const }, { idAction: "revoke" as const }, { devAction: "cancel" as const }]) {
    const r = await post(w, await reg(w, N, "x", o));
    assert.deepEqual([r.status, r.body.code], [403, "bad_signature"], JSON.stringify(o));
  }
  // a check-in signature and a destructive-action signature are not device signatures
  const ts = await dbNowMs(), n = nonce("x");
  const base = await cancel(w, w.o1, "00000000-0000-4000-8000-000000000000", { ts, nonce: n });
  const asCheckin = { ...base, requester_sig: b64(await signDer(w.o1.priv, checkinBytes(w.owner, ts, n))) };
  const asDestructive = { ...base, requester_sig: b64(await signDer(w.o1.priv, canonicalBytes({ action: "cancel-release", targetId: w.owner, ts, nonce: n }))) };
  for (const b of [asCheckin, asDestructive]) assert.deepEqual(await post(w, b).then((x) => [x.status, x.body.code]), [403, "bad_signature"]);
  // signature types do not verify as each other: Ed25519 in a P-256 slot, P-256 DER in the identity slot
  const good = await revoke(w, w.o1, R.spkiB64);
  const edInDevice = { ...good, requester_sig: good.identity_sig };
  const p256InIdentity = { ...good, identity_sig: good.requester_sig };
  assert.deepEqual(await post(w, edInDevice).then((x) => [x.status, x.body.code]), [403, "bad_signature"]);
  assert.deepEqual(await post(w, p256InIdentity).then((x) => [x.status, x.body.code]), [400, "malformed"]);
  // the request that was only ever tampered with was never accepted: the good one still works once
  assert.equal((await post(w, good)).status, 200);
  // strict parsing and limits
  const g2 = await reg(w, await newDeviceKey(), "ok");
  const malformed: unknown[] = [
    "not json", "[]", "null", { ...g2, extra: 1 }, { ...g2, ts: "1" }, { ...g2, ts: 1.5 }, { ...g2, nonce: "short" }, { ...g2, label: "a\u0000b" },
    { ...g2, label: "x".repeat(41) }, { ...g2, device: "short" }, { ...g2, action: "delete_everything" }, { ...g2, action: "revoke" },
    { ...good, target: "x" }, { ...good, requester_sig: "" }, { pad: "x".repeat(3000) },
    { ...(await rotate(w, w.o1, "kit-blob-v3")), new_hash: sha("different") },
    { ...(await rotate(w, w.o1, "kit-blob-v3")), e2ee_backup: "false" },
    { ...(await cancel(w, w.o1, "00000000-0000-4000-8000-000000000000")), change: "not-a-uuid" },
  ];
  for (const b of malformed) { const r = await post(w, b); assert.deepEqual([r.status, r.body.code], [400, "malformed"], JSON.stringify(b).slice(0, 80)); }
  assert.equal((await handleDevice(new Request("http://x/v2-device", { method: "GET", headers: { authorization: "Bearer t" } }), w.dd)).status, 405);
  assert.equal((await handleDevice(dreq(g2, {}), w.dd)).status, 401);
  // a server fault is generic and does not leak
  const boom = { ...w.dd, run: async () => { throw new Error("secret postgres://user:pw@host"); } } as DeviceDeps;
  const res = await handleDevice(dreq(await reg(w, await newDeviceKey(), "e")), boom);
  assert.equal(res.status, 500);
  assert.equal(JSON.stringify(await res.json()), JSON.stringify({ ok: false, code: "server_error" }));
});

test("alerts: raised at request time and again when a change takes effect; undelivered alerts are retried, delivered ones are not repeated", async () => {
  const w = await newWorld();
  const R = await newDeviceKey();
  assert.equal((await post(w, await reg(w, R, "second"))).status, 200);
  assert.equal(w.alerts.length, 1);
  const rm = await post(w, await revoke(w, w.o1, R.spkiB64));
  assert.equal(rm.status, 200);
  assert.equal(w.alerts.length, 2);
  const sent: ReminderMessage[] = [];
  const mkProv = (delivered: boolean): ReminderProvider[] => (["sms", "push", "email"] as const).map((channel) => ({
    channel, async send(m) { if (m.ownerId === w.owner) sent.push(m); return { delivered }; },
  }));
  const tdb: DeviceTickDb = {
    async applyDue() { return []; },   // applying is exercised by applyDue() in the test body
    async alertsDue(limit) {
      return JSON.parse(await q(`select coalesce(json_agg(json_build_object('changeId', change_id, 'ownerId', owner_id, 'kind', kind, 'phase', phase,
                'effectiveAtMs', case when effective_at is null then null else floor(extract(epoch from effective_at) * 1000) end)), '[]'::json)
                from public.v2_device_alerts_due(${limit}) where owner_id = ${lit(w.owner)}`));
    },
    async markAlert(changeId, phase) { await q(`select public.v2_device_alert_mark(${lit(changeId)}, ${lit(phase)})`); },
  };
  // dev providers never confirm delivery: the alerts stay due and are retried
  const log = () => {};
  const r1 = await runDeviceTick({ db: tdb, reminders: mkProv(false), log });
  assert.equal(r1.alerted, 0);
  assert.equal(sent.filter((m) => m.change?.phase === "requested").length, 6, "2 requested alerts x 3 channels");
  // a confirmed delivery marks them done
  const r2 = await runDeviceTick({ db: tdb, reminders: mkProv(true), log });
  assert.equal(r2.alerted, 2);
  const r3 = await runDeviceTick({ db: tdb, reminders: mkProv(true), log });
  assert.equal(r3.alerted, 0, "delivered alerts are not repeated");
  // when the removal takes effect the owner is told again; the message carries kinds and times only
  await age(w, 73);
  const applied = (await applyDue()).filter((x) => x.owner === w.owner);
  assert.equal(applied.length, 1);
  sent.length = 0;
  const r4 = await runDeviceTick({ db: tdb, reminders: mkProv(true), log });
  assert.equal(r4.alerted, 1);
  assert.deepEqual(sent.map((m) => [m.kind, m.change?.kind, m.change?.phase]), Array(3).fill(["device_change", "device_removal", "effective"]), "one per channel");
  assert.ok(!JSON.stringify(sent).includes(R.spkiB64), "no key in an alert");
  assert.deepEqual(changeInfo("rotate_kit", "requested", null), { kind: "kit_replacement", phase: "requested" });
  assert.equal(await sendDeviceAlert([{ channel: "sms", async send() { throw new Error("down"); } }], w.owner, changeInfo("register", "requested", null)), false);
});

test("applying migration 0038 twice is clean and changes nothing", async () => {
  const w = await newWorld();
  const sql = readFileSync(new URL("../migrations/0038_v2_devices.sql", import.meta.url), "utf8");
  const facts = () => q(`select (select count(*) from public.v2_devices) || '|' || (select count(*) from public.v2_device_changes) || '|' ||
                                 (select change_delay_hours from public.v2_release_config) || '|' || (select count(*) from pg_trigger where tgrelid = 'public.vault_kits'::regclass and not tgisinternal)`);
  const before = await facts();
  for (let i = 0; i < 2; i++) {
    await db.ok("reset role");
    const r = await db.run(sql);
    await db.ok("set local role service_role");
    assert.equal(r.err, null, `apply #${i + 1}: ${JSON.stringify(r.err)}`);
  }
  assert.equal(await facts(), before);
  assert.equal(await devCount(w), 1);
});
