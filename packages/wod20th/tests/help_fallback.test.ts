// tests/help_fallback.test.ts -- Unit tests for +help command fallback behavior.
import { assert, assertEquals, assertStringIncludes } from "@std/assert";
import {
  cmdBlurb,
  findCmdBySlug,
  renderCmdList,
  visibleCmds,
} from "../commands/help.ts";
import type { IDBObj, IUrsamuSDK } from "@ursamu/ursamu";
import { loadDefaultCommands } from "@ursamu/ursamu";

// Ensure core commands (+finger, look, say, etc.) are registered
await loadDefaultCommands();

// Minimal mock SDK for tests
function createMockSDK(overrides: Partial<IUrsamuSDK> = {}): IUrsamuSDK {
  const mockMe: IDBObj = {
    id: "#1",
    name: "TestPlayer",
    flags: new Set(["connected"]),
    state: {},
    contents: [],
    location: "#0",
  } as IDBObj;

  return {
    me: mockMe,
    here: mockMe,
    util: {
      displayName: (obj: IDBObj) => obj.name,
      stripSubs: (str: string) => str,
      center: (s: string, len: number) => s.padStart(len),
      ljust: (s: string, len: number) => s.padEnd(len),
      rjust: (s: string, len: number) => s.padStart(len),
      header: (s?: string, f?: string, w?: number) =>
        (s || "").padEnd(w || 78, f || "="),
      divider: (s?: string, f?: string, w?: number) =>
        (f || "=").repeat(w || 78),
      footer: (s?: string, f?: string, w?: number) =>
        (s || "").padEnd(w || 78, f || "="),
      template: (str: string) => str,
      sprintf: (fmt: string, ...args: unknown[]) => fmt,
    },
    cmd: { name: "+help", original: "+help", args: [], switches: [] },
    canEdit: async () => true,
    send: () => {},
    notify: async () => true,
    broadcast: () => {},
    execute: () => {},
    force: () => {},
    forceAs: async () => {},
    teleport: () => {},
    checkLock: async () => true,
    auth: {
      verify: async () => false,
      login: async () => {},
      hash: async (p) => p,
      setPassword: async () => {},
    },
    sys: {
      setConfig: async () => {},
      disconnect: async () => {},
      reboot: async () => {},
      shutdown: async () => {},
      uptime: async () => 0,
      update: async () => {},
      gameTime: async () => ({}),
      setGameTime: async () => {},
    },
    chan: {
      join: async () => {},
      leave: async () => {},
      list: async () => [],
      create: async () => ({}),
      destroy: async () => ({}),
      set: async () => ({}),
      history: async () => [],
    },
    attr: {
      get: async () => null,
      set: async () => {},
      clear: async () => false,
    },
    setFlags: async () => {},
    trigger: async () => {},
    text: { read: async () => "", set: async () => {} },
    events: { emit: async () => {}, on: async () => "" },
    eval: async () => "",
    evalString: async () => "",
    db: {
      search: async () => [],
      create: async () => ({} as IDBObj),
      destroy: async () => {},
      modify: async () => {},
    },
    ...overrides,
  } as IUrsamuSDK;
}

Deno.test("cmdBlurb sanitizes em dash to hyphen", () => {
  const input = "Show a profile card — with details";
  const out = cmdBlurb(input);
  assert(!out.includes("—"), "em dash should be replaced");
  assert(out.includes("-"), "should have hyphen");
  assertEquals(out, "Show a profile card - with details");
});

Deno.test("cmdBlurb strips non-Latin-1", () => {
  const input = "Test • bullet • emoji 🎉";
  const out = cmdBlurb(input);
  assert(out.charCodeAt(0) <= 0xff, "output should be Latin-1");
  assert(!out.includes("•"), "bullet should be stripped");
});

Deno.test("cmdBlurb trims and handles empty", () => {
  assertEquals(cmdBlurb(""), "");
  assertEquals(cmdBlurb("  hello  "), "hello");
  assertEquals(cmdBlurb("line1\nline2"), "line1");
});

Deno.test("findCmdBySlug matches exact core command +finger", () => {
  const hit = findCmdBySlug("finger");
  assert(hit, "should find +finger (core command)");
  assertEquals(hit.name, "+finger");
});

Deno.test("findCmdBySlug matches unique prefix (finge)", () => {
  const hit = findCmdBySlug("finge");
  assert(hit, "should find +finger by unique prefix 'finge'");
  assertEquals(hit.name, "+finger");
});

Deno.test("findCmdBySlug returns undefined for unknown", () => {
  assertEquals(findCmdBySlug("nonexistentcmd123"), undefined);
});

Deno.test("findCmdBySlug returns undefined for ambiguous prefix", () => {
  // "fin" matches both @find and +finger
  assertEquals(findCmdBySlug("fin"), undefined);
});

Deno.test("renderCmdList output is width-safe and Latin-1", async () => {
  const u = createMockSDK();
  const out = await renderCmdList(u);
  const lines = out.split("%r");
  for (const l of lines) {
    assert(l.length <= 78, `line too wide: ${l.length} -- ${l}`);
    for (const ch of l) {
      assert(ch.charCodeAt(0) <= 0xff, `non-latin1 in: ${l}`);
    }
  }
  // Should contain the Commands section banner
  assert(lines.some((l) => l.includes("Commands")), "has Commands section");
});

Deno.test("visibleCmds filters +help itself", async () => {
  const u = createMockSDK();
  const list = await visibleCmds(u);
  const helpCmd = list.find((c) => c.name.toLowerCase() === "+help");
  assert(!helpCmd, "+help should be excluded from its own listing");
});

Deno.test("visibleCmds includes core commands like +finger", async () => {
  const u = createMockSDK();
  const list = await visibleCmds(u);
  const names = list.map((c) => c.name);
  assert(names.includes("+finger"), "should include +finger (core command)");
  assert(names.includes("look"), "should include look (core command)");
});

Deno.test("visibleCmds lock-filters commands", async () => {
  // Create a mock with no flags (should fail "connected" lock)
  const mockMe: IDBObj = {
    id: "#2",
    name: "Unconnected",
    flags: new Set(), // no "connected" flag
    state: {},
    contents: [],
    location: "#0",
  } as IDBObj;

  const u = createMockSDK({ me: mockMe });
  const list = await visibleCmds(u);
  // This test mainly ensures the lock check doesn't throw
  assert(Array.isArray(list));
});
