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

/** Ask the OS for N distinct free ports, then release them. */
function freePorts(count: number): number[] {
  const listeners: Deno.TcpListener[] = [];
  try {
    const ports: number[] = [];
    for (let i = 0; i < count; i++) {
      const l = Deno.listen({ port: 0 });
      listeners.push(l);
      ports.push((l.addr as Deno.NetAddr).port);
    }
    return ports;
  } finally {
    for (const l of listeners) l.close();
  }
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
        `telnet: never saw ${JSON.stringify(missing())} (got: ${JSON.stringify(buf)})`,
      );
    }
    let timer: number | undefined;
    const n = await Promise.race([
      conn.read(tmp),
      new Promise<null>((r) => {
        timer = setTimeout(() => r(null), remaining);
      }),
    ]);
    if (timer !== undefined) clearTimeout(timer);
    if (n === null) {
      if (Date.now() - start >= timeoutMs) {
        throw new Error(
          `telnet: timed out waiting for ${JSON.stringify(missing())} (got: ${JSON.stringify(buf)})`,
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
      `telnet: connection closed, missing ${JSON.stringify(stillMissing)} (got: ${JSON.stringify(buf)})`,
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
      const [telnetPort, wsPort, apiPort] = freePorts(3);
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
      const outChunks: string[] = [];
      const errChunks: string[] = [];
      const dec = new TextDecoder();
      const pump = async (
        stream: ReadableStream<Uint8Array>,
        sink: string[],
      ) => {
        for await (const chunk of stream) sink.push(dec.decode(chunk));
      };
      const pOut = pump(child.stdout, outChunks);
      const pErr = pump(child.stderr, errChunks);
      try {
        await waitForTcp(telnetPort, BOOT_TIMEOUT_MS);
        await waitForTcp(wsPort, BOOT_TIMEOUT_MS);
        await waitForTcp(apiPort, BOOT_TIMEOUT_MS);

        // -- Create the first player over telnet ------------------------
        const conn = await Deno.connect({
          hostname: "127.0.0.1",
          port: telnetPort,
        });
        try {
          // Wait for the welcome banner so the WS bridge is ready before writing.
          await readUntil(conn, ["create"], TELNET_TIMEOUT_MS);
          const enc = new TextEncoder();
          await conn.write(enc.encode("create e2eboot e2epass1\n"));
          const resp = await readUntil(
            conn,
            ["superuser access granted", "Welcome, e2eboot!"],
            TELNET_TIMEOUT_MS,
          );
          assertStringIncludes(resp, "superuser access granted");
          assertStringIncludes(resp, "Welcome, e2eboot!");
        } catch (err) {
          throw new Error(
            `${err instanceof Error ? err.message : String(err)}\n` +
              `--- server stdout ---\n${outChunks.join("")}\n` +
              `--- server stderr ---\n${errChunks.join("")}`,
          );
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
        await Promise.allSettled([pOut, pErr]);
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
