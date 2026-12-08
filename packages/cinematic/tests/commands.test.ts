/** Command-flow tests via the exported cmds registry. */
import { assert, assertEquals } from "@std/assert";

import { cmds } from "@ursamu/mush";
import { formatCharacterContext } from "../src/context.ts";
import { formatSheet } from "../src/display.ts";
import { resolveRoll } from "../commands/roll.ts";
import { type ICinChar, readChar } from "../src/types.ts";
import { mockU } from "./helpers/mockU.ts";
import "../commands.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

function heroChar(): ICinChar {
  const c = readChar({ cinematic: null });
  c.type = "hero";
  c.status = "draft";
  c.attrs.strength = 3;
  c.attrs.dexterity = 4;
  c.attrs.constitution = 3;
  c.attrs.intelligence = 3;
  c.attrs.perception = 3;
  c.attrs.willpower = 4;
  c.skills["kung-fu"] = 4;
  c.dramaPoints = 10;
  return c;
}

function execFor(name: string) {
  const cmd = cmds.find((c) => c.name === name);
  assert(cmd, `command ${name} not registered`);
  return cmd.exec;
}

Deno.test("resolveRoll — SL mapping", OPTS, () => {
  const r = resolveRoll(5, 5);
  assertEquals(r.total, 10);
  assertEquals(r.sl, 1);
  assertEquals(resolveRoll(2, 3).sl, 0);
});

Deno.test("+chargen/type sets type and drama pool", OPTS, async () => {
  const u = mockU({ args: ["type", "hero"] });
  await execFor("+chargen")(u);
  assertEquals(u._sent.length, 1);
  const c = readChar(u._me.state);
  assertEquals(c.type, "hero");
  assertEquals(c.dramaPoints, 10);
  assertEquals(u._dbCalls[0][1], "$set");
});

Deno.test("+chargen/start resets draft", OPTS, async () => {
  const u = mockU({ args: ["start"] });
  await execFor("+chargen")(u);
  assertEquals(readChar(u._me.state).status, "draft");
});

Deno.test("+chargen/submit incomplete — blocked", OPTS, async () => {
  const u = mockU({ args: ["submit"] });
  await execFor("+chargen")(u);
  assertEquals(u._dbCalls.length, 0);
  assert(u._sent[0].includes("Cannot submit"));
});

Deno.test("+stat happy path writes $set", OPTS, async () => {
  const u = mockU({ args: ["strength", "2"] });
  u._me.state.cinematic = heroChar();
  await execFor("+stat")(u);
  assertEquals(u._dbCalls.length, 1);
  assertEquals(u._dbCalls[0][1], "$set");
});

Deno.test("+stat unknown attribute — no write", OPTS, async () => {
  const u = mockU({ args: ["charisma", "3"] });
  u._me.state.cinematic = heroChar();
  await execFor("+stat")(u);
  assertEquals(u._dbCalls.length, 0);
  assert(u._sent[0].includes("Unknown attribute"));
});

Deno.test("+stat over budget — no write", OPTS, async () => {
  const u = mockU({ args: ["strength", "6"] });
  u._me.state.cinematic = heroChar();
  await execFor("+stat")(u);
  assertEquals(u._dbCalls.length, 0);
});

Deno.test("+drama/heroic spends one point", OPTS, async () => {
  const u = mockU({ args: ["heroic"] });
  u._me.state.cinematic = heroChar();
  await execFor("+drama")(u);
  const c = readChar(u._me.state);
  assertEquals(c.dramaSpent, 1);
});

Deno.test("+gear/create — staff mints into inventory", OPTS, async () => {
  const u = mockU({
    args: ["create", "sword"],
    me: { flags: new Set(["player", "connected", "admin"]) },
  });
  await execFor("+gear")(u);
  assert(u._sent[0].includes("Sword"));
  assert(u._sent[0].includes("#99"));
  assert(u._attrs.get("99")?.get("kind") === "weapon");
  assert(u._attrs.get("99")?.get("slug") === "sword");
  assert(u._attrs.get("99")?.get("equipped") === "0");
  const created = u._dbCalls.find((c) => c[0] === "create");
  assert(created);
  assertEquals(
    (created![1] as { location?: string }).location,
    "test_actor1",
  );
});

Deno.test("+gear/create=here — staff mints into room", OPTS, async () => {
  const u = mockU({
    args: ["create", "chain-mail=here"],
    me: { flags: new Set(["player", "connected", "wizard"]) },
  });
  await execFor("+gear")(u);
  assert(u._sent[0].includes("Chain Mail"));
  const created = u._dbCalls.find((c) => c[0] === "create");
  assertEquals(
    (created![1] as { location?: string }).location,
    "test_room1",
  );
  assert(u._attrs.get("99")?.get("kind") === "armor");
});

Deno.test("+gear/create — non-staff denied", OPTS, async () => {
  const u = mockU({ args: ["create", "sword"] });
  await execFor("+gear")(u);
  assert(u._sent[0].includes("Permission denied"));
  assertEquals(
    u._dbCalls.filter((c) => c[0] === "create").length,
    0,
  );
});

Deno.test("+gear/create — unknown slug", OPTS, async () => {
  const u = mockU({
    args: ["create", "phaser"],
    me: { flags: new Set(["player", "connected", "admin"]) },
  });
  await execFor("+gear")(u);
  assert(u._sent[0].includes("Not found"));
});

Deno.test("+gear/migrate — staff dry-run message", OPTS, async () => {
  const u = mockU({
    args: ["migrate", ""],
    me: { flags: new Set(["player", "connected", "admin"]) },
  });
  await execFor("+gear")(u);
  assert(
    u._sent[0].includes("migrate") || u._sent[0].includes("DRY-RUN") ||
      u._sent[0].includes("Scanned"),
  );
});

Deno.test("+gear/migrate — non-staff denied", OPTS, async () => {
  const u = mockU({ args: ["migrate"] });
  await execFor("+gear")(u);
  assert(u._sent[0].includes("Permission denied"));
});

Deno.test("formatSheet — colors closed", OPTS, () => {
  const out = formatSheet("Tester", heroChar());
  assert(out.includes("%cn"));
  assert(out.includes("GEAR"));
});

Deno.test("formatSheet — prefers object gear over sheet slug", OPTS, () => {
  const c = heroChar();
  c.weapon = "baton";
  c.armor = "leather-jacket";
  const out = formatSheet("Tester", c, {
    weapon: {
      name: "Sword",
      slug: "sword",
      detail: "4xStrength Slash/stab",
      source: "object",
      objectId: "1",
    },
    armor: {
      name: "Chain Mail",
      slug: "chain-mail",
      detail: "B8/S8/Bu4 (Torso)",
      source: "object",
      objectId: "2",
    },
  });
  assert(out.includes("Sword"));
  assert(out.includes("Chain Mail"));
  assert(out.includes("4xStrength Slash/stab"));
  assertEquals(out.includes("baton"), false);
  assertEquals(out.includes("* sheet slug"), false);
});

Deno.test("formatSheet — sheet slug fallback marked", OPTS, () => {
  const c = heroChar();
  c.weapon = "axe";
  const out = formatSheet("Tester", c, {
    weapon: {
      name: "Axe",
      slug: "axe",
      detail: "5xStrength Slash/stab",
      source: "sheet",
    },
    armor: null,
  });
  assert(out.includes("Axe *"));
  assert(out.includes("* sheet slug"));
});

Deno.test("formatCharacterContext — no MUSH codes", OPTS, () => {
  const out = formatCharacterContext(heroChar(), "Tester");
  assertEquals(/%c[a-z]/.test(out), false);
  assert(out.includes("kung-fu 4"));
});
