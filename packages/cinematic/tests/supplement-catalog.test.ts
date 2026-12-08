/** Catalog conformance with the rules supplement. */
import {
  assert,
  assertEquals,
  assertExists,
  assertStringIncludes,
} from "@std/assert";

import {
  canonicalSlug,
  powerDef,
  POWERS,
  QUALITIES,
  qualityDef,
  SPELLS,
  traitDef,
} from "../src/data.ts";
import { traitCost } from "../src/rules.ts";
import { traitInfo } from "../src/catalog.ts";
import { resolveDamage } from "../src/damage.ts";
import { prereqMissing } from "../src/validation.ts";
import {
  reducedDamageDivisor,
  vulnerabilityMultiplier,
} from "../src/vampire.ts";
import { blankChar } from "../src/types.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

Deno.test("no slug is defined in both qualities and powers", OPTS, () => {
  const q = new Set(QUALITIES.map((e) => e.slug));
  const p = new Set(POWERS.map((e) => e.slug));
  const both = [...q].filter((s) => p.has(s));
  assertEquals(both, []);
});

Deno.test("telepathy is 3 points per level (supplement Ch.6)", OPTS, () => {
  const t = traitDef("telepathy");
  assertExists(t);
  assertEquals(t.cost, 3);
  assertEquals("perLevel" in t && t.perLevel, true);
  assertEquals(qualityDef("telepathy"), undefined);
});

Deno.test("sorcery is 5 per level, capped at 5, needs approval", OPTS, () => {
  const s = powerDef("sorcery");
  assertExists(s);
  assertEquals(s.cost, 5);
  assertEquals(s.perLevel, true);
  assertEquals(s.max, 5);
  assertExists(s.approval);
  assertEquals(qualityDef("sorcery"), undefined);
});

Deno.test("spirit medium and the psychic gifts are per-level powers", () => {
  for (const slug of ["spirit-medium", "telekinesis", "psychometry"]) {
    const p = powerDef(slug);
    assertExists(p, `${slug} should be a power`);
    assertEquals(qualityDef(slug), undefined, `${slug} quality removed`);
  }
  assertEquals(powerDef("psychometry")!.cost, 2);
  assertEquals(powerDef("telekinesis")!.cost, 3);
});

Deno.test(
  "iron mind is a fixed 3-point quality (supplement Ch.8)",
  OPTS,
  () => {
    const i = qualityDef("iron-mind");
    assertExists(i);
    assertEquals(i.cost, 3);
    assertEquals(i.perLevel, undefined);
  },
);

Deno.test("renamed slugs still resolve (legacy sheets)", OPTS, () => {
  assertEquals(canonicalSlug("telekinesis-p"), "telekinesis");
  assertEquals(canonicalSlug("psychometry-p"), "psychometry");
  assertEquals(traitDef("telekinesis-p")!.cost, 3);
  assertEquals(traitDef("psychometry-p")!.cost, 2);
});

Deno.test("veil aura spell matches supplement Ch.8", OPTS, () => {
  const v = SPELLS.find((s) => s.slug === "veil-aura");
  assertExists(v);
  assertEquals(v.pl, 3);
  assertEquals(v.quick, false);
  assertEquals(v.attr, "willpower");
  assertEquals(v.grantsMask, true);
  assertEquals(v.durationPerSl, 1);
});

Deno.test("supplement rows carry a source citation", OPTS, () => {
  const unsourced = POWERS.filter((p) => !p.source).map((p) => p.slug);
  assertEquals(unsourced, [], `powers without source: ${unsourced}`);
  // Most qualities come from the base rules; only the supplement-defined
  // ones must be cited.
  const abuQualities = [
    "iron-mind",
    "vampire",
    "werewolf",
    "resistance",
    "status",
    "contacts",
    "regeneration",
    "hard-to-kill",
  ];
  for (const slug of abuQualities) {
    const q = qualityDef(slug);
    assertExists(q, `${slug} missing`);
    assert(
      q.source?.startsWith("supplement Ch."),
      `${slug} needs a supplement chapter citation`,
    );
  }
});

Deno.test("the base catalog is fully imported", OPTS, () => {
  // Entries the base rules define that the plugin was missing.
  const baseOnly = [
    "addiction",
    "adversary",
    "antisocial-impulses",
    "demon-half-demon",
    "dependent",
    "emotional-influence",
    "enhanced-reduced",
    "obligation",
    "occult-investigator",
    "occult-library",
    "physical-disability",
    "reduced-damage",
    "secret",
    "supernatural-attack",
    "vulnerability",
    "zombie",
  ];
  for (const slug of baseOnly) {
    const q = qualityDef(slug);
    assertExists(q, `${slug} missing`);
    assertEquals(q.source, "base rules");
  }
});

Deno.test("the base tier costs are respected", OPTS, () => {
  // "5- or 8-point Quality" and friends are alternative tiers, not
  // cost times level.
  assertEquals(traitCost("cop-detective", 1), 5);
  assertEquals(traitCost("cop-detective", 2), 8);
  assertEquals(traitCost("outcast", 2), 5);
  assertEquals(traitCost("criminal-wise-guy", 2), 3);
  assertEquals(traitCost("hypnosis", 3), 20);
  assertEquals(traitCost("magical-family", 2), 2);
  assertEquals(traitCost("dependent", 2), 3);
  // Two points, then an extra point per level.
  assertEquals(traitCost("emotional-influence", 1), 2);
  assertEquals(traitCost("emotional-influence", 2), 3);
  // The base's regeneration tiers.
  assertEquals(traitCost("regeneration", 1), 1);
  assertEquals(traitCost("regeneration", 2), 3);
  assertEquals(traitCost("regeneration", 3), 6);
});

Deno.test("reduced damage and vulnerability are live", OPTS, () => {
  const c = blankChar();
  c.type = "hero";
  c.qualities.push({
    slug: "reduced-damage",
    level: 2,
    note: "bullet",
  });
  assertEquals(reducedDamageDivisor(c, "Bullet"), 5);
  assertEquals(reducedDamageDivisor(c, "Fire"), 1);
  const out = resolveDamage({
    weapon: "pistol",
    strength: 3,
    successLevels: 0,
    damageType: "Bullet",
    reducedDamageDivisor: reducedDamageDivisor(c, "Bullet"),
  });
  // 12 base damage, divided by five.
  assertEquals(out.final, 2);

  const v = blankChar();
  v.type = "hero";
  v.drawbacks.push({ slug: "vulnerability", level: 3, note: "sunlight" });
  assertEquals(vulnerabilityMultiplier(v, "sunlight"), 5);
  assertEquals(vulnerabilityMultiplier(v, "stake"), 1);
});

Deno.test("age asks for an adversary or a secret", OPTS, () => {
  const c = blankChar();
  c.type = "hero";
  c.qualities.push({ slug: "age", level: 2, note: "" });
  // The prereq is unmet: no Adversary or Secret.
  const missing = prereqMissing(c, traitDef("age")?.prereq);
  assert(missing.length > 0);
  // Taking the Drawback satisfies it.
  c.drawbacks.push({ slug: "secret", level: 1, note: "" });
  assertEquals(prereqMissing(c, traitDef("age")?.prereq), []);
});

Deno.test("the trait detail view shows cost, package and powers", OPTS, () => {
  const v = traitInfo("vampire");
  assertStringIncludes(v, "Cost: 12");
  assertStringIncludes(v, "Weaknesses: Blood, daylight, undead");
  assertStringIncludes(v, "Hard to Kill 2");
  // The powers that go with the template are listed with their prices.
  assertStringIncludes(v, "Blood Sense");
  assertStringIncludes(v, "Deep Mesmerism");
  assertStringIncludes(v, "supplement Ch.3");

  const m = traitInfo("master-vampire");
  assertStringIncludes(m, "Cost: 5");
  assertStringIncludes(m, "Human Servant Bond");
  assertStringIncludes(m, "willpower 5+");
});

Deno.test("a trait's description is not the player's qualifier", OPTS, () => {
  const q = qualityDef("vulnerability");
  assertExists(q);
  assertEquals(q.desc !== undefined, true);
  // The qualifier slot stays free for the player's own note.
  assertEquals("note" in q, false);
});

Deno.test("a trait is a package, a rating, or a set of tiers", OPTS, () => {
  // A package is one flat price, bought once.
  assertEquals(traitCost("vampire", 1), 12);
  assertEquals(traitCost("vampire", 3), 12);
  assertEquals(qualityDef("vampire")?.max, 1);
  // A rating is a price per level.
  assertEquals(traitCost("hard-to-kill", 1), 1);
  assertEquals(traitCost("hard-to-kill", 4), 4);
  // Tiers pick a version.
  assertEquals(traitCost("cop-detective", 1), 5);
  assertEquals(traitCost("cop-detective", 2), 8);
  // The base's regeneration tiers.
  assertEquals(traitCost("regeneration", 1), 1);
  assertEquals(traitCost("regeneration", 3), 6);
});
