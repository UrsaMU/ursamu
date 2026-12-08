/** Chapter 8 power sensing engine (Anita Blake supplement). */
import { assert, assertEquals, assertStringIncludes } from "@std/assert";

import {
  aspectBonus,
  ASPECTS,
  maskedAspects,
  maskVerdict,
  powerDescriptor,
  powerUse,
  resolvePassive,
  resolveSense,
  signatureLabels,
} from "../src/sensing.ts";
import { blankChar, type ICinChar } from "../src/types.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

function sensor(): ICinChar {
  const c = blankChar();
  c.type = "hero";
  c.attrs.perception = 4;
  c.attrs.willpower = 3;
  c.skills["notice"] = 4;
  c.qualities.push({ slug: "the-sight", level: 1, note: "" });
  return c;
}

function target(): ICinChar {
  const c = blankChar();
  c.type = "hero";
  c.attrs.willpower = 4;
  c.qualities.push({ slug: "vampire", level: 1, note: "" });
  c.qualities.push({ slug: "master-vampire", level: 1, note: "" });
  c.mask = { active: false, aspects: [], impression: "" };
  return c;
}

Deno.test("unmasked reveal is graded by success levels", OPTS, () => {
  const s = sensor();
  const t = target();
  // 4 + 4 + 1 = 9 -> one Success Level: influence present only.
  const low = resolveSense(s, t, 1, 0);
  assertEquals(low.sl, 1);
  assert(!low.message.includes("Vampire"));
  assertStringIncludes(low.message, "Something supernatural is present");
  // 4 + 4 + 9 = 17 -> five Success Levels: the full signature.
  const high = resolveSense(s, t, 9, 0);
  assertEquals(high.sl, 5);
  assertStringIncludes(high.message, "Vampire");
});

Deno.test("mid bands name the family, not the traits", OPTS, () => {
  const s = sensor();
  const t = target();
  // 4 + 4 + 5 = 13 -> three Success Levels: a specific family.
  const r = resolveSense(s, t, 5, 0);
  assertEquals(r.sl, 3);
  assertStringIncludes(r.message, "vampiric");
  assert(!r.message.includes("Master Vampire"));
});

Deno.test("masked aspects actually suppress the signature", OPTS, () => {
  const s = sensor();
  const t = target();
  t.qualities.push({ slug: "mask", level: 3, note: "" });
  t.mask = { active: true, aspects: ["master"], impression: "" };
  assertEquals(maskedAspects(t), ["master"]);
  // Sensor 4+4+10=18 vs target 4+3+8=15 -> a narrow full win. The
  // masked aspect still holds: only a stronger victory sees through it.
  const r = resolveSense(s, t, 10, 8);
  assertEquals(r.verdict, "full");
  assert(!r.signatures.includes("Master Vampire"));
  assert(r.signatures.includes("Vampire"));
});

Deno.test("masking nature hides the family label", OPTS, () => {
  const s = sensor();
  const t = target();
  t.qualities.push({ slug: "mask", level: 3, note: "" });
  t.mask = { active: true, aspects: ["nature"], impression: "" };
  const r = resolveSense(s, t, 10, 8);
  assertEquals(r.verdict, "full");
  assertStringIncludes(r.message, "something supernatural");
  assert(!r.message.includes("Vampire"));
});

Deno.test("mask level sets the permitted impression", OPTS, () => {
  const s = sensor();
  for (
    const [level, expect] of [
      [1, "cannot say what"],
      [2, "barely supernatural"],
      [3, "unremarkable"],
    ] as const
  ) {
    const t = target();
    t.qualities.push({ slug: "mask", level, note: "" });
    t.mask = { active: true, aspects: [], impression: "" };
    const r = resolveSense(s, t, 1, 10);
    assertEquals(r.verdict, "surface");
    assertStringIncludes(r.message, expect);
  }
});

Deno.test("the masked target wins ties", OPTS, () => {
  assertEquals(maskVerdict(16, 16), "surface");
  assertEquals(maskVerdict(17, 16), "partial");
  assertEquals(maskVerdict(19, 16), "full");
});

Deno.test("range bands penalise the sensor", OPTS, () => {
  const s = sensor();
  const t = target();
  const near = resolveSense(s, t, 8, 0);
  const far = resolveSense(s, t, 8, 0, { range: "adjacent" });
  const floor = resolveSense(s, t, 8, 0, { range: "floor" });
  assertEquals(near.sensorTotal, 16);
  assertEquals(far.sensorTotal, 15);
  assertEquals(floor.sensorTotal, 14);
  assert(near.sl >= far.sl && far.sl >= floor.sl);
});

Deno.test("a visible power use weakens the target's mask", OPTS, () => {
  const s = sensor();
  const t = target();
  t.qualities.push({ slug: "mask", level: 3, note: "" });
  t.mask = { active: true, aspects: [], impression: "" };
  const quiet = resolveSense(s, t, 3, 5);
  assertEquals(quiet.verdict, "surface");
  t.mask.powerUse = "major";
  assertEquals(powerUse(t), "major");
  const loud = resolveSense(s, t, 3, 5);
  assertEquals(loud.verdict, "partial");
});

Deno.test("veil the master and quiet beast add mask", OPTS, () => {
  const c = blankChar();
  assertEquals(aspectBonus(c, "master"), 0);
  c.qualities.push({ slug: "veil-the-master", level: 1, note: "" });
  assertEquals(aspectBonus(c, "master"), 2);
  c.qualities.push({ slug: "quiet-beast", level: 1, note: "" });
  assertEquals(aspectBonus(c, "alpha"), 2);
});

Deno.test("passive sensing is a static score, no die (ABU Ch.8)", OPTS, () => {
  const s = sensor();
  // Perception 4 doubled = 8; Perception 4 + Notice 4 = 8.
  const r = resolvePassive(s);
  assertEquals(r.score, 8);
  const s2 = sensor();
  s2.skills["notice"] = 0;
  const r2 = resolvePassive(s2);
  assertEquals(r2.score, 8);
});

Deno.test("an unmasked supernatural is noticed without a roll", OPTS, () => {
  const s = sensor();
  const t = sensor();
  t.qualities = [{ slug: "vampire", level: 1, note: "" }];
  t.mask = { active: false, aspects: [], impression: "" };
  const r = resolvePassive(s, { target: t });
  assertEquals(r.noticed, true);
  assertStringIncludes(r.message, "vampiric");
});

Deno.test("a masked being needs a keen observer (ABU Ch.8)", OPTS, () => {
  const s = sensor();
  const t = sensor();
  t.qualities = [{ slug: "vampire", level: 1, note: "" }];
  t.qualities.push({ slug: "mask", level: 2, note: "" });
  t.mask = { active: true, aspects: [], impression: "" };
  // Perception 4 doubled = 8, below the threshold of 9.
  const dull = resolvePassive(s, { target: t });
  assertEquals(dull.noticed, false);
  const keen = sensor();
  keen.attrs.perception = 5;
  const bright = resolvePassive(keen, { target: t });
  assertEquals(bright.noticed, true);
  assertStringIncludes(bright.message, "cannot say what");
});

Deno.test("signatures cover the supplement's families", OPTS, () => {
  const c = blankChar();
  c.qualities.push({ slug: "vampire", level: 1, note: "" });
  c.qualities.push({ slug: "master-vampire", level: 1, note: "" });
  c.qualities.push({ slug: "werewolf", level: 1, note: "" });
  c.qualities.push({ slug: "alpha-i", level: 1, note: "" });
  c.qualities.push({ slug: "animator", level: 1, note: "" });
  c.qualities.push({ slug: "necromancer", level: 1, note: "" });
  c.qualities.push({ slug: "sorcery", level: 1, note: "" });
  c.qualities.push({ slug: "spirit-medium", level: 1, note: "" });
  c.qualities.push({ slug: "human-servant-bond", level: 1, note: "" });
  c.qualities.push({ slug: "animal-servant", level: 1, note: "" });
  c.qualities.push({ slug: "triumvirate", level: 1, note: "" });
  const sigs = signatureLabels(c);
  for (
    const want of [
      "Vampire",
      "Master Vampire",
      "Lycanthrope",
      "Alpha",
      "Animator",
      "Necromancer",
      "Sorcery",
      "Spirit",
      "Human Servant",
      "Animal Servant",
      "Triumvirate",
    ]
  ) {
    assert(sigs.includes(want), `missing signature ${want}`);
  }
});

Deno.test("strength is described, never measured", OPTS, () => {
  const c = blankChar();
  c.attrs.willpower = 3;
  c.qualities.push({ slug: "vampire", level: 1, note: "" });
  const d = powerDescriptor(c);
  assert(
    ["faint", "weak", "ordinary", "strong", "formidable", "overwhelming"]
      .includes(d),
    d,
  );
});

Deno.test("mask aspects are the four the supplement names", OPTS, () => {
  assertEquals([...ASPECTS], ["nature", "power", "master", "alpha"]);
});
