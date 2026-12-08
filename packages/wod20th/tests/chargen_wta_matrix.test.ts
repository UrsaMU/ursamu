// tests/chargen_wta_matrix.test.ts -- Full WtA chargen matrix:
// every breed × every auspice (fixed safe tribe) + representative tribe
// sample, gift slot auto-picks, rage/gnosis seeding, and step-1 negatives.
// Core engine only (no command layer).
import { assertEquals, assertStringIncludes } from "jsr:@std/assert";

import "../splats/wta/index.ts";
import {
  advanceStep,
  applyFreebiesDone,
  applyPriority,
  applySet,
  applySpend,
} from "../core/chargen.ts";
import { validateStep } from "../core/validator.ts";
import type { IWoDChar } from "../core/types.ts";
import { WTA_BREEDS } from "../splats/wta/data/breeds.ts";
import { WTA_AUSPICES } from "../splats/wta/data/auspices.ts";
import { WTA_TRIBES } from "../splats/wta/data/tribes.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

/** Safe default tribe: no breed restriction, no required backgrounds. */
const SAFE_TRIBE = "children-of-gaia";

/** Representative tribe sample covering restrictions / required bgs. */
const TRIBE_SAMPLE = [
  "children-of-gaia",
  "wendigo",
  "bone-gnawers",
  "fianna",
  "glass-walkers",
  "shadow-lords",
  "uktena",
  "silver-fangs", // requires Pure Breed >= 3
  "red-talons", // breedRestriction: metis|lupus
] as const;

function blank(id: string): IWoDChar {
  return {
    id,
    playerId: `${id}-player`,
    splat: "wta",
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

function breedDef(id: string) {
  const d = WTA_BREEDS.find((b) => b.id === id);
  if (!d) throw new Error(`missing breed ${id}`);
  return d;
}

function auspiceDef(id: string) {
  const d = WTA_AUSPICES.find((a) => a.id === id);
  if (!d) throw new Error(`missing auspice ${id}`);
  return d;
}

function tribeDef(id: string) {
  const d = WTA_TRIBES.find((t) => t.id === id);
  if (!d) throw new Error(`missing tribe ${id}`);
  return d;
}

/** Pick first gift in the pool (explicit slot avoids cross-pool ambiguity). */
function firstGift(list: string[]): string {
  if (!list.length) throw new Error("empty gift pool");
  return list[0];
}

function driveSteps2to4(c: IWoDChar, name: string): void {
  must(applySet(c, "fullName", name).ok, "fullName");
  must(applySet(c, "age", "24").ok, "age");
  must(applySet(c, "concept", "Matrix Tester").ok, "concept");
  must(applySet(c, "nature", "Survivor").ok, "nature");
  must(applySet(c, "demeanor", "Loner").ok, "demeanor");
  assertEquals(validateStep(c, 2).complete, true, issues(c, 2));
  must(advanceStep(c).ok, "advance 2->3");

  must(applyPriority(c, "attrs", "physical/mental/social").ok, "attr pri");
  // physical 7 extras: Str 3 Dex 4 Sta 3 → 2+3+2=7
  must(applySet(c, "Strength", "3").ok, "str");
  must(applySet(c, "Dexterity", "4").ok, "dex");
  must(applySet(c, "Stamina", "3").ok, "sta");
  // mental 5: Per 3 Int 2 Wits 3 → 2+1+2=5
  must(applySet(c, "Perception", "3").ok, "per");
  must(applySet(c, "Intelligence", "2").ok, "int");
  must(applySet(c, "Wits", "3").ok, "wits");
  // social 3: Cha 2 Man 2 App 2 → 1+1+1=3
  must(applySet(c, "Charisma", "2").ok, "cha");
  must(applySet(c, "Manipulation", "2").ok, "man");
  must(applySet(c, "Appearance", "2").ok, "app");
  assertEquals(validateStep(c, 3).complete, true, issues(c, 3));
  must(advanceStep(c).ok, "advance 3->4");

  must(
    applyPriority(c, "abilities", "talents/skills/knowledges").ok,
    "abil pri",
  );
  // talents 13
  must(applySet(c, "Alertness", "3").ok, "alert");
  must(applySet(c, "Brawl", "3").ok, "brawl");
  must(applySet(c, "Athletics", "2").ok, "ath");
  must(applySet(c, "Primal-Urge", "3").ok, "pu");
  must(applySet(c, "Empathy", "2").ok, "emp");
  // skills 9
  must(applySet(c, "Stealth", "3").ok, "ste");
  must(applySet(c, "Survival", "3").ok, "sur");
  must(applySet(c, "Melee", "2").ok, "mel");
  must(applySet(c, "Animal-Ken", "1").ok, "ak");
  // knowledges 5
  must(applySet(c, "Occult", "2").ok, "occ");
  must(applySet(c, "Rituals", "2").ok, "rit");
  must(applySet(c, "Enigmas", "1").ok, "eni");
  assertEquals(validateStep(c, 4).complete, true, issues(c, 4));
  must(advanceStep(c).ok, "advance 4->5");
}

/**
 * Drive step 5 (bgs + gifts + ragabash renown flex) and step 6 freebies
 * through submit-ready. Asserts rage/gnosis/willpower/gifts.
 */
function finishWtaPath(
  c: IWoDChar,
  breedId: string,
  auspiceId: string,
  tribeId: string,
): void {
  const b = breedDef(breedId);
  const a = auspiceDef(auspiceId);
  const t = tribeDef(tribeId);

  // Backgrounds: 5 dots. Silver Fangs require Pure Breed >= 3.
  if (tribeId === "silver-fangs") {
    must(applySet(c, "Pure Breed", "3").ok, "pure breed");
    must(applySet(c, "Allies", "2").ok, "allies");
  } else {
    must(applySet(c, "Allies", "2").ok, "allies");
    must(applySet(c, "Totem", "2").ok, "totem");
    must(applySet(c, "Contacts", "1").ok, "contacts");
  }

  // Explicit slot picks: one gift from each source (avoids cross-pool ambiguity).
  const breedGift = firstGift(b.beginningGifts);
  const auspiceGift = firstGift(a.beginningGifts);
  const tribeGift = firstGift(t.beginningGifts);
  must(applySet(c, "gifts.breed", breedGift).ok, `gift breed=${breedGift}`);
  must(
    applySet(c, "gifts.auspice", auspiceGift).ok,
    `gift auspice=${auspiceGift}`,
  );
  must(applySet(c, "gifts.tribe", tribeGift).ok, `gift tribe=${tribeGift}`);

  // Ragabash renownFlex: engine seeds {0,0,0}; validator requires total 1.
  if (a.renownFlex) {
    must(applySet(c, "renown.glory", "1").ok, "ragabash renown");
  }

  assertEquals(
    validateStep(c, 5).complete,
    true,
    issues(c, 5),
  );
  must(advanceStep(c).ok, "advance 5->6");
  assertEquals(c.chargenStep, 6);

  // Rage / gnosis / willpower seeded from tables at step 1 must still hold.
  assertEquals(c.rage, a.initialRage, `rage for ${auspiceId}`);
  assertEquals(c.gnosis, b.initialGnosis, `gnosis for ${breedId}`);
  assertEquals(c.willpower, t.initialWillpower, `wp for ${tribeId}`);
  assertEquals(c.gifts?.[0], breedGift);
  assertEquals(c.gifts?.[1], auspiceGift);
  assertEquals(c.gifts?.[2], tribeGift);

  // Freebie spend on rage/gnosis (budget check) then /done.
  const before = c.freebiesRemaining;
  must(applySpend(c, "Rage", "1").ok, "spend rage");
  must(applySpend(c, "Gnosis", "1").ok, "spend gnosis");
  assertEquals(c.freebiesRemaining < before, true, "freebies decreased");
  assertEquals(c.rage, a.initialRage + 1);
  assertEquals(c.gnosis, b.initialGnosis + 1);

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

/** Full 6-step path for one breed/auspice/tribe triple. */
function runFullPath(
  breedId: string,
  auspiceId: string,
  tribeId: string,
): IWoDChar {
  const id = `wta-${breedId}-${auspiceId}-${tribeId}`;
  const c = blank(id);

  must(applySet(c, "breed", breedId).ok, `breed=${breedId}`);
  must(applySet(c, "auspice", auspiceId).ok, `auspice=${auspiceId}`);
  must(applySet(c, "tribe", tribeId).ok, `tribe=${tribeId}`);
  if (breedId === "metis") {
    must(applySet(c, "deformity", "Crooked spine").ok, "deformity");
  }

  // Seeded pools right after step 1.
  assertEquals(c.rage, auspiceDef(auspiceId).initialRage);
  assertEquals(c.gnosis, breedDef(breedId).initialGnosis);
  assertEquals(c.willpower, tribeDef(tribeId).initialWillpower);

  assertEquals(validateStep(c, 1).complete, true, issues(c, 1));
  must(advanceStep(c).ok, "advance 1->2");

  driveSteps2to4(c, `${breedId} ${auspiceId}`);
  finishWtaPath(c, breedId, auspiceId, tribeId);
  return c;
}

// ---------------------------------------------------------------------------
// Breed × auspice matrix (fixed safe tribe)
// ---------------------------------------------------------------------------

for (const breed of WTA_BREEDS) {
  for (const auspice of WTA_AUSPICES) {
    Deno.test(
      {
        name:
          `wta matrix: ${breed.id} × ${auspice.id} × ${SAFE_TRIBE} → submit-ready`,
        ...OPTS,
      },
      () => {
        const c = runFullPath(breed.id, auspice.id, SAFE_TRIBE);
        assertEquals(c.breed, breed.id);
        assertEquals(c.auspice, auspice.id);
        assertEquals(c.tribe, SAFE_TRIBE);
        assertEquals(c.gifts?.length, 3);
      },
    );
  }
}

// ---------------------------------------------------------------------------
// Representative tribe sample (fixed homid + theurge, except red-talons)
// ---------------------------------------------------------------------------

for (const tribeId of TRIBE_SAMPLE) {
  const tribe = tribeDef(tribeId);
  // Red Talons reject homid; use lupus for that cell.
  const breedId = tribe.breedRestriction?.includes("lupus") ? "lupus" : "homid";
  const auspiceId = "theurge";

  Deno.test(
    {
      name:
        `wta tribe sample: ${breedId} × ${auspiceId} × ${tribeId} → submit-ready`,
      ...OPTS,
    },
    () => {
      const c = runFullPath(breedId, auspiceId, tribeId);
      assertEquals(c.tribe, tribeId);
      // Freebies raised rage/gnosis only; willpower stays at tribe seed.
      assertEquals(c.willpower, tribe.initialWillpower);
    },
  );
}

// ---------------------------------------------------------------------------
// Gift auto-pick (gift=<name>) fills each slot source
// ---------------------------------------------------------------------------

Deno.test(
  "wta gifts: gift= auto-picks breed / auspice / tribe slots",
  OPTS,
  () => {
    const c = blank("wta-gift-auto");
    must(applySet(c, "breed", "homid").ok, "breed");
    must(applySet(c, "auspice", "theurge").ok, "auspice");
    must(applySet(c, "tribe", "wendigo").ok, "tribe");
    assertEquals(validateStep(c, 1).complete, true, issues(c, 1));
    must(advanceStep(c).ok, "1->2");
    driveSteps2to4(c, "Gift Auto");

    must(applySet(c, "Allies", "2").ok, "allies");
    must(applySet(c, "Totem", "2").ok, "totem");
    must(applySet(c, "Contacts", "1").ok, "contacts");

    // Unique-to-pool gifts so auto-pick cannot cross-fill.
    must(applySet(c, "gift", "Persuasion").ok, "breed gift"); // homid
    must(applySet(c, "gift", "Mother's Touch").ok, "auspice gift"); // theurge
    must(applySet(c, "gift", "Call the Breeze").ok, "tribe gift"); // wendigo

    assertEquals(c.gifts?.[0], "Persuasion");
    assertEquals(c.gifts?.[1], "Mother's Touch");
    assertEquals(c.gifts?.[2], "Call the Breeze");
    assertEquals(validateStep(c, 5).complete, true, issues(c, 5));
  },
);

Deno.test(
  "wta gifts: rejects gift outside starting pools",
  OPTS,
  () => {
    const c = blank("wta-gift-bad");
    must(applySet(c, "breed", "homid").ok, "breed");
    must(applySet(c, "auspice", "ahroun").ok, "auspice");
    must(applySet(c, "tribe", "fianna").ok, "tribe");
    assertEquals(validateStep(c, 1).complete, true);
    must(advanceStep(c).ok, "1->2");
    driveSteps2to4(c, "Gift Bad");
    must(applySet(c, "Allies", "5").ok, "bgs");

    // Mother's Touch is theurge/children-of-gaia — not in this triple's pools.
    const r = applySet(c, "gift", "Mother's Touch");
    assertEquals(r.ok, false);
    assertStringIncludes(r.message, "starting gift");
  },
);

// ---------------------------------------------------------------------------
// Rage / gnosis seed matrix (unit-level, no full path)
// ---------------------------------------------------------------------------

Deno.test("wta seeds: every breed sets initialGnosis", OPTS, () => {
  for (const b of WTA_BREEDS) {
    const c = blank(`seed-breed-${b.id}`);
    must(applySet(c, "breed", b.id).ok, b.id);
    assertEquals(c.gnosis, b.initialGnosis, b.id);
  }
});

Deno.test("wta seeds: every auspice sets initialRage", OPTS, () => {
  for (const a of WTA_AUSPICES) {
    const c = blank(`seed-auspice-${a.id}`);
    must(applySet(c, "auspice", a.id).ok, a.id);
    assertEquals(c.rage, a.initialRage, a.id);
  }
});

Deno.test("wta seeds: every tribe sets initialWillpower", OPTS, () => {
  for (const t of WTA_TRIBES) {
    const c = blank(`seed-tribe-${t.id}`);
    must(applySet(c, "tribe", t.id).ok, t.id);
    assertEquals(c.willpower, t.initialWillpower, t.id);
  }
});

// ---------------------------------------------------------------------------
// Step-1 enum validation + invalid values
// ---------------------------------------------------------------------------

Deno.test("wta step1: rejects invalid breed / auspice / tribe", OPTS, () => {
  const c = blank("wta-invalid");

  const badBreed = applySet(c, "breed", "dragon");
  assertEquals(badBreed.ok, false);
  assertStringIncludes(badBreed.message.toLowerCase(), "dragon");

  const badAuspice = applySet(c, "auspice", "moonchild");
  assertEquals(badAuspice.ok, false);
  assertStringIncludes(badAuspice.message.toLowerCase(), "moonchild");

  const badTribe = applySet(c, "tribe", "XYZTribe");
  assertEquals(badTribe.ok, false);
  assertStringIncludes(badTribe.message, "Unknown tribe");

  // Still incomplete without valid picks.
  assertEquals(validateStep(c, 1).complete, false);
});

Deno.test("wta step1: metis without deformity is incomplete", OPTS, () => {
  const c = blank("wta-metis-nodeform");
  must(applySet(c, "breed", "metis").ok, "breed");
  must(applySet(c, "auspice", "philodox").ok, "auspice");
  must(applySet(c, "tribe", "uktena").ok, "tribe");
  assertEquals(validateStep(c, 1).complete, false);
  assertStringIncludes(issues(c, 1).toLowerCase(), "deformity");

  must(applySet(c, "deformity", "Withered arm").ok, "deformity");
  assertEquals(validateStep(c, 1).complete, true, issues(c, 1));
});

Deno.test(
  "wta step1: red-talons rejects homid, accepts lupus",
  OPTS,
  () => {
    const bad = blank("wta-rt-homid");
    must(applySet(bad, "breed", "homid").ok, "breed");
    must(applySet(bad, "auspice", "ahroun").ok, "auspice");
    must(applySet(bad, "tribe", "red-talons").ok, "tribe");
    assertEquals(validateStep(bad, 1).complete, false);
    assertStringIncludes(issues(bad, 1), "Red Talons");

    const ok = blank("wta-rt-lupus");
    must(applySet(ok, "breed", "lupus").ok, "breed");
    must(applySet(ok, "auspice", "ahroun").ok, "auspice");
    must(applySet(ok, "tribe", "red-talons").ok, "tribe");
    assertEquals(validateStep(ok, 1).complete, true, issues(ok, 1));
  },
);

Deno.test(
  "wta step5: silver-fangs require Pure Breed >= 3",
  OPTS,
  () => {
    const c = blank("wta-sf-pure");
    must(applySet(c, "breed", "homid").ok, "breed");
    must(applySet(c, "auspice", "galliard").ok, "auspice");
    must(applySet(c, "tribe", "silver-fangs").ok, "tribe");
    must(advanceStep(c).ok, "1->2");
    driveSteps2to4(c, "Silver Fang");

    // 5 dots without Pure Breed → incomplete
    must(applySet(c, "Allies", "2").ok, "allies");
    must(applySet(c, "Totem", "2").ok, "totem");
    must(applySet(c, "Contacts", "1").ok, "contacts");
    must(applySet(c, "gifts.breed", "Persuasion").ok, "g breed");
    must(applySet(c, "gifts.auspice", "Beast Speech").ok, "g auspice");
    must(applySet(c, "gifts.tribe", "Eye of the Falcon").ok, "g tribe");
    assertEquals(validateStep(c, 5).complete, false);
    assertStringIncludes(issues(c, 5), "Pure Breed");

    // Fix: Pure Breed 3 + Allies 2
    must(applySet(c, "Totem", "0").ok, "clear totem");
    must(applySet(c, "Contacts", "0").ok, "clear contacts");
    must(applySet(c, "Pure Breed", "3").ok, "pure breed");
    assertEquals(validateStep(c, 5).complete, true, issues(c, 5));
  },
);

// Sanity: data tables match expected counts for the matrix.
Deno.test("wta data: 3 breeds, 5 auspices, 13 tribes", OPTS, () => {
  assertEquals(WTA_BREEDS.length, 3);
  assertEquals(WTA_AUSPICES.length, 5);
  assertEquals(WTA_TRIBES.length, 13);
  assertEquals(
    WTA_BREEDS.map((b) => b.id).sort().join(","),
    "homid,lupus,metis",
  );
  assertEquals(
    WTA_AUSPICES.map((a) => a.id).sort().join(","),
    "ahroun,galliard,philodox,ragabash,theurge",
  );
});
