/** The AB-only vampire powers, designed in the base rules' vocabulary. */
import { assert, assertEquals } from "@std/assert";

import { powerDef } from "../src/data.ts";
import {
  ageCenturies,
  animalsCallable,
  callWinsTies,
  dominancePenalty,
  lesserSupernatural,
  overPowerCeiling,
  resistanceBonus,
  resolveCall,
  resolveMassMesmerism,
  vampirePowerCount,
  vampireTier,
} from "../src/vampire-powers.ts";
import { blankChar, type ICinChar } from "../src/types.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

function hero(): ICinChar {
  const c = blankChar();
  c.type = "hero";
  c.name = "Riley";
  c.attrs.strength = 3;
  c.attrs.dexterity = 3;
  c.attrs.constitution = 3;
  c.attrs.intelligence = 3;
  c.attrs.perception = 3;
  c.attrs.willpower = 4;
  c.skills["notice"] = 2;
  return c;
}

function master(): ICinChar {
  const c = hero();
  c.qualities.push({ slug: "vampire", level: 1, note: "" });
  c.qualities.push({ slug: "master-vampire", level: 1, note: "" });
  return c;
}

Deno.test("every designed power has its rules recorded", OPTS, () => {
  for (
    const slug of [
      "animal-to-call",
      "advanced-animal-call",
      "blood-bond",
      "mass-mesmerism",
      "territorial-presence",
    ]
  ) {
    const p = powerDef(slug);
    assert(p, `${slug} missing`);
    assert(p.desc && p.desc.length > 40, `${slug} needs a description`);
  }
});

Deno.test("animal to call holds one animal, advanced holds three", OPTS, () => {
  const c = hero();
  assertEquals(animalsCallable(c), 1);
  assertEquals(callWinsTies(c), false);
  c.qualities.push({ slug: "advanced-animal-call", level: 1, note: "" });
  assertEquals(animalsCallable(c), 3);
  assertEquals(callWinsTies(c), true);
});

Deno.test("a contested call needs a win, or a tie with advanced", OPTS, () => {
  const c = hero();
  // Caller 8 doubled + die; handler 4 doubled + die.
  const plain = resolveCall(c, 0, 4);
  // caller total 8+1..10, handler 8+0
  assertEquals(plain.called, plain.callerTotal > plain.handlerTotal);
  c.qualities.push({ slug: "advanced-animal-call", level: 1, note: "" });
  const adv = resolveCall(c, 0, 4);
  assertEquals(adv.called, adv.callerTotal >= adv.handlerTotal);
});

Deno.test("resistance adds to rolls against supernatural control", OPTS, () => {
  const c = hero();
  assertEquals(resistanceBonus(c), 0);
  c.qualities.push({ slug: "resistance", level: 2, note: "" });
  assertEquals(resistanceBonus(c), 2);
});

Deno.test("a master's dominance is felt by lesser supernaturals", OPTS, () => {
  const lesser = hero();
  lesser.qualities.push({ slug: "vampire", level: 1, note: "" });
  assertEquals(lesserSupernatural(lesser), true);
  const m = master();
  // The master's aura: -2 to the lesser vampire's resistance.
  assertEquals(dominancePenalty(lesser, m), 2);
  // A claimed place reaches further, even when the master is elsewhere.
  m.territory = "the Docks";
  assertEquals(dominancePenalty(lesser, m), 2);
  assertEquals(dominancePenalty(lesser, m, true), 4);
  // A master is not lesser, and a mortal is not a supernatural.
  assertEquals(dominancePenalty(m, m), 0);
  assertEquals(dominancePenalty(hero(), m), 0);
});

Deno.test("mass mesmerism is one roll against everyone", OPTS, () => {
  const m = master();
  // A high Willpower makes the outcome certain, not a dice roll.
  m.attrs.willpower = 10;
  const a = hero();
  const b = hero();
  b.attrs.willpower = 12;
  const out = resolveMassMesmerism(m, [
    { c: a, roll: 1 },
    { c: b, roll: 10 },
  ]);
  // Master 8 doubled + die; the low-roller loses, the high-roller holds.
  assertEquals(out.affected.length, 1);
  assertEquals(out.resisted.length, 1);
  assertEquals(out.affected[0], a.name);
  assertEquals(out.resisted[0], b.name);
});

Deno.test("age in centuries picks the vampire tier", OPTS, () => {
  const c = master();
  assertEquals(vampireTier(c), undefined);
  c.qualities.push({ slug: "age", level: 2, note: "" });
  assertEquals(ageCenturies(c), 2);
  assertEquals(vampireTier(c)?.name, "Fledgling");
  c.qualities.find((e) => e.slug === "age")!.level = 3;
  assertEquals(vampireTier(c)?.name, "Established");
  c.qualities.find((e) => e.slug === "age")!.level = 5;
  assertEquals(vampireTier(c)?.name, "Ancient");
});

Deno.test("the power ceiling counts the vampire powers carried", OPTS, () => {
  const c = master();
  c.qualities.push({ slug: "age", level: 2, note: "" });
  // Fledgling ceiling is 7. The Vampire template is a package, not a
  // power, so it does not count.
  for (const slug of ["gaze", "voice", "deep-mesmerism", "animal-to-call"]) {
    c.qualities.push({ slug, level: 1, note: "" });
  }
  assertEquals(vampirePowerCount(c), 5);
  assertEquals(overPowerCeiling(c), false);
  c.qualities.push({ slug: "blood-sense", level: 1, note: "" });
  c.qualities.push({ slug: "dream-walker", level: 1, note: "" });
  assertEquals(vampirePowerCount(c), 7);
  assertEquals(overPowerCeiling(c), false);
  c.qualities.push({ slug: "psychic-feeding", level: 1, note: "" });
  assertEquals(vampirePowerCount(c), 8);
  assertEquals(overPowerCeiling(c), true);
});
