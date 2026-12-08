/** Combat depth: initiative, multi-actions, gangs, range, breaking,
 * autofire, stances, Fire damage, vamp bullet-halving. */
import { assert, assertEquals } from "@std/assert";
import { cmds } from "@ursamu/mush";
import {
  autofire,
  bestCombatSkill,
  doorResult,
  DOORS,
  gangBonus,
  initiativeBonus,
  maxActions,
  multiSteps,
  rangePenalty,
  volleySteps,
  WALLS,
} from "../src/combat.ts";
import { resolveDamage, TYPE_MULT } from "../src/damage.ts";
import { type ICinChar, readChar } from "../src/types.ts";
import { mockU } from "./helpers/mockU.ts";
import "../commands.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

function fighter(): ICinChar {
  const c = readChar({ cinematic: null });
  c.attrs.strength = 3;
  c.attrs.dexterity = 4;
  c.attrs.constitution = 3;
  c.attrs.willpower = 3;
  c.skills["kung-fu"] = 3;
  c.skills["gun-fu"] = 2;
  return c;
}

function execFor(name: string) {
  const cmd = cmds.find((c) => c.name === name);
  assert(cmd, `command ${name} not registered`);
  return cmd.exec;
}

// --- pure engine ---

Deno.test("maxActions — Dex table", OPTS, () => {
  assertEquals(maxActions(4), 2);
  assertEquals(maxActions(5), 3);
  assertEquals(maxActions(6), 3);
  assertEquals(maxActions(7), 4);
  assertEquals(maxActions(9), 5);
  assertEquals(maxActions(11), 6);
  assertEquals(maxActions(13), 7);
});

Deno.test("multiSteps / volleySteps — cumulative penalties", OPTS, () => {
  assertEquals(multiSteps(20, 3), [20, 18, 16]);
  assertEquals(multiSteps(20, 1), [20]);
  assertEquals(volleySteps(20, 3), [20, 19, 18]);
});

Deno.test("gangBonus — +1 per attacker, max 4, solo zero", OPTS, () => {
  assertEquals(gangBonus(1), 0);
  assertEquals(gangBonus(2), 2);
  assertEquals(gangBonus(3), 3);
  assertEquals(gangBonus(9), 4);
});

Deno.test("rangePenalty — short/medium/long", OPTS, () => {
  assertEquals(rangePenalty("short"), 0);
  assertEquals(rangePenalty("medium"), -1);
  assertEquals(rangePenalty("long"), -3);
  assertEquals(rangePenalty("bogus"), null);
});

Deno.test("doorResult — ignored SLs and breach", OPTS, () => {
  const vault = DOORS.find((d) => d.slug === "vault")!;
  assertEquals(doorResult(5, vault), { effective: 0, breached: false });
  assertEquals(doorResult(11, vault), { effective: 6, breached: false });
  assertEquals(doorResult(13, vault), { effective: 8, breached: true });
  assertEquals(WALLS.find((w) => w.slug === "brick"), {
    slug: "brick",
    name: "Brick Wall",
    av: 6,
    capacity: 40,
  });
});

Deno.test(
  "autofire — SL hits, armor per bullet, Bullet x2, no SL bonus",
  OPTS,
  () => {
    assertEquals(autofire(4, 10, 12, 5), { hits: 4, total: 56 });
    assertEquals(autofire(0, 10, 12, 0), { hits: 0, total: 0 });
    assertEquals(autofire(20, 6, 12, 0), { hits: 6, total: 144 });
  },
);

Deno.test("initiativeBonus — Dex, +5 Fast Reaction", OPTS, () => {
  assertEquals(initiativeBonus(fighter()), 4);
  const frt = fighter();
  frt.qualities = [{ slug: "fast-reaction-time", level: 1, note: "" }];
  assertEquals(initiativeBonus(frt), 9);
});

Deno.test("bestCombatSkill — highest of KF/GM/GF", OPTS, () => {
  assertEquals(bestCombatSkill(fighter()), { slug: "kung-fu", level: 3 });
});

Deno.test("damage — Fire x1, vampires halve Bullets", OPTS, () => {
  assertEquals(TYPE_MULT["Fire"], 1);
  const mortal = resolveDamage({
    weapon: "pistol",
    strength: 3,
    successLevels: 2,
  });
  const vamp = resolveDamage({
    weapon: "pistol",
    strength: 3,
    successLevels: 2,
    bulletDivisor: 5,
  });
  // Vampires take one-fifth bullet damage, rounded down, minimum one
  // (base rules). The type multiplier is not applied on top.
  assertEquals(vamp.final, Math.max(1, Math.floor(mortal.afterArmor / 5)));
  assertEquals(vamp.multiplier, 1);
  const blade = resolveDamage({
    weapon: "knife",
    strength: 3,
    successLevels: 2,
    bulletDivisor: 5,
  });
  const plain = resolveDamage({
    weapon: "knife",
    strength: 3,
    successLevels: 2,
  });
  assertEquals(blade.final, plain.final);
});

// --- command flows (deterministic paths) ---

Deno.test("+init — rolls Dex initiative", OPTS, async () => {
  const u = mockU({ args: [] });
  u._me.state.cinematic = fighter();
  await execFor("+init")(u);
  assert(u._sent[0].includes("initiative"));
  assert(u._sent[0].includes("+ Dex 4"));
});

Deno.test("+multi — Dex cap enforced", OPTS, async () => {
  const u = mockU({ args: ["5"] });
  const slow = fighter();
  slow.attrs.dexterity = 3;
  u._me.state.cinematic = slow;
  await execFor("+multi")(u);
  assert(u._sent[0].includes("allows 2 actions"));
  const v = mockU({ args: ["0"] });
  v._me.state.cinematic = fighter();
  await execFor("+multi")(v);
  assert(v._sent[0].includes("Usage"));
});

Deno.test("+multi — stepped totals shown", OPTS, async () => {
  const u = mockU({ args: ["3"] });
  const quick = fighter();
  quick.attrs.dexterity = 7;
  u._me.state.cinematic = quick;
  await execFor("+multi")(u);
  assert(u._sent[0].includes("(-2)"));
  assert(u._sent[0].includes("(-4)"));
  assert(u._sent[0].includes("Stop when one is defended"));
});

Deno.test("+volley — stepped shots", OPTS, async () => {
  const u = mockU({ args: ["3"] });
  u._me.state.cinematic = fighter();
  await execFor("+volley")(u);
  assert(u._sent[0].includes("(-1)"));
  assert(u._sent[0].includes("(-2)"));
});

Deno.test("+gang — solo none, trio +3", OPTS, async () => {
  const u = mockU({ args: ["1"] });
  u._me.state.cinematic = fighter();
  await execFor("+gang")(u);
  assert(u._sent[0].includes("no bonus"));
  const v = mockU({ args: ["3"] });
  v._me.state.cinematic = fighter();
  await execFor("+gang")(v);
  assert(v._sent[0].includes("+3"));
});

Deno.test("+range — bands and usage", OPTS, async () => {
  const u = mockU({ args: ["medium"] });
  u._me.state.cinematic = fighter();
  await execFor("+range")(u);
  assert(u._sent[0].includes("-1"));
  const v = mockU({ args: ["bogus"] });
  v._me.state.cinematic = fighter();
  await execFor("+range")(v);
  assert(v._sent[0].includes("Usage"));
});

Deno.test(
  "+break — doors roll, walls report, unknown lists",
  OPTS,
  async () => {
    const u = mockU({ args: ["vault"] });
    u._me.state.cinematic = fighter();
    await execFor("+break")(u);
    assert(u._sent[0].includes("Reinforced Metal Door"));
    const v = mockU({ args: ["brick"] });
    v._me.state.cinematic = fighter();
    await execFor("+break")(v);
    const plain = v._sent[0].replace(/%c[a-z]/gi, "").replace(/%[cn]/g, "");
    assert(plain.includes("Brick Wall"));
    assert(plain.includes("AV 6"));
    assert(plain.includes("no type multipliers"));
    const w = mockU({ args: ["bogus"] });
    w._me.state.cinematic = fighter();
    await execFor("+break")(w);
    assert(w._sent[0].includes("Break what?"));
  },
);

Deno.test("+autofire — validation first", OPTS, async () => {
  const u = mockU({ args: ["0", "12"] });
  u._me.state.cinematic = fighter();
  await execFor("+autofire")(u);
  assert(u._sent[0].includes("Usage"));
});

Deno.test("+stance — set, show, clear, usage", OPTS, async () => {
  const u = mockU({ args: ["fulldef"] });
  u._me.state.cinematic = fighter();
  await execFor("+stance")(u);
  assertEquals(readChar(u._me.state).stance, "fulldef");
  assert(u._sent[0].includes("Full Defense"));
  const v = mockU({ args: [] });
  v._me.state.cinematic = readChar(u._me.state);
  await execFor("+stance")(v);
  assert(v._sent[0].includes("Full Defense"));
  const w = mockU({ args: ["up"] });
  w._me.state.cinematic = readChar(u._me.state);
  await execFor("+stance")(w);
  assertEquals(readChar(w._me.state).stance, "");
  const bad = mockU({ args: ["bogus"] });
  bad._me.state.cinematic = fighter();
  await execFor("+stance")(bad);
  assert(bad._sent[0].includes("Usage"));
});
