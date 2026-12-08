// tests/chargen_mortal_kinfolk.test.ts -- Full chargen paths + negative
// matrix for mortal and kinfolk templates (core engine only).
// Happy paths reach submit-ready; negatives assert explicit failure reasons.
import { assertEquals, assertStringIncludes } from "jsr:@std/assert";

import "../splats/mortal/index.ts";
import "../splats/kinfolk/index.ts";
import {
  advanceStep,
  applyFreebiesDone,
  applyPriority,
  applySet,
  applySpend,
} from "../core/chargen.ts";
import { SplatRegistry } from "../core/registry.ts";
import { freebiesCost, validateStep } from "../core/validator.ts";
import type { IKinfolkSplatExt, IWoDChar, SplatId } from "../core/types.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

function blank(splat: SplatId, id: string): IWoDChar {
  return {
    id,
    playerId: `${id}-player`,
    splat,
    status: "draft",
    chargenStep: 1,
    concept: "",
    attributePriority: ["", "", ""],
    attributes: {},
    attributeSpecialties: {},
    abilityPriority: ["", "", ""],
    abilities: {},
    abilitySpecialties: {},
    backgrounds: {},
    willpower: 3,
    freebiesRemaining: 15,
    freebiesLog: [],
    xpTotal: 0,
    xpSpent: 0,
    notes: [],
    staffNotes: "",
    statLog: [],
    createdAt: 0,
    updatedAt: 0,
  };
}

function must(ok: boolean, msg: string): void {
  assertEquals(ok, true, msg);
}

function issues(c: IWoDChar, s: 1 | 2 | 3 | 4 | 5 | 6): string {
  return validateStep(c, s).issues.join("; ");
}

/** Steps 2-4 are splat-independent: identity, 7/5/3 attrs, 13/9/5 abils. */
function driveSteps2to4(c: IWoDChar, name: string): void {
  must(applySet(c, "fullName", name).ok, "fullName");
  must(applySet(c, "age", "30").ok, "age");
  must(applySet(c, "concept", "Field Tester").ok, "concept");
  must(applySet(c, "nature", "Survivor").ok, "nature");
  must(applySet(c, "demeanor", "Loner").ok, "demeanor");
  assertEquals(validateStep(c, 2).complete, true, issues(c, 2));
  must(advanceStep(c).ok, "advance 2->3");

  must(applyPriority(c, "attrs", "physical/mental/social").ok, "attr pri");
  must(applySet(c, "Strength", "3").ok, "str");
  must(applySet(c, "Dexterity", "3").ok, "dex");
  must(applySet(c, "Stamina", "4").ok, "sta");
  must(applySet(c, "Perception", "3").ok, "per");
  must(applySet(c, "Intelligence", "2").ok, "int");
  must(applySet(c, "Wits", "3").ok, "wits");
  must(applySet(c, "Charisma", "2").ok, "cha");
  must(applySet(c, "Manipulation", "2").ok, "man");
  must(applySet(c, "Appearance", "2").ok, "app");
  assertEquals(validateStep(c, 3).complete, true, issues(c, 3));
  must(advanceStep(c).ok, "advance 3->4");

  must(
    applyPriority(c, "abilities", "talents/skills/knowledges").ok,
    "abil pri",
  );
  must(applySet(c, "Alertness", "3").ok, "alert");
  must(applySet(c, "Athletics", "3").ok, "ath");
  must(applySet(c, "Brawl", "3").ok, "brawl");
  must(applySet(c, "Empathy", "2").ok, "emp");
  must(applySet(c, "Streetwise", "2").ok, "street");
  must(applySet(c, "Stealth", "3").ok, "ste");
  must(applySet(c, "Survival", "3").ok, "sur");
  must(applySet(c, "Melee", "2").ok, "mel");
  must(applySet(c, "Crafts", "1").ok, "crafts");
  must(applySet(c, "Occult", "3").ok, "occ");
  must(applySet(c, "Investigation", "2").ok, "inv");
  assertEquals(validateStep(c, 4).complete, true, issues(c, 4));
  must(advanceStep(c).ok, "advance 4->5");
}

function driveStep5Backgrounds(c: IWoDChar): void {
  must(applySet(c, "Allies", "2").ok, "allies");
  must(applySet(c, "Contacts", "2").ok, "contacts");
  must(applySet(c, "Resources", "1").ok, "resources");
  assertEquals(validateStep(c, 5).complete, true, issues(c, 5));
  must(advanceStep(c).ok, "advance 5->6");
  assertEquals(c.chargenStep, 6);
}

function finishFreebies(c: IWoDChar): void {
  const done = applyFreebiesDone(c);
  must(done.ok, `done: ${done.message}`);
  assertEquals(validateStep(c, 6).complete, true, issues(c, 6));
  for (const s of [1, 2, 3, 4, 5, 6] as const) {
    assertEquals(
      validateStep(c, s).complete,
      true,
      `step ${s}: ${issues(c, s)}`,
    );
  }
  c.status = "submitted";
  assertEquals(c.status, "submitted");
}

/** Drive a blank draft through steps 1-5 into freebie step. */
function toStep6(splat: SplatId, id: string, name: string): IWoDChar {
  const c = blank(splat, id);
  assertEquals(validateStep(c, 1).complete, true, issues(c, 1));
  must(advanceStep(c).ok, "advance 1->2");
  driveSteps2to4(c, name);
  driveStep5Backgrounds(c);
  return c;
}

// ---------------------------------------------------------------------------
// Happy paths
// ---------------------------------------------------------------------------

Deno.test("mortal: freebie table has no gnosis/rage/discipline", OPTS, () => {
  const splat = SplatRegistry.get("mortal");
  assertEquals(splat?.id, "mortal");
  assertEquals(splat?.freebies, 15);
  assertEquals(splat?.backgroundDots, 5);
  assertEquals(splat?.initialWillpower, 3);
  assertEquals(splat?.freebieTable.attribute, 5);
  assertEquals(splat?.freebieTable.ability, 2);
  assertEquals(splat?.freebieTable.background, 1);
  assertEquals(splat?.freebieTable.willpower, 1);
  // Mortal freebie table intentionally omits supernatural pools.
  assertEquals(splat?.freebieTable.gnosis, undefined);
  assertEquals(splat?.freebieTable.rage, undefined);
  assertEquals(splat?.freebieTable.discipline, undefined);
  assertEquals(splat?.freebieTable.gift, undefined);
  assertEquals(splat?.ext, undefined);
});

Deno.test(
  "kinfolk: IKinfolkSplatExt initialGnosis:1 + freebie gnosis:2",
  OPTS,
  () => {
    const splat = SplatRegistry.get("kinfolk");
    assertEquals(splat?.id, "kinfolk");
    assertEquals(splat?.freebies, 15);
    assertEquals(splat?.backgroundDots, 5);
    assertEquals(splat?.initialWillpower, 3);
    // Freebie table differs from mortal by adding gnosis.
    assertEquals(splat?.freebieTable.attribute, 5);
    assertEquals(splat?.freebieTable.ability, 2);
    assertEquals(splat?.freebieTable.background, 1);
    assertEquals(splat?.freebieTable.willpower, 1);
    assertEquals(splat?.freebieTable.gnosis, 2);
    assertEquals(splat?.freebieTable.rage, undefined);
    assertEquals(splat?.freebieTable.discipline, undefined);
    assertEquals(splat?.freebieTable.gift, undefined);

    const ext = splat?.ext as IKinfolkSplatExt | undefined;
    assertEquals(ext?.initialGnosis, 1);
    assertEquals(Array.isArray(ext?.availableGifts), true);
    assertEquals((ext?.availableGifts.length ?? 0) > 0, true);

    // freebiesCost mirrors the table (kinfolk gnosis = 2 freebies/dot).
    assertEquals(freebiesCost(splat!, "gnosis", 1), 2);
    assertEquals(freebiesCost(splat!, "willpower", 1), 1);
    assertEquals(freebiesCost(splat!, "attributes.Strength", 1), 5);
  },
);

Deno.test("mortal: full chargen path to submit-ready", OPTS, () => {
  const c = toStep6("mortal", "mk-mortal", "Maya Normal");
  assertEquals(c.willpower, 3); // seedPools uses initialWillpower
  assertEquals(c.gnosis, undefined);
  assertEquals(c.rage, undefined);
  assertEquals(c.freebiesRemaining, 15);

  const before = c.freebiesRemaining;
  must(applySpend(c, "Willpower", "2").ok, "wp spend");
  assertEquals(c.willpower, 5);
  assertEquals(c.freebiesRemaining, before - 2);
  assertEquals(c.freebiesLog.length, 1);

  finishFreebies(c);
});

Deno.test(
  "kinfolk: full chargen path to submit-ready (gnosis freebies)",
  OPTS,
  () => {
    const c = toStep6("kinfolk", "mk-kinfolk", "Kara Kin");
    assertEquals(c.willpower, 3);
    // initialGnosis lives on the splat ext; engine seeds willpower only.
    const ext = SplatRegistry.get("kinfolk")?.ext as IKinfolkSplatExt;
    assertEquals(ext.initialGnosis, 1);

    const before = c.freebiesRemaining;
    // Kinfolk freebie table: gnosis costs 2/dot (mortal table has no gnosis key).
    must(applySpend(c, "Gnosis", "1").ok, "gnosis spend");
    assertEquals(c.gnosis, 1);
    assertEquals(c.freebiesRemaining, before - 2);
    assertEquals(c.freebiesLog[0]?.cost, 2);
    assertEquals(c.freebiesLog[0]?.trait, "gnosis");

    must(applySpend(c, "Willpower", "1").ok, "wp spend");
    assertEquals(c.willpower, 4);
    assertEquals(c.freebiesRemaining, before - 3);

    finishFreebies(c);
  },
);

// ---------------------------------------------------------------------------
// Negative cases — shared shape for both splats
// ---------------------------------------------------------------------------

for (const splat of ["mortal", "kinfolk"] as const) {
  Deno.test(
    `${splat}: rejects unknown trait with explicit reason`,
    OPTS,
    () => {
      const c = blank(splat, `${splat}-unk`);
      // Non-background-looking name fails resolveTrait.found.
      const r = applySet(c, "!!", "1");
      assertEquals(r.ok, false);
      assertStringIncludes(r.message, "Unknown trait");
    },
  );

  Deno.test(`${splat}: rejects empty value`, OPTS, () => {
    const c = blank(splat, `${splat}-empty`);
    const r = applySet(c, "concept", "   ");
    assertEquals(r.ok, false);
    assertStringIncludes(r.message, "empty");
  });

  Deno.test(
    `${splat}: rejects breed not in enum (no breeds on this splat)`,
    OPTS,
    () => {
      const c = blank(splat, `${splat}-breed`);
      const r = applySet(c, "breed", "homid");
      assertEquals(r.ok, false);
      assertStringIncludes(r.message, "not valid for breed");
    },
  );

  Deno.test(
    `${splat}: rejects clan not in enum (no clans on this splat)`,
    OPTS,
    () => {
      const c = blank(splat, `${splat}-clan`);
      const r = applySet(c, "clan", "brujah");
      assertEquals(r.ok, false);
      assertStringIncludes(r.message, "not valid for clan");
    },
  );

  Deno.test(`${splat}: rejects auspice not in enum`, OPTS, () => {
    const c = blank(splat, `${splat}-ausp`);
    const r = applySet(c, "auspice", "ahroun");
    assertEquals(r.ok, false);
    assertStringIncludes(r.message, "not valid for auspice");
  });

  Deno.test(
    `${splat}: wrong-step — cannot set identity before step 1 advance`,
    OPTS,
    () => {
      // Step 1 is complete for mortal/kinfolk, so step-2 traits are allowed
      // once step 1 is complete. Gate on a step-5 trait from a blank draft
      // that has not finished identity (step 2 incomplete blocks step 3+).
      const c = blank(splat, `${splat}-gate`);
      // Blank has step 1 complete; advance to 2 then try attributes without
      // finishing identity → step 2 incomplete gate.
      must(advanceStep(c).ok, "1->2");
      const r = applySet(c, "Strength", "3");
      assertEquals(r.ok, false);
      assertStringIncludes(r.message, "Step 2 is not complete");
    },
  );

  Deno.test(
    `${splat}: wrong-step — freebie spend blocked before step 6`,
    OPTS,
    () => {
      const c = blank(splat, `${splat}-early-spend`);
      c.chargenStep = 5;
      const r = applySpend(c, "Willpower", "1");
      assertEquals(r.ok, false);
      assertStringIncludes(r.message, "Step 6");
    },
  );

  Deno.test(
    `${splat}: wrong-step — freebiesDone blocked before step 6`,
    OPTS,
    () => {
      const c = blank(splat, `${splat}-early-done`);
      c.chargenStep = 4;
      const r = applyFreebiesDone(c);
      assertEquals(r.ok, false);
      assertStringIncludes(r.message, "Finish Steps 1-5");
    },
  );

  Deno.test(
    `${splat}: over-budget freebie spend fails with need/have`,
    OPTS,
    () => {
      const c = toStep6(splat, `${splat}-over`, "Over Spender");
      c.freebiesRemaining = 1;
      // Attribute costs 5 freebies per dot.
      const r = applySpend(c, "Strength", "1");
      assertEquals(r.ok, false);
      assertStringIncludes(r.message, "Not enough freebies");
      assertStringIncludes(r.message, "need 5");
      assertStringIncludes(r.message, "have 1");
    },
  );

  Deno.test(
    `${splat}: direct set of pool traits blocked (must use spend)`,
    OPTS,
    () => {
      const c = toStep6(splat, `${splat}-pool-set`, "Pool Setter");
      const rage = applySet(c, "Rage", "3");
      assertEquals(rage.ok, false);
      assertStringIncludes(rage.message, "chargen/spend");

      const gnosis = applySet(c, "Gnosis", "2");
      assertEquals(gnosis.ok, false);
      assertStringIncludes(gnosis.message, "chargen/spend");

      const wp = applySet(c, "Willpower", "5");
      assertEquals(wp.ok, false);
      assertStringIncludes(wp.message, "chargen/spend");
    },
  );

  Deno.test(
    `${splat}: cannot spend freebies on non-freebie trait (renown)`,
    OPTS,
    () => {
      const c = toStep6(splat, `${splat}-renown`, "No Renown");
      const r = applySpend(c, "renown.glory", "1");
      assertEquals(r.ok, false);
      assertStringIncludes(r.message, "Cannot spend freebies");
    },
  );
}

// ---------------------------------------------------------------------------
// Splat-forbidden traits
// ---------------------------------------------------------------------------

Deno.test("mortal: gifts not applicable for this splat", OPTS, () => {
  const c = toStep6("mortal", "mortal-gift", "No Gifts");
  // Drop back to step 5 so gift apply is step-gated correctly after bgs done.
  c.chargenStep = 5;
  const r = applySet(c, "gift", "Persuasion");
  assertEquals(r.ok, false);
  assertStringIncludes(r.message, "Gifts not applicable");
});

Deno.test(
  "kinfolk: gifts blocked without breed/auspice/tribe slots",
  OPTS,
  () => {
    const c = toStep6("kinfolk", "kinfolk-gift", "Kin No Gift");
    c.chargenStep = 5;
    // Kinfolk has IKinfolkSplatExt (ext present) but no WTA breed/auspice/tribe
    // gift pools — engine requires those before gift auto-pick.
    const r = applySet(c, "gift", "Sense Wyrm");
    assertEquals(r.ok, false);
    assertStringIncludes(r.message, "breed, auspice, and tribe");
  },
);

Deno.test(
  "mortal: freebieTable omits gnosis — differs from kinfolk cost path",
  OPTS,
  () => {
    const mortal = SplatRegistry.get("mortal")!;
    const kinfolk = SplatRegistry.get("kinfolk")!;
    // Both freebiesCost fall back for missing keys, but kinfolk declares gnosis:2
    // and mortal does not — assert the table difference the path depends on.
    assertEquals(mortal.freebieTable.gnosis, undefined);
    assertEquals(kinfolk.freebieTable.gnosis, 2);
    assertEquals(freebiesCost(kinfolk, "gnosis", 1), 2);
    // Mortal still gets the default fallback (2) if somehow spent; the
    // distinction is the declared table + lack of initialGnosis ext.
    assertEquals(freebiesCost(mortal, "gnosis", 1), 2);
    assertEquals(mortal.ext, undefined);
    assertEquals(
      (kinfolk.ext as IKinfolkSplatExt).initialGnosis,
      1,
    );
  },
);

Deno.test("mortal: tribe set fails (no tribes on splat)", OPTS, () => {
  const c = blank("mortal", "mortal-tribe");
  // applyTribe short-circuits when splat has no tribes list.
  const r = applySet(c, "tribe", "Glass Walkers");
  assertEquals(r.ok, false);
  // Either "no tribes" (applyTribe) or empty-enum "not valid" depending on path.
  const okMsg = r.message.includes("no tribes") ||
    r.message.includes("not valid for tribe") ||
    r.message.includes("Unknown tribe");
  assertEquals(okMsg, true, r.message);
});

Deno.test("kinfolk: tribe set fails (no tribes on splat)", OPTS, () => {
  const c = blank("kinfolk", "kinfolk-tribe");
  const r = applySet(c, "tribe", "Glass Walkers");
  assertEquals(r.ok, false);
  const okMsg = r.message.includes("no tribes") ||
    r.message.includes("not valid for tribe") ||
    r.message.includes("Unknown tribe");
  assertEquals(okMsg, true, r.message);
});

Deno.test(
  "mortal: cannot raise rage via freebies beyond hard max message path",
  OPTS,
  () => {
    // Mortal has no seeded rage; spend still resolves the pool field.
    // Over-max is the hard failure when dots would exceed 10.
    const c = toStep6("mortal", "mortal-rage-max", "Rage Max");
    c.rage = 10;
    const r = applySpend(c, "Rage", "1");
    assertEquals(r.ok, false);
    assertStringIncludes(r.message, "cannot exceed");
  },
);

Deno.test("both: advance fails when current step incomplete", OPTS, () => {
  for (const splat of ["mortal", "kinfolk"] as const) {
    const c = blank(splat, `${splat}-adv-fail`);
    must(advanceStep(c).ok, "1->2");
    // Step 2 incomplete (no identity).
    const r = advanceStep(c);
    assertEquals(r.ok, false, splat);
    assertStringIncludes(r.message, "Step 2 is not complete");
  }
});
