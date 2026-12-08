/** Chargen gaps: Older Set, supernatural cap, trait re-level/remove. */
import { assert, assertEquals } from "@std/assert";
import { cmds } from "@ursamu/mush";
import { validatePool } from "../src/validation.ts";
import { type ICinChar, readChar } from "../src/types.ts";
import { qualitySpent } from "../src/rules.ts";
import { mockU } from "./helpers/mockU.ts";
import "../commands.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

function draft(): ICinChar {
  const c = readChar({ cinematic: null });
  c.type = "hero";
  c.status = "draft";
  c.attrs.strength = 3;
  c.attrs.dexterity = 3;
  c.attrs.constitution = 3;
  c.attrs.intelligence = 3;
  c.attrs.perception = 3;
  c.attrs.willpower = 3;
  return c;
}

function execFor(name: string) {
  const cmd = cmds.find((c) => c.name === name);
  assert(cmd, `command ${name} not registered`);
  return cmd.exec;
}

Deno.test("validatePool — Older Set adds 10 skill points", OPTS, () => {
  const c = draft();
  c.skills["kung-fu"] = 8; // 14 pts
  c.skills["acrobatics"] = 6; // 8 pts — 22 total, over hero 20
  assert(typeof validatePool(c) === "string");
  c.older = true;
  assertEquals(validatePool(c), true);
});

Deno.test("+chargen/older — toggles, draft-only", OPTS, async () => {
  const u = mockU({ args: ["older"] });
  u._me.state.cinematic = draft();
  await execFor("+chargen")(u);
  assertEquals(readChar(u._me.state).older, true);
  assert(u._sent[0].includes("Older Set"));
  const v = mockU({ args: ["older"] });
  v._me.state.cinematic = { ...draft(), older: true };
  await execFor("+chargen")(v);
  assertEquals(readChar(v._me.state).older, false);
  const locked = mockU({ args: ["older"] });
  locked._me.state.cinematic = { ...draft(), status: "approved" };
  await execFor("+chargen")(locked);
  assert(locked._sent[0].includes("locked"));
});

Deno.test("+stat — supernatural template exceeds 6", OPTS, async () => {
  const cheap = draft();
  for (const k of Object.keys(cheap.attrs)) {
    cheap.attrs[k as keyof typeof cheap.attrs] = 1;
  }
  const u = mockU({ args: ["strength", "8"] });
  u._me.state.cinematic = { ...cheap, template: "Vampire" };
  await execFor("+stat")(u);
  assertEquals(readChar(u._me.state).attrs.strength, 8);
  const v = mockU({ args: ["strength", "8"] });
  v._me.state.cinematic = cheap;
  await execFor("+stat")(v);
  assert(v._sent[0].includes("Human maximum"));
  assertEquals(readChar(v._me.state).attrs.strength, 1);
});

Deno.test("+quality — re-levels instead of Already taken", OPTS, async () => {
  // A rating: resources is 2 points per level.
  const u = mockU({ args: ["resources"] });
  u._me.state.cinematic = draft();
  await execFor("+quality")(u);
  assert(u._sent[0].includes("added"));
  const v = mockU({ args: ["resources=3"] });
  v._me.state.cinematic = readChar(u._me.state);
  await execFor("+quality")(v);
  assert(v._sent[0].includes("re-leveled"));
  assertEquals(
    readChar(v._me.state).qualities.find((e) => e.slug === "resources")?.level,
    3,
  );
});

Deno.test("+quality — a package is bought once", OPTS, async () => {
  const u = mockU({ args: ["athlete"] });
  u._me.state.cinematic = draft();
  await execFor("+quality")(u);
  assert(u._sent[0].includes("added"));
  // The price is flat, and the level is not a rating.
  assert(u._sent[0].includes("4 Quality point"));
  const v = mockU({ args: ["athlete=3"] });
  v._me.state.cinematic = readChar(u._me.state);
  await execFor("+quality")(v);
  assert(v._sent[0].includes("bought once"));
});

Deno.test("+quality — re-level respects max, rolls back", OPTS, async () => {
  const u = mockU({ args: ["hard-to-kill=2"] });
  u._me.state.cinematic = draft();
  await execFor("+quality")(u);
  const v = mockU({ args: ["hard-to-kill=9"] });
  v._me.state.cinematic = readChar(u._me.state);
  await execFor("+quality")(v);
  assert(v._sent[0].includes("max level is 5"));
  assertEquals(
    readChar(v._me.state).qualities.find((e) => e.slug === "hard-to-kill")
      ?.level,
    2,
  );
});

Deno.test(
  "+quality/remove — drops draft traits, keeps pool honest",
  OPTS,
  async () => {
    const u = mockU({ args: ["athlete"] });
    u._me.state.cinematic = draft();
    await execFor("+quality")(u);
    const v = mockU({ args: ["/remove athlete"] });
    v._me.state.cinematic = readChar(u._me.state);
    await execFor("+quality")(v);
    assert(v._sent[0].includes("removed"));
    assertEquals(readChar(v._me.state).qualities.length, 0);
    const w = mockU({ args: ["/remove nosuch"] });
    w._me.state.cinematic = draft();
    await execFor("+quality")(w);
    assert(w._sent[0].includes("Not found"));
  },
);

Deno.test(
  "+quality/remove — refuses template-granted entries",
  OPTS,
  async () => {
    const c = draft();
    c.template = "Vampire";
    c.qualities = [{ slug: "hard-to-kill", level: 2, note: "", granted: true }];
    const u = mockU({ args: ["/remove hard-to-kill"] });
    u._me.state.cinematic = c;
    await execFor("+quality")(u);
    assert(u._sent[0].includes("granted by your template"));
    assertEquals(readChar(u._me.state).qualities.length, 1);
    const v = mockU({ args: ["hard-to-kill=3"] });
    v._me.state.cinematic = c;
    await execFor("+quality")(v);
    // The template's levels are free, but buying more of the same trait is
    // a purchase: the extra level is charged.
    const after = readChar(v._me.state);
    const htk = after.qualities.find((e) => e.slug === "hard-to-kill");
    assertEquals(htk?.level, 3);
    assertEquals(htk?.grantedLevel, 2);
    assertEquals(qualitySpent(after), 1);
  },
);

Deno.test("readChar — preserves granted flags across reloads", OPTS, () => {
  const c = readChar({
    cinematic: {
      qualities: [{ slug: "hard-to-kill", level: 2, note: "", granted: true }],
    },
  });
  assertEquals(c.qualities[0].granted, true);
  assertEquals(validatePool({ ...draft(), qualities: c.qualities }), true);
});

Deno.test("+cg/quality — wizard path re-levels too", OPTS, async () => {
  const u = mockU({ args: ["quality", "resources=2"] });
  u._me.state.cinematic = draft();
  await execFor("+cg")(u);
  const v = mockU({ args: ["quality", "resources=3"] });
  v._me.state.cinematic = readChar(u._me.state);
  await execFor("+cg")(v);
  assert(v._sent.some((m) => m.includes("re-leveled")));
  assertEquals(
    readChar(v._me.state).qualities.find((e) => e.slug === "resources")?.level,
    3,
  );
});
