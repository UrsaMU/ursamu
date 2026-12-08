/** Chapter 7 and 8 open questions, resolved against game fact. */
import { assert, assertEquals, assertStringIncludes } from "@std/assert";

import {
  markBenefits,
  masterBondLevel,
  reserveAvailable,
  servantMark,
} from "../src/bonds.ts";
import { bloodSenseBonus, mindProtected, senseBonus } from "../src/vampire.ts";
import { aspectBonus } from "../src/sensing.ts";
import { passiveFamily, resolvePassive, resolveSense } from "../src/sensing.ts";
import { blankChar, type ICinChar } from "../src/types.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

function hero(): ICinChar {
  const c = blankChar();
  c.type = "hero";
  c.name = "Riley";
  c.attrs.strength = 3;
  c.attrs.dexterity = 3;
  c.attrs.constitution = 3;
  c.attrs.intelligence = 1;
  c.attrs.perception = 4;
  c.attrs.willpower = 4;
  c.skills["notice"] = 4;
  c.qualities.push({ slug: "vampire", level: 1, note: "" });
  c.template = "Vampire";
  c.mask = { active: false, aspects: [], impression: "" };
  return c;
}

Deno.test(
  "the master's sheet pays the mark, the servant benefits",
  OPTS,
  () => {
    const master = hero();
    master.qualities.push({ slug: "human-servant-bond", level: 2, note: "" });
    assertEquals(masterBondLevel(master), 2);
    const servant = hero();
    servant.servantMark = 2;
    assertEquals(servantMark(servant), 2);
    const mark = markBenefits(servant);
    assertEquals(mark.fearBonus, 1);
    assertEquals(mark.constitution, 0);
    assertEquals(mark.healing, 0);
    assertEquals(mark.ageless, false);
    servant.servantMark = 4;
    const fourth = markBenefits(servant);
    assertEquals(fourth.constitution, 1);
    assertEquals(fourth.healing, 1);
    assertEquals(fourth.ageless, true);
  },
);

Deno.test("the shared reserve is half the combined willpower", OPTS, () => {
  const c = hero();
  c.attrs.willpower = 6;
  assertEquals(reserveAvailable(c), 3);
  c.reserveSpent = 2;
  assertEquals(reserveAvailable(c), 1);
});

Deno.test("passive sensing is a static score with no die", OPTS, () => {
  const s = hero();
  const t = hero();
  // Perception 4 doubled = 8; Perception 4 + Notice 4 = 8.
  const r = resolvePassive(s, { target: t });
  assertEquals(r.score, 8);
  // An unmasked vampire is noticed, and the broad nature only.
  assertEquals(r.noticed, true);
  assertStringIncludes(r.message, "vampiric");
  assertEquals(passiveFamily(t), "vampiric");
});

Deno.test("a masked being needs a keen observer", OPTS, () => {
  const s = hero();
  const t = hero();
  t.qualities.push({ slug: "mask", level: 2, note: "" });
  t.mask = { active: true, aspects: [], impression: "" };
  assertEquals(resolvePassive(s, { target: t }).noticed, false);
  const keen = hero();
  keen.attrs.perception = 5;
  assertEquals(resolvePassive(keen, { target: t }).noticed, true);
});

Deno.test("iron mind closes the mind against insight", OPTS, () => {
  const s = hero();
  s.qualities.push({ slug: "insight", level: 1, note: "" });
  const t = hero();
  t.qualities.push({ slug: "iron-mind", level: 1, note: "" });
  assertEquals(mindProtected(t), true);
  const r = resolveSense(s, t, 10, 0, { senseSlug: "insight" });
  assertStringIncludes(r.message, "mind is closed");
  // Without Iron Mind the same read gives the signature.
  const open = hero();
  const r2 = resolveSense(s, open, 10, 0, { senseSlug: "insight" });
  assertStringIncludes(r2.message, "Vampire");
});

Deno.test("iron mind does not block senses that read power", OPTS, () => {
  const s = hero();
  s.qualities.push({ slug: "the-sight", level: 1, note: "" });
  const t = hero();
  t.qualities.push({ slug: "iron-mind", level: 1, note: "" });
  const r = resolveSense(s, t, 10, 0, { senseSlug: "the-sight" });
  assertStringIncludes(r.message, "Vampire");
});

Deno.test("mask suppresses, false mask asserts", OPTS, () => {
  const s = hero();
  const t = hero();
  t.qualities.push({ slug: "mask", level: 2, note: "" });
  t.qualities.push({ slug: "false-mask", level: 1, note: "" });
  t.mask = {
    active: true,
    aspects: [],
    impression: "an ordinary young vampire",
    falseImpression: "a mundane occult practitioner",
  };
  // A defensive win reports the fabrication, not the real nature.
  const r = resolveSense(s, t, 1, 10);
  assertStringIncludes(r.message, "mundane occult practitioner");
  assert(!r.message.includes("Vampire"));
});

Deno.test("quiet beast needs no purchased mask", OPTS, () => {
  const c = hero();
  c.qualities.push({ slug: "alpha-i", level: 1, note: "" });
  c.qualities.push({ slug: "quiet-beast", level: 1, note: "" });
  assertEquals(c.qualities.some((q) => q.slug === "mask"), false);
  // Its bonus is scoped to identifying Alpha status.
  assertEquals(aspectBonus(c, "alpha"), 2);
  assertEquals(aspectBonus(c, "master"), 0);
  assertEquals(aspectBonus(c, "nature"), 0);
});

Deno.test("veil the master needs mask 1, quiet beast does not", OPTS, () => {
  const c = hero();
  c.qualities.push({ slug: "master-vampire", level: 1, note: "" });
  c.qualities.push({ slug: "veil-the-master", level: 1, note: "" });
  assertEquals(aspectBonus(c, "master"), 2);
  // The bonuses do not sum: each aspect takes the best, not the sum.
  c.qualities.push({ slug: "quiet-beast", level: 1, note: "" });
  assertEquals(aspectBonus(c, "master"), 2);
  assertEquals(aspectBonus(c, "alpha"), 2);
});

Deno.test("the vampire package grants the blood-smell bonus", OPTS, () => {
  const c = hero();
  assertEquals(senseBonus(c), 2);
  assertEquals(bloodSenseBonus(c), 4);
});
