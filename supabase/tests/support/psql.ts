// Test helper: one psql session inside the local database container, savepoint per statement. Test code only.
// Same behaviour as the inline class in checkin_e2e.test.ts. Everything the caller does stays inside one open
// transaction that is rolled back on end().
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";

export const lit = (s: string) => "'" + s.replace(/'/g, "''") + "'";

export class Psql {
  private p: ChildProcessWithoutNullStreams;
  private buf = "";
  private seq = 0;
  private wake: (() => void) | null = null;
  private exited = false;
  constructor(container = "supabase_db_lyfos-vault-local") {
    this.p = spawn("docker", ["exec", "-i", container, "sh", "-c", "psql -U postgres -X -At -q 2>&1"]);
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
