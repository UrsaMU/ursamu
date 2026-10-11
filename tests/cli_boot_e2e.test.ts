/**
 * Boot e2e: scaffold a game with the real CLI, boot its server,
 * and create the first player over telnet.
 *
 * Covers the gap left by cli_create / smoke tests: they assert on
 * scaffolded files but never boot the game. This test proves the
 * scaffold output actually runs: main binds WS+HTTP, the telnet
 * sidecar answers, and `create <name> <password>` grants the
 * first user superuser.
 *
 * Uses --local so CI needs no JSR publish, and ephemeral ports so
 * it never collides with a dev server on 4201-4203.
 */
import {
  assert,
  assertEquals,
  assertStringIncludes,
} from "@std/assert";
import { join } from "@std/path";

const CREATE_TS = new URL(
  "../packages/cli/src/create.ts",
  import.meta.url,
).pathname;
const OPTS = { sanitizeResources: false, sanitizeOps: false };

// Generous: first boot type-strips the engine graph and opens the DB.
const BOOT_TIMEOUT_MS = 120_000;
const TELNET_TIMEOUT_MS = 30_000;

interface RunResult {
  stdout: string;
  stderr: string;
  code: number;
}

async function runCreate(
  args: string[],
  cwd: string,
): Promise<RunResult> {
  const cmd = new Deno.Command(Deno.execPath(), {
    args: ["run", "-A", CREATE_TS, ...args],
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

async function withTempDir(
  fn: (dir: string) => Promise<void>,
): Promise<void> {
  const dir = await Deno.makeTempDir({ prefix: "ursamu_boot_e2e_" });
  try {
    await fn(dir);
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
}

/** Ask the OS for a free port, then release it for the server. */
function freePort(): number {
  const l = Deno.listen({ port: 0 });
  const port = (l.addr as Deno.NetAddr).port;
  l.close();
  return port;
}

async function waitForTcp(
  port: number,
  timeoutMs: number,
): Promise<void> {
  const start = Date.now();
  for (;;) {
    try {
      const c = await Deno.connect({ port, hostname: "127.0.0.1" });
      c.close();
      return;
    } catch {
      // Not up yet.
    }
    if (Date.now() - start > timeoutMs) {
      throw new Error(`port ${port} never opened`);
    }
    await new Promise((r) => setTimeout(r, 250));
  }
}

/** Drain whatever the server has already sent (banner). */
async function drain(conn: Deno.Conn, budgetMs: number): Promise<string> {
  const dec = new TextDecoder();
  let buf = "";
  const start = Date.now();
  const tmp = new Uint8Array(4096);
  while (Date.now() - start < budgetMs) {
    const remaining = budgetMs - (Date.now() - start);
    const n = await Promise.race([
      conn.read(tmp),
      new Promise<null>((r) =>
        setTimeout(() => r(null), Math.min(remaining, 500))
      ),
    ]);
    if (n === null) {
      if (buf.length > 0) break; // idle gap: banner fully drained
      continue;
    }
    if (n === 0) break; // EOF
    buf += dec.decode(tmp.subarray(0, n));
  }
  return buf;
}

/** Read from telnet until every marker appears or the timeout hits. */
async function readUntil(
  conn: Deno.Conn,
  markers: string[],
  timeoutMs: number,
): Promise<string> {
  const dec = new TextDecoder();
  let buf = "";
  const start = Date.now();
  const tmp = new Uint8Array(4096);
  const missing = () => markers.filter((m) => !buf.includes(m));
  while (missing().length > 0) {
    const remaining = timeoutMs - (Date.now() - start);
    if (remaining <= 0) {
      throw new Error(
        `telnet: never saw ${JSON.stringify(missing())}`,
      );
    }
    const n = await Promise.race([
      conn.read(tmp),
      new Promise<null>((r) => setTimeout(() => r(null), remaining)),
    ]);
    if (n === null) {
      if (Date.now() - start >= timeoutMs) {
        throw new Error(
          `telnet: timed out waiting for ${JSON.stringify(missing())}`,
        );
      }
      break; // EOF before timeout
    }
    if (n === 0) break; // EOF
    buf += dec.decode(tmp.subarray(0, n));
  }
  const stillMissing = missing();
  if (stillMissing.length > 0) {
    throw new Error(
      `telnet: connection closed, missing ${JSON.stringify(stillMissing)}`,
    );
  }
  return buf;
}

Deno.test(
  "boot e2e: scaffolded game boots, telnet creates superuser",
  OPTS,
  async () => {
    await withTempDir(async (dir) => {
      // -- Scaffold with the real CLI ----------------------------------
      const r = await runCreate(
        ["bootgame", "--local", "--non-interactive"],
        dir,
      );
      assertEquals(r.code, 0, r.stderr || r.stdout);
      const root = join(dir, "bootgame");

      // -- Ephemeral ports (never touch 4201-4203) ----------------------
      const base = freePort();
      const telnetPort = base;
      const wsPort = base + 1;
      const apiPort = base + 2;
      const cfgPath = join(root, "config", "config.json");
      const cfg = JSON.parse(await Deno.readTextFile(cfgPath));
      cfg.server.telnet = telnetPort;
      cfg.server.ws = wsPort;
      cfg.server.wsPort = wsPort;
      cfg.server.http = wsPort;
      cfg.server.apiPort = apiPort;
      await Deno.writeTextFile(cfgPath, JSON.stringify(cfg, null, 2));

      // -- Boot the game server (main boots telnet itself) --------------
      const child = new Deno.Command(Deno.execPath(), {
        args: [
          "run",
          "-A",
          "--unstable-kv",
          "--unstable-net",
          "--unstable-detect-cjs",
          "--no-check",
          "--minimum-dependency-age=0",
          "src/main.ts",
        ],
        cwd: root,
        stdout: "piped",
        stderr: "piped",
      }).spawn();
      try {
        await waitForTcp(telnetPort, BOOT_TIMEOUT_MS);
        await waitForTcp(wsPort, BOOT_TIMEOUT_MS);

        // -- Create the first player over telnet ------------------------
        const conn = await Deno.connect({
          hostname: "127.0.0.1",
          port: telnetPort,
        });
        try {
          await drain(conn, 5_000);
          const enc = new TextEncoder();
          await conn.write(enc.encode("create e2eboot e2epass1\n"));
          const resp = await readUntil(
            conn,
            ["superuser access granted", "Welcome, e2eboot!"],
            TELNET_TIMEOUT_MS,
          );
          assertStringIncludes(resp, "superuser access granted");
          assertStringIncludes(resp, "Welcome, e2eboot!");
        } finally {
          conn.close();
        }
      } finally {
        try {
          child.kill("SIGTERM");
        } catch {
          // Already exited.
        }
        await child.status;
      }

      // -- Scaffold hygiene: boot must not rewrite the config -----------
      const after = JSON.parse(await Deno.readTextFile(cfgPath));
      assertEquals(after.server.telnet, telnetPort);
      assert(
        (after.server.plugins as string[]).length > 0,
        "scaffolded game has no plugins",
      );
    });
  },
);
