/** Chapter 10 validation and approval conformance. */
import { assert, assertEquals, assertStringIncludes } from "@std/assert";

import { EXAMPLES, OPEN_QUESTIONS } from "../src/data.ts";
import {
  chargenWarnings,
  checkRequired,
  duplicateWeaknesses,
  staffReviewItems,
  validatePool,
} from "../src/validation.ts";
import { blankChar, type ICinChar } from "../src/types.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

function valid(): ICinChar {
  const c = blankChar();
  c.type = "hero";
  c.status = "submitted";
  c.attrs = {
    strength: 3,
    dexterity: 3,
    constitution: 3,
    intelligence: 3,
    perception: 3,
    willpower: 3,
  };
  c.skills["kung-fu"] = 2;
  c.concept = "A street detective.";
  c.background = "Years on the force.";
  return c;
}

Deno.test("approval re-validates the sheet", OPTS, () => {
  const c = valid();
  assertEquals(checkRequired(c), []);
  c.attrs.strength = 0;
  const missing = checkRequired(c);
  assert(missing.some((m) => m.includes("strength")));
});

Deno.test("human limit is re-checked at submit", OPTS, () => {
  const c = valid();
  c.attrs.strength = 8;
  const missing = checkRequired(c);
  assert(missing.some((m) => m.includes("human maximum")));
  // A supernatural template lifts the limit.
  c.template = "Vampire";
  assert(!checkRequired(c).some((m) => m.includes("human maximum")));
});

Deno.test("weak combat and no Notice is an advisory", OPTS, () => {
  const c = valid();
  c.skills = {};
  const w = chargenWarnings(c);
  assert(w.some((x) => x.includes("combat")));
});

Deno.test("concept and Status disagreement is an advisory", OPTS, () => {
  const c = valid();
  c.concept = "A street detective.";
  c.qualities.push({ slug: "status", level: 1, note: "Vampire" });
  const w = chargenWarnings(c);
  assert(w.some((x) => x.includes("Status disagree")));
});

Deno.test("animator with Occultism below 2 is an advisory", OPTS, () => {
  const c = valid();
  c.template = "Animator";
  c.skills = { "kung-fu": 2 };
  const w = chargenWarnings(c);
  assert(w.some((x) => x.includes("Occultism")));
});

Deno.test("staff review items cover attribute and tier", OPTS, () => {
  const c = valid();
  c.attrs.strength = 6;
  c.type = "experienced";
  const items = staffReviewItems(c);
  assert(items.some((i) => i.includes("Strength 6")));
  assert(items.some((i) => i.includes("Veteran")));
});

Deno.test("trait approval notes surface even without a prereq", OPTS, () => {
  const c = valid();
  // psychic-feeding has an approval note but no prereq.
  c.qualities.push({ slug: "psychic-feeding", level: 1, note: "" });
  const items = staffReviewItems(c);
  assert(items.some((i) => i.includes("Psychic Feeding")));
});

Deno.test("duplicate weakness is a hard error, not a note", OPTS, () => {
  const c = valid();
  c.template = "Vampire";
  c.weaknesses = "Blood, daylight, undead";
  c.drawbacks.push({ slug: "clown", level: 1, note: "daylight" });
  assertEquals(duplicateWeaknesses(c).length, 1);
});

Deno.test(
  "recovered example builds load with their issues intact",
  OPTS,
  () => {
    assert(EXAMPLES.length >= 10);
    for (const e of EXAMPLES) {
      assert(e.source.startsWith("supplement Ch."));
      assert(e.qualities.length > 0);
    }
    const animator = EXAMPLES.find((e) => e.slug === "professional-animator");
    assertExists(animator);
    assertEquals(animator.total, 22);
    assertStringIncludes(animator.issue ?? "", "22");
    const rpit = EXAMPLES.find((e) => e.slug === "rpit-detective");
    assertExists(rpit);
    assertEquals(rpit.total, 19);
  },
);

Deno.test("the open-questions register is complete", OPTS, () => {
  assert(OPEN_QUESTIONS.length >= 11);
  for (const q of OPEN_QUESTIONS) {
    assert(q.id.length > 0);
    assert(q.chapter.startsWith("Ch."));
    assert(q.detail.length > 20, `${q.id} needs detail`);
    assert(
      [
        "open",
        "superseded",
        "resolved",
        "partially-resolved",
        "implemented-pending-confirmation",
      ].includes(q.status),
      `${q.id} has status ${q.status}`,
    );
  }
  // The doubled-Willpower resistance proposal is superseded, not live.
  const superseded = OPEN_QUESTIONS.find((q) => q.status === "superseded");
  assertExists(superseded);
  assert(superseded.id.includes("resistance"));
});

function assertExists<T>(v: T | undefined): asserts v is T {
  assert(v !== undefined);
}
