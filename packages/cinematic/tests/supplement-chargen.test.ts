/** Chapter 1 chargen conformance with the Anita Blake supplement. */
import { assert, assertEquals, assertStringIncludes } from "@std/assert";

import {
  attrSpent,
  lifePoints,
  qualitySpent,
  skillSpent,
} from "../src/rules.ts";
import {
  duplicateWeaknesses,
  qualityBudget,
  staffReviewItems,
  validatePool,
} from "../src/validation.ts";
import { clearTemplate, setTemplate } from "../src/template.ts";
import { blankChar, type ICinChar } from "../src/types.ts";
import { cgProblems } from "../src/cg.ts";
import { pointsLine, step2, step4 } from "../src/cg-steps.ts";
import { traitLabel } from "../src/display.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

function hero(): ICinChar {
  const c = blankChar();
  c.type = "hero";
  c.status = "draft";
  c.attrs.strength = 3;
  c.attrs.dexterity = 3;
  c.attrs.constitution = 3;
  c.attrs.intelligence = 3;
  c.attrs.perception = 3;
  c.attrs.willpower = 3;
  c.skills["kung-fu"] = 2;
  c.background = "A wanderer.";
  return c;
}

Deno.test("point pools are separate (supplement Ch.1)", OPTS, () => {
  const c = hero();
  // 20 Quality points, 10 Drawback points — separate pools.
  c.qualities.push({ slug: "hard-to-kill", level: 5, note: "" });
  c.drawbacks.push({ slug: "clown", level: 5, note: "" });
  assertEquals(qualitySpent(c), 5);
  assertEquals(qualityBudget(c), 20);
  assertEquals(validatePool(c), true);
});

Deno.test("drawbacks do not grant extra quality points", OPTS, () => {
  const c = hero();
  // 23 Quality points spent (Sorcery 4 levels = 20, Nerves of Steel = 3):
  // over the 20-point Hero pool, even though the character also took
  // 4 points of drawbacks.
  c.qualities.push({ slug: "sorcery", level: 4, note: "" });
  c.qualities.push({ slug: "nerves-of-steel", level: 1, note: "" });
  c.drawbacks.push({ slug: "mental-problems", level: 4, note: "" });
  assertEquals(qualitySpent(c), 23);
  const res = validatePool(c);
  assert(typeof res === "string" && res.includes("Qualities over budget"));
  // The old rule (drawbacks grant extra quality points) would pass.
  c.legacyPools = true;
  assertEquals(validatePool(c), true);
});

Deno.test(
  "legacy pool sheets stay valid via the legacyPools flag",
  OPTS,
  () => {
    const c = hero();
    c.qualities.push({ slug: "sorcery", level: 4, note: "" });
    c.qualities.push({ slug: "nerves-of-steel", level: 1, note: "" });
    c.drawbacks.push({ slug: "mental-problems", level: 4, note: "" });
    assert(typeof validatePool(c) === "string");
    c.legacyPools = true;
    assertEquals(validatePool(c), true);
  },
);

Deno.test(
  "attributes above 5 need staff approval (supplement Ch.1)",
  OPTS,
  () => {
    const c = hero();
    c.attrs.strength = 6;
    const items = staffReviewItems(c);
    assert(items.some((i) => i.includes("Strength 6")));
  },
);

Deno.test("veteran tier needs staff approval (supplement Ch.1)", OPTS, () => {
  const c = hero();
  c.type = "experienced";
  const items = staffReviewItems(c);
  assert(items.some((i) => i.includes("Veteran")));
});

Deno.test(
  "life points include template bonuses (supplement Ch.1)",
  OPTS,
  () => {
    const c = hero();
    c.attrs.strength = 3;
    c.attrs.constitution = 3;
    assertEquals(lifePoints(c), 34);
    c.attrBonus = { strength: 3, constitution: 2 };
    // (3+3 + 3+2) * 4 + 10
    assertEquals(lifePoints(c), 54);
  },
);

Deno.test("switching templates clears the old package", OPTS, () => {
  const c = hero();
  setTemplate(c, "vampire");
  assertEquals(c.weaknesses, "Blood, daylight, undead");
  assert(c.qualities.some((e) => e.slug === "hard-to-kill" && e.granted));
  setTemplate(c, "lycanthrope");
  assertEquals(
    c.weaknesses,
    "Silver Vulnerability, Beast Instinct, Full-Moon Compulsion",
  );
  assert(!c.qualities.some((e) => e.slug === "hard-to-kill"));
  assert(c.qualities.some((e) => e.slug === "werewolf"));
  assertEquals(c.attrBonus.strength, 2);
});

Deno.test("clearTemplate drops the granted package", OPTS, () => {
  const c = hero();
  setTemplate(c, "vampire");
  clearTemplate(c);
  assertEquals(c.template, "");
  assertEquals(c.weaknesses, "");
  assert(!c.qualities.some((e) => e.slug === "hard-to-kill"));
});

Deno.test(
  "duplicate template weakness credit is rejected (supplement Ch.1)",
  OPTS,
  () => {
    const c = hero();
    setTemplate(c, "vampire");
    c.drawbacks.push({ slug: "clown", level: 1, note: "blood" });
    const dupes = duplicateWeaknesses(c);
    assertEquals(dupes.length, 1);
    assertStringIncludes(dupes[0], "blood");
    // And it blocks submission.
    assert(cgProblems(c).some((p) => p.includes("duplicates")));
  },
);

Deno.test("alpha packages are total prices (supplement Ch.4)", OPTS, () => {
  const c = hero();
  c.qualities.push({ slug: "werewolf", level: 1, note: "" });
  c.attrs.willpower = 4;
  c.qualities.push({ slug: "alpha-i", level: 1, note: "" });
  assertEquals(qualitySpent(c), 14); // werewolf 10 + alpha-i 4
  // Alpha II subsumes Alpha I at a total of 6.
  c.qualities = c.qualities.filter((e) => e.slug !== "alpha-i");
  c.qualities.push({ slug: "alpha-ii", level: 1, note: "" });
  assertEquals(qualitySpent(c), 16); // werewolf 10 + alpha-ii 6 (total)
});

Deno.test("attribute and skill cost schedules (supplement Ch.1)", OPTS, () => {
  const c = hero();
  c.attrs.strength = 6;
  // Strength 6 costs 8 total; the other five attributes cost 1 each.
  assertEquals(attrSpent(c), 8 + 3 + 3 + 3 + 3 + 3);
  const s = hero();
  s.skills = { "kung-fu": 6 };
  assertEquals(skillSpent(s), 8);
});

Deno.test("the wizard shows the separate Quality pool", OPTS, () => {
  // supplement Ch.1: the pools are separate. The wizard's budget line
  // must not fold the Drawback points into the Quality allowance.
  const c = hero();
  c.drawbacks.push({ slug: "clown", level: 1, note: "" });
  c.qualities.push({ slug: "hard-to-kill", level: 3, note: "" });
  const line = pointsLine(c, "quality");
  assertStringIncludes(line, "3 / 20");
  assert(!line.includes("/ 21"), `drawbacks leaked into the pool: ${line}`);
  // A legacy sheet keeps the old combined pool.
  c.legacyPools = true;
  assertStringIncludes(pointsLine(c, "quality"), "3 / 21");
});

Deno.test(
  "a package shows no level; a rating and a tier show theirs",
  OPTS,
  () => {
    // A package is bought once — the cell is left blank, not "--".
    // "--" is what the Skills list uses for "not bought".
    assertEquals(traitLabel({ slug: "vampire", level: 1, note: "" }), "");
    assertEquals(traitLabel({ slug: "hard-to-kill", level: 4, note: "" }), "4");
    assertEquals(
      traitLabel({ slug: "status", level: 1, note: "Sunnydale" }),
      "1",
    );
    assertEquals(
      traitLabel({ slug: "eidetic-memory", level: 2, note: "" }),
      "2",
    );
  },
);

Deno.test(
  "the wizard lists the template once, and the next step is right",
  OPTS,
  () => {
    const c = hero();
    setTemplate(c, "Vampire");
    // The template's Quality is already in the list — showing the package
    // row as well printed "Vampire" twice.
    const out = step4(c).join("\n");
    assertEquals(out.match(/Vampire/g)?.length, 1);
    // The navigation hints must name the step they actually go to.
    assertStringIncludes(step2(c).join("\n"), "Continue to Supernatural Type");
    assertStringIncludes(out, "Return to Supernatural Type");
  },
);
