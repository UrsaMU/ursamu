/**
 * `deno task config` is documented in docs/guides/cli.md and
 * docs/guides/installation.md — prove it exists and works on a
 * freshly scaffolded game (get + set round-trip).
 */
import {
  assert,
  assertEquals,
  assertStringIncludes,
} from "@std/assert";
import { join } from "@std/path";
import { existsSync } from "@std/fs";

const CREATE_TS = new URL(
  "../packages/cli/src/create.ts",
  import.meta.url,
).pathname;
const OPTS = { sanitizeResources: false, sanitizeOps: false };

async function run(
  prog: string,
  args: string[],
  cwd: string,
): Promise<{ code: number; stdout: string; stderr: string }> {
  const cmd = new Deno.Command(prog, {
    args,
    cwd,
    stdout: "piped",
    stderr: "piped",
  });
  const { code, stdout, stderr } = await cmd.output();
  return {
    code,
    stdout: new TextDecoder().decode(stdout),
    stderr: new TextDecoder().decode(stderr),
  };
}

Deno.test("config task: scaffolded game can get and set config", OPTS, async () => {
  const dir = await Deno.makeTempDir({ prefix: "ursamu_config_" });
  try {
    const r = await run(Deno.execPath(), [
      "run",
      "-A",
      CREATE_TS,
      "cfgame",
      "--local",
      "--non-interactive",
    ], dir);
    assertEquals(r.code, 0, r.stderr || r.stdout);
    const root = join(dir, "cfgame");

    assert(
      existsSync(join(root, "src", "cli", "config.ts")),
      "scaffold must ship src/cli/config.ts",
    );

    const get = await run(Deno.execPath(), [
      "task",
      "config",
      "--get",
      "server.apiPort",
    ], root);
    assertEquals(get.code, 0, get.stderr || get.stdout);
    assertStringIncludes(get.stdout, "4203");

    const set = await run(Deno.execPath(), [
      "task",
      "config",
      "--set",
      "game.name",
      "Config Game",
    ], root);
    assertEquals(set.code, 0, set.stderr || set.stdout);
    const cfg = JSON.parse(
      await Deno.readTextFile(join(root, "config", "config.json")),
    );
    assertEquals(cfg.game.name, "Config Game");
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
});
