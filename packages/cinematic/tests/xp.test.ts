/** XP improvement spends (Cinematic Unisystem RPG). */
import { assert, assertEquals } from "@std/assert";
import { cmds } from "@ursamu/mush";
import {
  attrImproveCost,
  checkAttrRaise,
  skillImproveCost,
  xpAvailable,
} from "../src/xp.ts";
import { type ICinChar, readChar } from "../src/types.ts";
import { mockPlayer, mockU } from "./helpers/mockU.ts";
import "../commands.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

function veteran(): ICinChar {
  const c = readChar({ cinematic: null });
  c.type = "hero";
  c.status = "approved";
  c.attrs.strength = 2;
  c.attrs.dexterity = 2;
  c.attrs.constitution = 2;
  c.attrs.intelligence = 2;
  c.attrs.perception = 2;
  c.attrs.willpower = 2;
  c.skills["kung-fu"] = 2;
  c.xpEarned = 40;
  return c;
}

function execFor(name: string) {
  const cmd = cmds.find((c) => c.name === name);
  assert(cmd, `command ${name} not registered`);
  return cmd.exec;
}

// --- cost engine ---

Deno.test("attrImproveCost — 5x new, min 15", OPTS, () => {
  assertEquals(attrImproveCost(2), 15);
  assertEquals(attrImproveCost(3), 15);
  assertEquals(attrImproveCost(4), 20);
  assertEquals(attrImproveCost(6), 30);
  assertEquals(attrImproveCost(7), 35);
  assertEquals(attrImproveCost(12), 60);
});

Deno.test("skillImproveCost — 2x new, 5 for new skills", OPTS, () => {
  assertEquals(skillImproveCost(0), 5);
  assertEquals(skillImproveCost(1), 4);
  assertEquals(skillImproveCost(3), 8);
  assertEquals(skillImproveCost(5), 12);
  assertEquals(skillImproveCost(10), 22);
});

Deno.test(
  "checkAttrRaise — mortal +1, teenager +2, supernat to 12",
  OPTS,
  () => {
    const m = veteran();
    assertEquals(checkAttrRaise(m, "strength"), { cost: 15 });
    const used = { ...veteran(), attrRaises: { strength: 1 } };
    assert(
      (checkAttrRaise(used, "strength").error ?? "").includes("one level"),
    );
    const teen = {
      ...veteran(),
      attrRaises: { strength: 1 },
      drawbacks: [{ slug: "teenager", level: 1, note: "" }],
    };
    assertEquals(checkAttrRaise(teen, "strength"), { cost: 15 });
    const grown = { ...teen, attrRaises: { strength: 2 } };
    assert((checkAttrRaise(grown, "strength").error ?? "").includes("+2"));
    const peak = { ...veteran(), attrs: { ...veteran().attrs, strength: 6 } };
    assert(
      (checkAttrRaise(peak, "strength").error ?? "").includes("Human maximum"),
    );
    const vamp = { ...veteran(), template: "Vampire" };
    assertEquals(checkAttrRaise(vamp, "strength"), { cost: 15 });
    const apex = {
      ...vamp,
      attrs: { ...veteran().attrs, strength: 12 },
    };
    assert(
      (checkAttrRaise(apex, "strength").error ?? "").includes("cap at 12"),
    );
  },
);

// --- command flows ---

Deno.test("+xp award — legacy form still works", OPTS, async () => {
  const tgt = mockPlayer({ id: "r1", name: "Riley", state: {} });
  const u = mockU({ args: ["", "Riley=5"], targetResult: tgt });
  u._me.flags.add("admin");
  u._me.state.cinematic = veteran();
  await execFor("+xp")(u);
  const written = u._dbCalls[0][2] as Record<string, unknown>;
  assertEquals((written["state.cinematic"] as ICinChar).xpEarned, 5);
  const denied = mockU({ args: ["", "Riley=5"], targetResult: tgt });
  denied._me.state.cinematic = veteran();
  await execFor("+xp")(denied);
  assert(denied._sent[0].includes("Permission denied"));
});

Deno.test("+xp/spend — drafts use point-buy, not XP", OPTS, async () => {
  const u = mockU({ args: ["spend", "attr strength"] });
  u._me.state.cinematic = { ...veteran(), status: "draft" };
  await execFor("+xp")(u);
  assert(u._sent[0].includes("approved"));
});

Deno.test("+xp/spend attr — raise once, then capped", OPTS, async () => {
  const u = mockU({ args: ["spend", "attr strength"] });
  u._me.state.cinematic = veteran();
  await execFor("+xp")(u);
  const c = readChar(u._me.state);
  assertEquals(c.attrs.strength, 3);
  assertEquals(c.xpSpent, 15);
  assertEquals(c.attrRaises.strength, 1);
  const v = mockU({ args: ["spend", "attr strength"] });
  v._me.state.cinematic = c;
  await execFor("+xp")(v);
  assert(v._sent[0].includes("one level"));
  assertEquals(readChar(v._me.state).xpSpent, 15);
});

Deno.test("+xp/spend skill — raise and new-skill pricing", OPTS, async () => {
  const u = mockU({ args: ["spend", "skill kung-fu"] });
  u._me.state.cinematic = veteran();
  await execFor("+xp")(u);
  assertEquals(readChar(u._me.state).skills["kung-fu"], 3);
  assertEquals(readChar(u._me.state).xpSpent, 6);
  const v = mockU({ args: ["spend", "skill acrobatics"] });
  v._me.state.cinematic = veteran();
  await execFor("+xp")(v);
  assertEquals(readChar(v._me.state).skills["acrobatics"], 1);
  assertEquals(readChar(v._me.state).xpSpent, 5);
});

Deno.test("+xp/spend skill — languages need a Director", OPTS, async () => {
  const u = mockU({ args: ["spend", "skill languages"] });
  u._me.state.cinematic = veteran();
  await execFor("+xp")(u);
  assert(u._sent[0].includes("month of intensive study"));
  assertEquals(readChar(u._me.state).xpSpent, 0);
});

Deno.test("+xp/spend quality — face cost, max gated", OPTS, async () => {
  const u = mockU({ args: ["spend", "quality fast-reaction-time"] });
  u._me.state.cinematic = veteran();
  await execFor("+xp")(u);
  assertEquals(readChar(u._me.state).xpSpent, 2);
  const v = mockU({ args: ["spend", "quality hard-to-kill=9"] });
  v._me.state.cinematic = veteran();
  await execFor("+xp")(v);
  assert(v._sent[0].includes("max level is 5"));
  const w = mockU({ args: ["spend", "quality hard-to-kill=2"] });
  w._me.state.cinematic = veteran();
  await execFor("+xp")(w);
  const wc = readChar(w._me.state);
  assertEquals(wc.xpSpent, 2);
  assertEquals(wc.qualities.find((e) => e.slug === "hard-to-kill")?.level, 2);
});

Deno.test(
  "+xp/spend drawback — buyoff removes at face cost",
  OPTS,
  async () => {
    const c = veteran();
    c.drawbacks = [{ slug: "clown", level: 1, note: "" }];
    const u = mockU({ args: ["spend", "drawback clown"] });
    u._me.state.cinematic = c;
    await execFor("+xp")(u);
    const after = readChar(u._me.state);
    assertEquals(after.drawbacks.length, 0);
    assertEquals(after.xpSpent, 1);
    assert(u._sent[0].includes("bought off"));
  },
);

Deno.test("+xp/spend — insufficient XP refuses cleanly", OPTS, async () => {
  const u = mockU({ args: ["spend", "attr strength"] });
  u._me.state.cinematic = { ...veteran(), xpEarned: 5 };
  await execFor("+xp")(u);
  assert(u._sent[0].includes("Need 15 XP"));
  assertEquals(readChar(u._me.state).attrs.strength, 2);
});

Deno.test("+xp/spend — staff form and permission", OPTS, async () => {
  const tgt = mockPlayer({
    id: "r1",
    name: "Riley",
    state: { cinematic: veteran() },
  });
  const u = mockU({
    args: ["spend", "Riley=skill kung-fu"],
    targetResult: tgt,
  });
  u._me.flags.add("admin");
  u._me.state.cinematic = veteran();
  await execFor("+xp")(u);
  const written = u._dbCalls[0][2] as Record<string, unknown>;
  assertEquals((written["state.cinematic"] as ICinChar).skills["kung-fu"], 3);
  const denied = mockU({
    args: ["spend", "Riley=skill kung-fu"],
    targetResult: tgt,
  });
  denied._me.state.cinematic = veteran();
  await execFor("+xp")(denied);
  assert(denied._sent[0].includes("Permission denied"));
});

Deno.test("xpAvailable — earned minus spent", OPTS, () => {
  assertEquals(xpAvailable({ ...veteran(), xpSpent: 7 }), 33);
});
