/** Fear + injury math and command flows (Cinematic Unisystem RPG). */
import { assert, assertEquals } from "@std/assert";
import { cmds } from "@ursamu/mush";
import { fearTotal, panicFor } from "../src/fear.ts";
import {
  applyDamage,
  consciousnessMod,
  fallDamage,
  harmPrompts,
  healAmount,
  htkLevels,
  maxLP,
  remainingLP,
  resistancePain,
  survivalBonus,
  survivalPenalty,
  woundPenalty,
} from "../src/injury.ts";
import { type ICinChar, readChar } from "../src/types.ts";
import { mockU } from "./helpers/mockU.ts";
import "../commands.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

/** Str 3 / Con 3 / Will 4, no traits: max 34 LP. */
function fig(): ICinChar {
  const c = readChar({ cinematic: null });
  c.attrs.strength = 3;
  c.attrs.dexterity = 4;
  c.attrs.constitution = 3;
  c.attrs.willpower = 4;
  c.attrs.intelligence = 3;
  return c;
}

function execFor(name: string) {
  const cmd = cmds.find((c) => c.name === name);
  assert(cmd, `command ${name} not registered`);
  return cmd.exec;
}

// --- wound penalties ---

Deno.test("woundPenalty — thresholds", OPTS, () => {
  assertEquals(woundPenalty({ ...fig(), damage: 0 }), 0);
  assertEquals(woundPenalty({ ...fig(), damage: 23 }), 0); // rem 11
  assertEquals(woundPenalty({ ...fig(), damage: 24 }), 2); // rem 10
  assertEquals(woundPenalty({ ...fig(), damage: 29 }), 2); // rem 5
  assertEquals(woundPenalty({ ...fig(), damage: 30 }), 4); // rem 4
  assertEquals(woundPenalty({ ...fig(), damage: 40 }), 4); // rem -6
});

Deno.test("woundPenalty — Resistance (Pain) eases, floors at 0", OPTS, () => {
  const c = fig();
  c.damage = 24; // rem 10, base -2
  c.qualities = [{ slug: "resistance", level: 1, note: "Pain" }];
  assertEquals(resistancePain(c), 1);
  assertEquals(woundPenalty(c), 1);
  c.qualities = [{ slug: "resistance", level: 5, note: "pain" }];
  assertEquals(woundPenalty(c), 0);
});

Deno.test("resistancePain — qualifier-gated", OPTS, () => {
  const c = fig();
  c.qualities = [{ slug: "resistance", level: 2, note: "Poison" }];
  assertEquals(resistancePain(c), 0);
  c.qualities.push({ slug: "resistance", level: 1, note: "Pain" });
  assertEquals(resistancePain(c), 1);
});

// --- consciousness ---

Deno.test("consciousnessMod — -1 per negative LP + Resistance", OPTS, () => {
  const c = { ...fig(), damage: 38 }; // rem -4
  assertEquals(remainingLP(c), -4);
  assertEquals(consciousnessMod(c), -4);
  c.qualities = [{ slug: "resistance", level: 2, note: "Pain" }];
  assertEquals(consciousnessMod(c), -2);
  assertEquals(consciousnessMod(fig()), 0);
});

// --- survival ---

Deno.test("survivalPenalty — -1 per 10 below zero, toward zero", OPTS, () => {
  assertEquals(survivalPenalty({ ...fig(), damage: 43 }), 0); // rem -9
  assertEquals(survivalPenalty({ ...fig(), damage: 44 }), -1); // rem -10
  assertEquals(survivalPenalty({ ...fig(), damage: 53 }), -1); // rem -19
  assertEquals(survivalPenalty({ ...fig(), damage: 54 }), -2); // rem -20
  assertEquals(survivalPenalty({ ...fig(), damage: 66 }), -3); // rem -32
});

Deno.test("survivalBonus — Hard to Kill +1/level; maxLP +3/level", OPTS, () => {
  const c = fig();
  c.qualities = [{ slug: "hard-to-kill", level: 2, note: "" }];
  assertEquals(htkLevels(c), 2);
  assertEquals(survivalBonus(c), 2);
  assertEquals(maxLP(c), 40); // 34 + 6
});

// --- healing ---

Deno.test("healAmount — rates and cap", OPTS, () => {
  const c = { ...fig(), damage: 10 };
  assertEquals(healAmount(c, 3, "none"), 3);
  assertEquals(healAmount(c, 2, "medical"), 6); // Con 3 x 2 days
  assertEquals(healAmount(c, 4, "supernatural"), 10); // capped by damage
  assertEquals(healAmount(c, 0, "none"), 0);
  assertEquals(healAmount({ ...fig(), damage: 0 }, 5, "medical"), 0);
});

// --- falls ---

Deno.test("fallDamage — examples and cap", OPTS, () => {
  assertEquals(fallDamage(3, 4), 0); // textbook no-damage fall
  assertEquals(fallDamage(6, 4), 6); // textbook six-point fall
  assertEquals(fallDamage(6, 0), 18);
  assertEquals(fallDamage(1, 0), 0);
  assertEquals(fallDamage(60, 0), 150); // 50-yard topping
  assertEquals(fallDamage(100, 40), 150);
});

// --- fear ---

Deno.test("fearTotal — doubled Will, horror variant, bonuses", OPTS, () => {
  assertEquals(fearTotal(5, 4), 13);
  assertEquals(fearTotal(5, 4, { horror: true }), 9);
  assertEquals(fearTotal(5, 4, { fastReaction: true }), 14);
  assertEquals(fearTotal(5, 4, { extra: -3 }), 10);
  assertEquals(fearTotal(5, 4, { nervesBonus: 4 }), 17);
});

Deno.test("panicFor — table bands", OPTS, () => {
  assertEquals(panicFor(9), null);
  assertEquals(panicFor(12), null);
  assertEquals(panicFor(8)?.key, "startled");
  assertEquals(panicFor(7)?.key, "startled");
  assertEquals(panicFor(6)?.key, "freak-out");
  assertEquals(panicFor(5)?.key, "freak-out");
  assertEquals(panicFor(4)?.key, "run-away");
  assertEquals(panicFor(3)?.key, "run-away");
  assertEquals(panicFor(2)?.key, "total-terror");
  assertEquals(panicFor(-5)?.key, "total-terror");
});

// --- applyDamage / prompts ---

Deno.test("applyDamage — clamps, clears stabilized on recovery", OPTS, () => {
  const c = { ...fig(), damage: 40, stabilized: true }; // rem -6
  const r = applyDamage(c, -40);
  assertEquals(c.damage, 0);
  assertEquals(r.rem, 34);
  assertEquals(c.stabilized, false);
  const over = applyDamage({ ...fig() }, 999);
  assertEquals(over.rem, 34 - (34 + 50));
});

Deno.test("harmPrompts — healthy, wounded, unconscious, dying", OPTS, () => {
  const ok = fig();
  assertEquals(harmPrompts(ok, applyDamage(ok, 5)), []);
  const hurt = { ...fig(), damage: 0 };
  const r1 = applyDamage(hurt, 24);
  const p1 = harmPrompts(hurt, r1);
  assert(p1.some((s) => s.includes("Wound penalty -2")));
  assert(!p1.some((s) => s.includes("+conscious")));
  const out = { ...fig(), damage: 0 };
  const r2 = applyDamage(out, 34);
  assert(harmPrompts(out, r2).some((s) => s.includes("+conscious")));
  const dying = { ...fig(), damage: 0 };
  const r3 = applyDamage(dying, 50);
  assert(harmPrompts(dying, r3).some((s) => s.includes("+survival")));
  dying.stabilized = true;
  assert(
    !harmPrompts(dying, r3).some((s) => s.includes("+survival")),
    "stabilized suppresses test prompts",
  );
});

// --- command flows (deterministic paths) ---

Deno.test("+fear Nerves of Steel — immune, no roll", OPTS, async () => {
  const u = mockU({ args: [] });
  const c = fig();
  c.qualities = [{ slug: "nerves-of-steel", level: 1, note: "" }];
  u._me.state.cinematic = c;
  await execFor("+fear")(u);
  assert(u._sent[0].includes("Nerves of Steel"));
});

Deno.test("+fear bad switch — usage", OPTS, async () => {
  const u = mockU({ args: ["bogus"] });
  u._me.state.cinematic = fig();
  await execFor("+fear")(u);
  assert(u._sent[0].includes("Usage"));
});

Deno.test("+conscious healthy — no test", OPTS, async () => {
  const u = mockU({ args: [] });
  u._me.state.cinematic = fig();
  await execFor("+conscious")(u);
  assert(u._sent[0].includes("conscious"));
});

Deno.test("+survival healthy — no test", OPTS, async () => {
  const u = mockU({ args: [] });
  u._me.state.cinematic = fig();
  await execFor("+survival")(u);
  assert(u._sent[0].includes("not dying"));
});

Deno.test("+damage crossing zero prompts +conscious", OPTS, async () => {
  const u = mockU({ args: ["34"] });
  u._me.state.cinematic = fig();
  await execFor("+damage")(u);
  assert(u._sent[0].includes("/ 34"));
  assert(u._sent[0].includes("+conscious"));
});

Deno.test("+heal usage and full-HP paths", OPTS, async () => {
  const bad = mockU({ args: ["bogus", "3"] });
  bad._me.state.cinematic = { ...fig(), damage: 5 };
  await execFor("+heal")(bad);
  assert(bad._sent[0].includes("Usage"));
  const full = mockU({ args: ["", "3"] });
  full._me.state.cinematic = fig();
  await execFor("+heal")(full);
  assert(full._sent[0].includes("full Life Points"));
});

Deno.test("+heal recovers at unaided rate", OPTS, async () => {
  const u = mockU({ args: ["", "3"] });
  u._me.state.cinematic = { ...fig(), damage: 10 };
  await execFor("+heal")(u);
  assertEquals(readChar(u._me.state).damage, 7);
  assert(u._sent[0].includes("recovered"));
});

Deno.test("+fall short fall — no damage, no roll", OPTS, async () => {
  const u = mockU({ args: ["1"] });
  u._me.state.cinematic = fig();
  await execFor("+fall")(u);
  assertEquals(readChar(u._me.state).damage, 0);
  assert(u._sent[0].includes("No damage"));
});
