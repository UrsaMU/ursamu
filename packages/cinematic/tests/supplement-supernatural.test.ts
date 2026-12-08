/** Chapters 3-7 supernatural mechanics (Anita Blake supplement). */
import { assert, assertEquals, assertStringIncludes } from "@std/assert";

import {
  animationLevel,
  massAnimationPenalty,
  massAnimationSafe,
  raisingDifficulty,
  raisingTotal,
  resolveRaising,
} from "../src/animator.ts";
import {
  bondedTogether,
  markBenefits,
  masterBondLevel,
  servantMark,
  sharedPowerReserve,
} from "../src/bonds.ts";
import {
  skillTotal,
  SPECIES,
  speciesBiteBonus,
  speciesDef,
} from "../src/species.ts";
import { purchaseGate } from "../src/validation.ts";
import { castingBonus } from "../src/magic.ts";
import { blankChar, type ICinChar } from "../src/types.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

function hero(): ICinChar {
  const c = blankChar();
  c.type = "hero";
  c.attrs.willpower = 4;
  c.attrs.intelligence = 3;
  c.skills["occultism"] = 2;
  c.skills["acrobatics"] = 1;
  c.skills["notice"] = 1;
  return c;
}

Deno.test("species traits are free and applied (supplement Ch.4)", OPTS, () => {
  const c = hero();
  c.template = "Lycanthrope";
  c.species = "wereleopard";
  assertEquals(speciesDef("wereleopard")?.name, "Wereleopard");
  // +1 Acrobatics on top of the purchased 1.
  assertEquals(skillTotal(c, "acrobatics"), 2);
  assertEquals(skillTotal(c, "kung-fu"), 0);
});

Deno.test("the werehyena bites harder (supplement Ch.4)", OPTS, () => {
  const c = hero();
  c.species = "werehyena";
  assertEquals(speciesBiteBonus(c), 2);
});

Deno.test(
  "every species in the supplement is present (supplement Ch.4)",
  OPTS,
  () => {
    assertEquals(SPECIES.map((s) => s.slug).sort(), [
      "werehyena",
      "wereleopard",
      "werelion",
      "wererat",
      "werewolf",
    ]);
  },
);

Deno.test("raising difficulty is nine plus the death rating", OPTS, () => {
  assertEquals(raisingDifficulty(1), 10);
  assertEquals(raisingDifficulty(3), 12);
  assertEquals(raisingDifficulty(6), 15);
});

Deno.test("a raising roll uses willpower plus animation", OPTS, () => {
  const c = hero();
  c.qualities.push({ slug: "animation", level: 3, note: "" });
  assertEquals(animationLevel(c), 3);
  assertEquals(raisingTotal(c, 5), 4 + 3 + 5);
  const out = resolveRaising(c, 3, 5);
  assertEquals(out.total, 12);
  assertEquals(out.difficulty, 12);
  assertEquals(out.success, true);
  assertStringIncludes(out.control, "staff");
});

Deno.test("mass animation capacity and doubling bands", OPTS, () => {
  const c = hero();
  c.qualities.push({ slug: "animation", level: 3, note: "" });
  assertEquals(massAnimationSafe(c), 3);
  assertEquals(massAnimationPenalty(3, 3), 0);
  // The first doubling band is 4-6, the next 7-12, the next 13-24.
  assertEquals(massAnimationPenalty(3, 4), -1);
  assertEquals(massAnimationPenalty(3, 6), -1);
  assertEquals(massAnimationPenalty(3, 7), -2);
  assertEquals(massAnimationPenalty(3, 12), -2);
  assertEquals(massAnimationPenalty(3, 24), -3);
});

Deno.test("sorcery 4-5 needs veteran status or drawbacks", OPTS, () => {
  const c = hero();
  assertEquals(purchaseGate(c, "sorcery", 3), true);
  assert(typeof purchaseGate(c, "sorcery", 4) === "string");
  c.type = "experienced";
  assertEquals(purchaseGate(c, "sorcery", 4), true);
});

Deno.test("a starting servant bond stops at mark II", OPTS, () => {
  const c = hero();
  c.status = "draft";
  assertEquals(purchaseGate(c, "human-servant-bond", 2), true);
  assert(typeof purchaseGate(c, "human-servant-bond", 3) === "string");
  c.status = "approved";
  assertEquals(purchaseGate(c, "human-servant-bond", 3), true);
});

Deno.test("the master buys the bond; the servant holds the mark", OPTS, () => {
  const master = hero();
  master.qualities.push({ slug: "human-servant-bond", level: 2, note: "" });
  // The Master's sheet pays for the Mark (it is one of his powers).
  assertEquals(masterBondLevel(master), 2);
  // The servant holds the Mark and its benefits.
  const servant = hero();
  servant.servantMark = 2;
  assertEquals(servantMark(servant), 2);
  const mark = markBenefits(servant);
  assertEquals(mark.fearBonus, 1);
  assertEquals(mark.constitution, 0);
  servant.servantMark = 3;
  assertEquals(markBenefits(servant).constitution, 1);
  assertEquals(markBenefits(servant).healing, 1);
  servant.servantMark = 4;
  assertEquals(markBenefits(servant).ageless, true);
});

Deno.test("shared power reserve is half the combined willpower", OPTS, () => {
  assertEquals(sharedPowerReserve([5, 4]), 4);
  assertEquals(sharedPowerReserve([5, 4, 3]), 6);
  assertEquals(sharedPowerReserve([]), 0);
});

Deno.test(
  "bonded partners recognise each other (supplement Ch.7)",
  OPTS,
  () => {
    const a = hero();
    const b = hero();
    assertEquals(bondedTogether(a, b), false);
    a.qualities.push({ slug: "human-servant-bond", level: 1, note: "" });
    b.qualities.push({ slug: "human-servant-bond", level: 1, note: "" });
    assertEquals(bondedTogether(a, b), true);
  },
);

Deno.test(
  "a spell may name its casting attribute (supplement Ch.6)",
  OPTS,
  () => {
    const c = hero();
    c.qualities.push({ slug: "sorcery", level: 2, note: "" });
    const will = castingBonus(c, "willpower");
    const intel = castingBonus(c, "intelligence");
    assertEquals(will, 4 + 2 + 2);
    assertEquals(intel, 3 + 2 + 2);
  },
);
