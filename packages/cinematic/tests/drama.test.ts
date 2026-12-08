/** Drama Point spends and earning (Cinematic Unisystem RPG). */
import { assert, assertEquals } from "@std/assert";
import { cmds } from "@ursamu/mush";
import {
  applyAward,
  dramaBlocked,
  hasBigDamnHero,
  heroLevel,
  xpCostPerDP,
} from "../src/drama.ts";
import { type ICinChar, readChar } from "../src/types.ts";
import { mockPlayer, mockU } from "./helpers/mockU.ts";
import "../commands.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

function fig(): ICinChar {
  const c = readChar({ cinematic: null });
  c.attrs.strength = 3;
  c.attrs.dexterity = 4;
  c.attrs.constitution = 3;
  c.attrs.intelligence = 3;
  c.attrs.willpower = 4;
  c.dramaPoints = 10;
  return c;
}

function execFor(name: string) {
  const cmd = cmds.find((c) => c.name === name);
  assert(cmd, `command ${name} not registered`);
  return cmd.exec;
}

// --- pure helpers ---

Deno.test("xpCostPerDP — White Hats 1:1, Heroes 2:1", OPTS, () => {
  assertEquals(xpCostPerDP({ ...fig(), type: "whitehat" }), 1);
  assertEquals(xpCostPerDP({ ...fig(), type: "hero" }), 2);
  assertEquals(xpCostPerDP({ ...fig(), type: "experienced" }), 2);
});

Deno.test("dramaBlocked — grief gates feats, twists, fury", OPTS, () => {
  const g = { ...fig(), grief: true };
  assert(dramaBlocked(g, "feat")?.includes("Grief-stricken"));
  assert(dramaBlocked(g, "twist")?.includes("Grief-stricken"));
  assert(dramaBlocked(g, "fury")?.includes("Grief-stricken"));
  assertEquals(dramaBlocked(fig(), "feat"), null);
});

Deno.test("applyAward — resurrection debt paid first", OPTS, () => {
  const plain = fig();
  assertEquals(applyAward(plain, 2), { toDebt: 0, toPool: 2 });
  assertEquals(plain.dramaPoints, 12);
  const owed = { ...fig(), dramaDebt: 3 };
  assertEquals(applyAward(owed, 2), { toDebt: 2, toPool: 0 });
  assertEquals(owed.dramaDebt, 1);
  assertEquals(owed.dramaPoints, 10);
  assertEquals(applyAward(owed, 5), { toDebt: 1, toPool: 4 });
  assertEquals(owed.dramaDebt, 0);
});

Deno.test("heroLevel — level 3 is Big Damn Hero", OPTS, () => {
  const c = fig();
  c.qualities = [{ slug: "hero", level: 2, note: "" }];
  assertEquals(heroLevel(c), 2);
  assertEquals(hasBigDamnHero(c), false);
  c.qualities = [{ slug: "hero", level: 3, note: "" }];
  assertEquals(hasBigDamnHero(c), true);
});

// --- command flows ---

Deno.test("+drama/fury — costs 2, sets flag", OPTS, async () => {
  const u = mockU({ args: ["fury"] });
  const c = { ...fig(), dramaPoints: 2 };
  u._me.state.cinematic = c;
  await execFor("+drama")(u);
  const after = readChar(u._me.state);
  assertEquals(after.fury, true);
  assertEquals(after.dramaSpent, 2);
  assert(u._sent[0].includes("Righteous Fury"));
});

Deno.test("+drama/fury — refused when short", OPTS, async () => {
  const u = mockU({ args: ["fury"] });
  u._me.state.cinematic = { ...fig(), dramaPoints: 1 };
  await execFor("+drama")(u);
  assert(u._sent[0].includes("costs 2"));
  assertEquals(readChar(u._me.state).fury, false);
});

Deno.test("+drama/fury — grief blocks", OPTS, async () => {
  const u = mockU({ args: ["fury"] });
  u._me.state.cinematic = { ...fig(), grief: true };
  await execFor("+drama")(u);
  assert(u._sent[0].includes("Grief-stricken"));
});

Deno.test("+drama/calm — clears fury", OPTS, async () => {
  const u = mockU({ args: ["calm"] });
  u._me.state.cinematic = { ...fig(), fury: true };
  await execFor("+drama")(u);
  assertEquals(readChar(u._me.state).fury, false);
  const plain = mockU({ args: ["calm"] });
  plain._me.state.cinematic = fig();
  await execFor("+drama")(plain);
  assert(plain._sent[0].includes("not furious"));
});

Deno.test("+drama/grief self + console other", OPTS, async () => {
  const u = mockU({ args: ["grief", ""] });
  u._me.state.cinematic = fig();
  await execFor("+drama")(u);
  assertEquals(readChar(u._me.state).grief, true);
  const sad = mockPlayer({
    id: "sad1",
    state: { cinematic: { ...fig(), grief: true } },
  });
  const v = mockU({ args: ["console", "Sad"], targetResult: sad });
  v._me.state.cinematic = fig();
  await execFor("+drama")(v);
  const written = v._dbCalls[0][2] as Record<string, unknown>;
  const saved = written["state.cinematic"] as ICinChar;
  assertEquals(saved.grief, false);
  assert(v._sent[0].includes("back from the edge"));
});

Deno.test("+drama/buy — XP rates by tier", OPTS, async () => {
  const w = mockU({ args: ["buy", "2"] });
  w._me.state.cinematic = { ...fig(), type: "whitehat", xpEarned: 3 };
  await execFor("+drama")(w);
  const wc = readChar(w._me.state);
  assertEquals(wc.dramaPoints, 12);
  assertEquals(wc.xpSpent, 2);
  const h = mockU({ args: ["buy", "2"] });
  h._me.state.cinematic = { ...fig(), type: "hero", xpEarned: 3 };
  await execFor("+drama")(h);
  assert(h._sent[0].includes("Need 4 XP"));
  assertEquals(readChar(h._me.state).dramaPoints, 10);
});

Deno.test("+drama/return — full pay and installments", OPTS, async () => {
  const u = mockU({ args: ["return", "now"] });
  u._me.state.cinematic = fig();
  await execFor("+drama")(u);
  const paid = readChar(u._me.state);
  assertEquals(paid.dramaSpent, 10);
  assertEquals(paid.dramaDebt, 0);
  const v = mockU({ args: ["return", "now"] });
  v._me.state.cinematic = { ...fig(), dramaPoints: 3 };
  await execFor("+drama")(v);
  const owed = readChar(v._me.state);
  assertEquals(owed.dramaDebt, 7);
  assert(u._sent[0].includes("Back From the Dead"));
  assert(v._sent[0].includes("installments"));
});

Deno.test("+drama/aid — needs Hero, lands +10", OPTS, async () => {
  const nope = mockU({ args: ["aid", "Riley"], targetResult: mockPlayer() });
  nope._me.state.cinematic = fig();
  await execFor("+drama")(nope);
  assert(nope._sent[0].includes("lack the Hero quality"));
  const tgt = mockPlayer({
    id: "riley1",
    name: "Riley",
    state: { cinematic: fig() },
  });
  const u = mockU({ args: ["aid", "Riley"], targetResult: tgt });
  const c = fig();
  c.qualities = [{ slug: "hero", level: 1, note: "" }];
  u._me.state.cinematic = c;
  await execFor("+drama")(u);
  const written = u._dbCalls[0][2] as Record<string, unknown>;
  assertEquals((written["state.cinematic"] as ICinChar).aidBonus, true);
});

Deno.test("+drama/aid — Big Damn Hero also halves wounds", OPTS, async () => {
  const tgt = mockPlayer({
    id: "riley1",
    name: "Riley",
    state: { cinematic: { ...fig(), damage: 20 } },
  });
  const u = mockU({ args: ["aid", "Riley"], targetResult: tgt });
  const c = fig();
  c.qualities = [{ slug: "hero", level: 3, note: "" }];
  u._me.state.cinematic = c;
  await execFor("+drama")(u);
  const written = u._dbCalls[0][2] as Record<string, unknown>;
  const saved = written["state.cinematic"] as ICinChar;
  assertEquals(saved.damage, 10);
  assert(u._sent[0].includes("halve"));
});

Deno.test("+roll consumes aid, applies grief", OPTS, async () => {
  const u = mockU({ args: ["dexterity"] });
  u._me.state.cinematic = { ...fig(), aidBonus: true };
  await execFor("+roll")(u);
  assertEquals(readChar(u._me.state).aidBonus, false);
  assert(u._sent[0].includes("heroic aid +10"));
  const v = mockU({ args: ["dexterity"] });
  v._me.state.cinematic = { ...fig(), grief: true };
  await execFor("+roll")(v);
  assert(v._sent[0].includes("grief -2"));
});

Deno.test("Death Before Drama — tests point at +drama/okay", OPTS, async () => {
  const u = mockU({ args: [] });
  u._me.state.cinematic = { ...fig(), damage: 34 };
  await execFor("+conscious")(u);
  assert(u._sent[0].includes("+drama/okay"));
  const v = mockU({ args: [] });
  v._me.state.cinematic = { ...fig(), damage: 34, dramaSpent: 10 };
  await execFor("+conscious")(v);
  assert(!v._sent[0].includes("+drama/okay"));
});

Deno.test(
  "+stabilize — open cooperative access, no staff needed",
  OPTS,
  async () => {
    const tgt = mockPlayer({
      id: "riley1",
      name: "Riley",
      state: { cinematic: { ...fig(), damage: 44 } }, // rem -10, dying
    });
    const u = mockU({ args: ["Riley"], targetResult: tgt });
    const c = fig();
    c.skills["doctor"] = 5; // Int 3 + Doctor 5 + d10 >= 9, always succeeds
    u._me.state.cinematic = c;
    await execFor("+stabilize")(u);
    const written = u._dbCalls[0][2] as Record<string, unknown>;
    assertEquals((written["state.cinematic"] as ICinChar).stabilized, true);
    assert(u._sent[0].includes("stable"));
  },
);

Deno.test("+stabilize — refuses the non-dying", OPTS, async () => {
  const tgt = mockPlayer({
    id: "riley1",
    name: "Riley",
    state: { cinematic: fig() },
  });
  const u = mockU({ args: ["Riley"], targetResult: tgt });
  u._me.state.cinematic = fig();
  await execFor("+stabilize")(u);
  assert(u._sent[0].includes("not dying"));
  assertEquals(u._dbCalls.length, 0);
});

Deno.test("+drama/award pays debt first", OPTS, async () => {
  const tgt = mockPlayer({
    id: "riley1",
    name: "Riley",
    state: { cinematic: { ...fig(), dramaDebt: 3 } },
  });
  const u = mockU({ args: ["award", "Riley=5"], targetResult: tgt });
  u._me.flags.add("admin");
  u._me.state.cinematic = fig();
  await execFor("+drama")(u);
  const written = u._dbCalls[0][2] as Record<string, unknown>;
  const saved = written["state.cinematic"] as ICinChar;
  assertEquals(saved.dramaDebt, 0);
  assertEquals(saved.dramaPoints, 12);
  assert(u._sent[0].includes("debt"));
});
