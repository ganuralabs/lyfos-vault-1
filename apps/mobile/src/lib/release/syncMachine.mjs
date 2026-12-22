// Regenerates supabase/functions/_shared/releaseMachine.ts from the single source of truth,
// apps/mobile/src/lib/release/releaseMachine.ts. Run from anywhere: node apps/mobile/src/lib/release/syncMachine.mjs
// A test (releaseMachineCopy.test.ts) fails if the two drift.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, "releaseMachine.ts");
const dst = join(here, "../../../../../supabase/functions/_shared/releaseMachine.ts");
export const HEADER = "// GENERATED COPY of apps/mobile/src/lib/release/releaseMachine.ts. Do not edit. Regenerate: node apps/mobile/src/lib/release/syncMachine.mjs\n";
writeFileSync(dst, HEADER + readFileSync(src, "utf8"));
console.log("wrote", dst);
