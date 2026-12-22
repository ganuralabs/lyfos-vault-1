// End-to-end check-in test against the REAL local Postgres (container supabase_db_lyfos-vault-local) with NO mocks:
// real P-256 key (WebCrypto), real DER signatures (low-S and high-S, shortest and longest), the real client byte
// builder (apps/mobile/src/lib/release/checkin.ts), the real v2-checkin handler and verifier
// (_shared/checkinHandler.ts, p256.ts), and the real v2_record_checkin / v2_record_checkin_refusal in the database.
// Everything runs inside ONE transaction that is rolled back, so no data remains.
//
// Needs the container, so it is NOT part of `npm test`. It fails loudly (never skips) if docker or the database is
// unreachable. Run:
//   cd apps/mobile && node --import tsx --test ../../supabase/tests/checkin_e2e.test.ts
// With E2E_SIMULATE_0036=1 the 0036 check constraints (Ed25519 lengths 44 / 88) are put back INSIDE the rolled-back
// transaction, to show this test fails against 0036 alone.
import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { checkinBytes } from "../../apps/mobile/src/lib/release/checkin";
import { handleCheckin, mapRecordError, type CheckinDeps, type RecordResult } from "../functions/_shared/checkinHandler.ts";
import { verifyP256 } from "../functions/_shared/p256.ts";
import { b64, newDeviceKey, signDer } from "./support/p256Sign.ts";

const CONTAINER = "supabase_db_lyfos-vault-local";
const OWNER = "81000000-0000-4000-8000-0000000000e1";
const lit = (s: string) => "'" + s.replace(/'/g, "''") + "'";

class Psql {
  private p: ChildProcessWithoutNullStreams;
  private buf = "";
  private seq = 0;
  private wake: (() => void) | null = null;
  private exited = false;
  constructor() {
    this.p = spawn("docker", ["exec", "-i", CONTAINER, "sh", "-c", "psql -U postgres -X -At -q 2>&1"]);
    this.p.stdout.on("data", (d) => { this.buf += d.toString(); this.wake?.(); });
    this.p.on("exit", () => { this.exited = true; this.wake?.(); });
    this.p.on("error", () => { this.exited = true; this.wake?.(); });
  }
  private async until(marker: string): Promise<string> {
    const deadline = Date.now() + 30_000;
    for (;;) {
      const i = this.buf.indexOf(marker);
      if (i >= 0) { const out = this.buf.slice(0, i); this.buf = this.buf.slice(i + marker.length); return out; }
      if (this.exited) throw new Error("psql session ended (is the container running?) output: " + this.buf.slice(0, 300));
      if (Date.now() > deadline) throw new Error("psql timeout");
      await new Promise<void>((res) => { this.wake = res; setTimeout(res, 200); });
    }
  }
  /** Run SQL inside a savepoint; an error rolls back only that statement and is returned, not thrown. */
  async run(sql: string): Promise<{ out: string; err: { code: string; msg: string } | null }> {
    const m = `<<END${++this.seq}>>`;
    this.p.stdin.write(`savepoint sp;\n${sql};\n\\echo ${m}\n`);
    const out = (await this.until(m)).trim();
    const e = /ERROR:\s+(\w{5}):\s*(.*)/.exec(out);
    const m2 = `<<END${++this.seq}>>`;
    this.p.stdin.write((e ? "rollback to savepoint sp;\n" : "release savepoint sp;\n") + `\\echo ${m2}\n`);
    await this.until(m2);
    return { out: e ? "" : out, err: e ? { code: e[1]!, msg: e[2]! } : null };
  }
  async ok(sql: string): Promise<string> {
    const r = await this.run(sql);
    if (r.err) throw new Error(`SQL failed (${r.err.code}): ${r.err.msg}`);
    return r.out;
  }
  async raw(sql: string) { this.p.stdin.write(sql + "\n"); }
  end() { try { this.p.stdin.write("rollback;\n\\q\n"); this.p.stdin.end(); } catch { /* */ } }
}

const db = new Psql();
let spkiB64 = "";
let priv: CryptoKey;

/** Query as the table owner (to assert), then go back to the service role the edge function uses. */
async function asOwner<T>(f: () => Promise<T>): Promise<T> {
  await db.ok("reset role");
  try { return await f(); } finally { await db.ok("set local role service_role"); }
}
async function dbNowMs(): Promise<number> { return Number(await asOwner(() => db.ok("select floor(extract(epoch from now()) * 1000)::bigint"))); }

const deps: CheckinDeps = {
  authenticate: async () => OWNER,
  getDevicePublicKeys: async (id) => {
    const o = await db.ok(`select string_agg(k, ',') from public.v2_active_device_keys(${lit(id)}) k`);
    return o ? o.split(",") : [];
  },
  verify: verifyP256,
  async record({ ownerId, devicePub, tsMs, nonce, sig }): Promise<RecordResult> {
    const r = await db.run(`select public.v2_record_checkin(${lit(ownerId)}, ${lit(devicePub)}, to_timestamp(${tsMs}/1000.0), ${lit(nonce)}, ${lit(sig)})`);
    if (!r.err) return { ok: true };
    const mapped = mapRecordError(r.err.code, r.err.msg);
    if (mapped) return mapped;
    throw new Error(`unexpected database error ${r.err.code}: ${r.err.msg}`);
  },
  async recordRefusal(ownerId, reason) { await db.ok(`select public.v2_record_checkin_refusal(${lit(ownerId)}, ${lit(reason)})`); },
};

before(async () => {
  const key = await newDeviceKey();
  priv = key.priv; spkiB64 = key.spkiB64;
  assert.equal(spkiB64.length, 124, "a real P-256 SPKI is 124 base64 chars");
  await db.raw("\\set VERBOSITY verbose\nbegin;");
  await db.ok(`insert into auth.users (id, email) values (${lit(OWNER)}, 'e2e@checkin.test')`);
  await db.ok(`insert into public.vault_kits (user_id, kit_blob, identity_public_key, device_public_key)
               values (${lit(OWNER)}, 'kit', ${lit("K".repeat(43) + "=")}, ${lit(spkiB64)})`);
  if (process.env.E2E_SIMULATE_0036 === "1") {
    await db.ok("alter table public.v2_checkins drop constraint v2_checkins_device_pub_check");
    await db.ok("alter table public.v2_checkins drop constraint v2_checkins_sig_check");
    await db.ok("alter table public.v2_checkins add constraint v2_checkins_device_pub_check check (length(device_pub) = 44)");
    await db.ok("alter table public.v2_checkins add constraint v2_checkins_sig_check check (length(sig) = 88)");
  }
  await db.ok("set local role service_role");
});
after(() => db.end());

const post = (body: unknown) => new Request("http://x/v2-checkin", { method: "POST", headers: { authorization: "Bearer t" }, body: JSON.stringify(body) });
const stateRow = () => asOwner(() => db.ok(`select state || '|' || (floor(extract(epoch from last_checkin_at) * 1000))::bigint from public.v2_release_state where owner_id = ${lit(OWNER)}`));

const SHAPES: [string, { high: boolean; maxLen?: number; minLen?: number }][] = [
  ["low-S shortest", { high: false, maxLen: 69 }],
  ["low-S longest", { high: false, minLen: 71 }],
  ["high-S shortest", { high: true, maxLen: 71 }],
  ["high-S longest", { high: true, minLen: 72 }],
];

for (const [name, want] of SHAPES) {
  test(`real check-in accepted and stored: ${name}`, async () => {
    // age the clock first so "moved" is meaningful: state reminding, last check-in 40 days ago
    await asOwner(async () => {
      await db.ok(`insert into public.v2_release_state (owner_id, state, state_since, last_checkin_at)
                   values (${lit(OWNER)}, 'reminding', now() - interval '40 days', now() - interval '40 days')
                   on conflict (owner_id) do update set state = 'reminding', state_since = now() - interval '40 days', last_checkin_at = now() - interval '40 days'`);
    });
    const before = await stateRow();
    const ts = await dbNowMs();
    const nonce = "e2e-" + name.replace(/\W/g, "-") + "-" + ts;
    const der = await signDer(priv, checkinBytes(OWNER, ts, nonce), want);   // DER exactly like the keystores return
    const res = await handleCheckin(post({ ts, nonce, sig: b64(der) }), deps);
    assert.equal(res.status, 200, "got " + res.status + " " + JSON.stringify(await res.clone().json()));
    const stored = await asOwner(() => db.ok(`select count(*) || '|' || max(length(sig)) from public.v2_checkins where owner_id = ${lit(OWNER)} and nonce = ${lit(nonce)}`));
    assert.match(stored, /^1\|/);
    const [st, lastMs] = (await stateRow()).split("|");
    assert.equal(st, "active");
    assert.ok(Number(lastMs) > Number(before.split("|")[1]) + 39 * 86_400_000, "last_checkin_at moved to now");
    // replay of the same bytes: 409, not a refusal
    const again = await handleCheckin(post({ ts, nonce, sig: b64(der) }), deps);
    assert.equal(again.status, 409);
  });
}

test("real refusals: bad signature and stale ts are logged, state and clock untouched", async () => {
  const before = await stateRow();
  const ts = await dbNowMs();
  const der = await signDer(priv, checkinBytes(OWNER, ts, "e2e-good-sign-0001"));
  const bad = await handleCheckin(post({ ts, nonce: "e2e-other-nonce-0001", sig: b64(der) }), deps);  // nonce tampered
  assert.equal(bad.status, 400);
  const staleTs = ts - 10 * 60_000;
  const stale = await handleCheckin(post({ ts: staleTs, nonce: "e2e-stale-0001", sig: b64(await signDer(priv, checkinBytes(OWNER, staleTs, "e2e-stale-0001"))) }), deps);
  assert.equal(stale.status, 422);
  assert.equal(await stateRow(), before);
  const reasons = await asOwner(() => db.ok(`select string_agg(detail->>'reason', ',' order by detail->>'reason') from public.v2_release_log where owner_id = ${lit(OWNER)} and event = 'checkin_refused'`));
  assert.equal(reasons, "bad_signature,stale_ts");
});
