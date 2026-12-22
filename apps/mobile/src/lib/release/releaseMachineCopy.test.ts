import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const REPO = join(here, "../../../../..");
const HEADER = "// GENERATED COPY of apps/mobile/src/lib/release/releaseMachine.ts. Do not edit. Regenerate: node apps/mobile/src/lib/release/syncMachine.mjs\n";

test("the Deno copy of releaseMachine.ts is identical to the single source of truth", () => {
  const src = readFileSync(join(here, "releaseMachine.ts"), "utf8");
  const copy = readFileSync(join(REPO, "supabase/functions/_shared/releaseMachine.ts"), "utf8");
  assert.ok(copy.startsWith(HEADER), "generated header missing");
  assert.equal(copy.slice(HEADER.length), src, "drift: run node apps/mobile/src/lib/release/syncMachine.mjs");
});

function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    if (n === "node_modules" || n === "build" || n === ".git") continue;
    const p = join(dir, n);
    statSync(p).isDirectory() ? walk(p, out) : out.push(p);
  }
  return out;
}

test("the hold length has exactly one definition: the v2_release_config seed row; no other copy exists", () => {
  const files = [...walk(join(REPO, "supabase")), ...walk(here)].filter((f) => /\.(ts|mjs|sql|md|toml)$/.test(f));
  const isTest = (f: string) => /\.test\.ts$/.test(f) || f.includes("/supabase/tests/");
  const offenders: string[] = [];
  let seeds = 0;
  for (const f of files) {
    const rel = relative(REPO, f);
    const txt = readFileSync(f, "utf8");
    if (/values\s*\(\s*true\s*,\s*\d+\s*\)\s*on conflict/.test(txt) && rel.startsWith("supabase/migrations/")) seeds++;
    if (isTest(f) || rel.endsWith("0036_release_engine.sql")) continue;     // 0036 is history, superseded and dropped by 0037
    const code = txt.replace(/\/\/.*$/gm, "").replace(/--.*$/gm, "");
    if (/\bHOLD_DAYS\b\s*=|holdDays\s*(\?\?|\|\|)\s*\d|holdDays\s*:\s*\d|hold_days\s+int\b[^,\n]*default\s+\d|coalesce\([^)]*hold_days[^)]*,\s*\d|hold\s+int\s*:=\s*\d/i.test(code)) offenders.push(rel);
  }
  assert.deepEqual(offenders, []);
  assert.equal(seeds, 1, "exactly one seed of the single config row");
  const m37 = readFileSync(join(REPO, "supabase/migrations/0037_release_engine_p256_refusals_hold.sql"), "utf8");
  assert.match(m37, /drop column if exists hold_days/);
  assert.match(m37, /values \(true, 14\)/);
  const machine = readFileSync(join(here, "releaseMachine.ts"), "utf8");
  assert.doesNotMatch(machine, /export const HOLD_DAYS/);
});
