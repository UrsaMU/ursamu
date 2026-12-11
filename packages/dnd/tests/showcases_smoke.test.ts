/**
 * Smoke test: every showcase in showcases/*.json executes against the real
 * D&D + vendor systems and passes all `expect` assertions.
 */
import { assert, assertEquals } from "@std/assert";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

Deno.test("all showcases execute and pass expectations", OPTS, async () => {
  const cmd = new Deno.Command(Deno.execPath(), {
    args: [
      "run",
      "-A",
      "--unstable-kv",
      "--import-map=showcase.importmap.json",
      "tools/showcase.ts",
      "--all",
    ],
    stdout: "piped",
    stderr: "piped",
  });
  const out = await cmd.output();
  const stdout = new TextDecoder().decode(out.stdout);
  const stderr = new TextDecoder().decode(out.stderr);
  assertEquals(
    out.code,
    0,
    `showcase --all failed:\n${stderr}\n${stdout.slice(-1000)}`,
  );
  assert(stdout.includes("[OK]"), "expected showcase [OK] assertions");
  assert(!stdout.includes("[FAIL]"), "unexpected [FAIL] in showcase output");
  assert(
    !stdout.includes("no command matched"),
    "unexpected unmatched command in showcase output",
  );
});
