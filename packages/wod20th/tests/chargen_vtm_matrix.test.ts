// tests/chargen_vtm_matrix.test.ts -- Per-clan VtM chargen matrix.
// Happy-path full chargen for every clan in splats/vtm/data/clans.ts:
// in-clan discipline picks, virtue/humanity allocations, blood pool /
// willpower, both generation resolution paths, and merit/flaw
// allow/reject rules where the engine enforces them (clan Discipline
// gate + Additional Discipline). Core engine only (no command layer).
import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert";

import "../splats/vtm/index.ts";
import {
  advanceStep,
  applyFreebiesDone,
  applyPriority,
  applySet,
  applySpend,
  seedVtmDerived,
} from "../core/chargen.ts";
import { validateStep } from "../core/validator.ts";
import { chargenDisciplineGate, hasAdditionalDiscipline } from "../core/xp.ts";
import type { IClanDef, IWoDChar } from "../core/types.ts";
import { VTM_CLANS } from "../splats/vtm/data/clans.ts";
import {
  applyGenerationPools,
  generationFromBgDots,
} from "../splats/vtm/data/generation.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

/** Common free-pick set when clan.disciplines is empty (Caitiff). */
const CAITIFF_PICKS = ["Potence", "Presence", "Celerity"] as const;

function blank(id: string): IWoDChar {
  return {
    id,
    playerId: `${id}-player`,
    splat: "vtm",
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
    willpower: 1,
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

// Steps 2-4 are splat-independent: identity, 7/5/3 attrs, 13/9/5 abils.
// Mirrors chargen_e2e_splats.test.ts driveSteps2to4.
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

/**
 * Allocate the 3 starting Discipline dots into clan Disciplines
 * (or free picks for Caitiff). Pattern: first 2, second 1 (or 1/1/1
 * when three names are available and first alone would leave slack).
 */
function allocateInClanDisciplines(c: IWoDChar, clan: IClanDef): string[] {
  const picks = clan.disciplines.length > 0
    ? [...clan.disciplines]
    : [...CAITIFF_PICKS];
  assert(picks.length >= 1, `${clan.id} needs at least one Discipline pick`);

  // Prefer 2 + 1 when two+ names exist; else dump all 3 on the first.
  const plan: Array<[string, number]> = [];
  if (picks.length === 1) {
    plan.push([picks[0]!, 3]);
  } else if (picks.length === 2) {
    plan.push([picks[0]!, 2], [picks[1]!, 1]);
  } else {
    plan.push([picks[0]!, 2], [picks[1]!, 1]);
  }

  const applied: string[] = [];
  for (const [name, dots] of plan) {
    const r = applySet(c, name, String(dots));
    must(r.ok, `${clan.id} disc ${name}=${dots}: ${r.message}`);
    assertEquals(c.disciplines?.[name], dots, `${clan.id}.${name}`);
    applied.push(name);
  }
  const total = Object.values(c.disciplines ?? {}).reduce((s, v) => s + v, 0);
  assertEquals(total, 3, `${clan.id} discipline total`);
  return applied;
}

/**
 * Virtue budget: base 1/1/1 from applyVtmClan + 7 allocation dots
 * → Conscience 3, Self-Control 3, Courage 4 (V20 p.80 pattern).
 * seedVtmDerived then sets WP = Courage, Humanity = Con + SC.
 */
function allocateVirtues(c: IWoDChar): void {
  must(applySet(c, "Conscience", "3").ok, "Conscience");
  must(applySet(c, "Self-Control", "3").ok, "Self-Control");
  must(applySet(c, "Courage", "4").ok, "Courage");
  seedVtmDerived(c);
  assertEquals(c.willpower, 4, "WP = Courage");
  assertEquals(c.humanity, 6, "Humanity = Con + SC");
  assertEquals(c.path, "Humanity");
}

/**
 * Step 5 backgrounds (5 dots). Optional Generation dots exercise the
 * generationFromBgDots path via seedVtmDerived on BG set.
 */
function allocateBackgrounds(
  c: IWoDChar,
  opts: { generationDots?: number } = {},
): void {
  const genDots = opts.generationDots ?? 0;
  const rest = 5 - genDots;
  assert(rest >= 0, "generationDots must be <= 5");
  if (genDots > 0) {
    must(applySet(c, "Generation", String(genDots)).ok, "Generation bg");
  }
  // Split remaining across Allies / Contacts / Resources.
  const allies = Math.min(2, rest);
  const contacts = Math.min(2, Math.max(0, rest - allies));
  const resources = Math.max(0, rest - allies - contacts);
  if (allies > 0) must(applySet(c, "Allies", String(allies)).ok, "Allies");
  if (contacts > 0) {
    must(applySet(c, "Contacts", String(contacts)).ok, "Contacts");
  }
  if (resources > 0) {
    must(applySet(c, "Resources", String(resources)).ok, "Resources");
  }
  const bgTotal = Object.values(c.backgrounds).reduce((s, v) => s + v, 0);
  assertEquals(bgTotal, 5, "bg total 5");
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

/**
 * Prep through clan + steps 2-4 so step-5+ gates (merits, disciplines,
 * backgrounds) pass. Leaves chargenStep at 5.
 */
function prepToStep5(c: IWoDChar, clanId: string, name: string): void {
  must(applySet(c, "clan", clanId).ok, `clan=${clanId}`);
  assertEquals(validateStep(c, 1).complete, true, issues(c, 1));
  must(advanceStep(c).ok, "advance 1->2");
  driveSteps2to4(c, name);
  assertEquals(c.chargenStep, 5);
}

/** Full happy path for one clan → step-6 submit-ready. */
function driveClanFullPath(
  clan: IClanDef,
  opts: { generationDots?: number } = {},
): IWoDChar {
  const c = blank(`matrix-${clan.id}`);
  assertEquals(validateStep(c, 1).complete, false, "clan missing");
  must(applySet(c, "clan", clan.id).ok, `clan=${clan.id}`);
  assertEquals(c.clan, clan.id);
  assertEquals(c.generation, 13, "default gen 13");
  assertEquals(c.bloodMax, 10, "default bloodMax 10");
  assertEquals(c.bloodPerTurn, 1);
  assertEquals(validateStep(c, 1).complete, true, issues(c, 1));
  must(advanceStep(c).ok, "advance 1->2");

  driveSteps2to4(c, `${clan.displayName} Tester`);

  // Step 5: disciplines + virtues + backgrounds.
  allocateInClanDisciplines(c, clan);
  allocateVirtues(c);
  allocateBackgrounds(c, opts);
  seedVtmDerived(c);

  // Virtue/humanity/blood assertions while still on step 5 (advance into
  // step 6 calls seedPools which resets WP to splat.initialWillpower).
  assertEquals(c.willpower, 4, "WP = Courage (step 5)");
  assertEquals(c.humanity, 6, "Humanity = Con + SC");
  if (opts.generationDots !== undefined && opts.generationDots > 0) {
    const expectedGen = generationFromBgDots(opts.generationDots);
    assertEquals(c.generation, expectedGen, "gen from BG dots");
    const pools = applyGenerationPools(expectedGen);
    assertEquals(c.bloodMax, pools.bloodMax, "bloodMax from gen");
    assertEquals(c.bloodPerTurn, pools.bloodPerTurn, "bloodPerTurn from gen");
    // bloodPool only auto-fills upward when undefined or over max;
    // raising gen leaves the prior pool, so just bound it.
    assert(
      (c.bloodPool ?? 0) <= pools.bloodMax,
      `bloodPool ${c.bloodPool} <= bloodMax ${pools.bloodMax}`,
    );
  } else {
    assertEquals(c.generation, 13);
    assertEquals(c.bloodMax, 10);
  }

  assertEquals(validateStep(c, 5).complete, true, issues(c, 5));
  must(advanceStep(c).ok, "advance 5->6");
  assertEquals(c.chargenStep, 6);

  // Re-derive VtM pools after seedPools clobber on step-6 entry.
  seedVtmDerived(c);
  assertEquals(c.willpower, 4, "WP restored from Courage");

  // Freebie spend so the bank moves, then confirm done.
  must(applySpend(c, "Willpower", "1").ok, "freebie WP");
  assertEquals(c.willpower, 5);
  assertEquals(c.freebiesRemaining < 15, true);
  finishFreebies(c);
  return c;
}

// ---------------------------------------------------------------------------
// Per-clan happy paths (every entry in VTM_CLANS)
// ---------------------------------------------------------------------------

assert(
  VTM_CLANS.length >= 14,
  `expected full clan catalog, got ${VTM_CLANS.length}`,
);

for (const clan of VTM_CLANS) {
  Deno.test(
    `matrix: ${clan.id} full chargen to submit-ready`,
    OPTS,
    () => {
      const c = driveClanFullPath(clan);
      assertEquals(c.clan, clan.id);
      assertEquals(c.status, "submitted");
      assertEquals(c.chargenStep, 6);
      // In-clan (or free-pick) disciplines stuck.
      const discNames = Object.keys(c.disciplines ?? {}).filter(
        (n) => (c.disciplines?.[n] ?? 0) > 0,
      );
      assert(discNames.length >= 1, "at least one discipline");
      if (clan.disciplines.length > 0) {
        for (const n of discNames) {
          assert(
            clan.disciplines.some((d) => d.toLowerCase() === n.toLowerCase()),
            `${clan.id} out-of-clan disc ${n} without Additional Discipline`,
          );
        }
      }
    },
  );
}

// ---------------------------------------------------------------------------
// Generation resolution paths
// ---------------------------------------------------------------------------

Deno.test(
  "matrix: generationFromBgDots path (BG Generation dots)",
  OPTS,
  () => {
    // Pure table first.
    assertEquals(generationFromBgDots(0), 13);
    assertEquals(generationFromBgDots(1), 12);
    assertEquals(generationFromBgDots(2), 11);
    assertEquals(generationFromBgDots(5), 8);

    // Live draft: Generation BG dots → seedVtmDerived updates gen + bloodMax.
    const live = blank("matrix-gen-bg-live");
    prepToStep5(live, "brujah", "Gen BG Live");
    must(applySet(live, "Generation", "2").ok, "Generation=2");
    assertEquals(live.generation, 11);
    assertEquals(live.bloodMax, 12);
    assertEquals(live.bloodPerTurn, 1);
    // bloodPool only fills when undefined/over-max; prior 10 stays.
    assertEquals(live.bloodPool, 10);
    assert((live.bloodPool ?? 0) <= live.bloodMax!);

    // Full chargen with Generation 2 → gen 11, bloodMax 12 survives to submit.
    const brujah = VTM_CLANS.find((c) => c.id === "brujah")!;
    const c = driveClanFullPath(brujah, { generationDots: 2 });
    assertEquals(c.generation, 11);
    assertEquals(c.bloodMax, 12);
    assertEquals(c.bloodPerTurn, 1);
    assertEquals(c.backgrounds["Generation"], 2);
    assert((c.bloodPool ?? 0) <= 12);
  },
);

Deno.test("matrix: explicit applyGenerationPools path", OPTS, () => {
  // Pure function covers the whole table; sample a few rows.
  const g13 = applyGenerationPools(13);
  assertEquals(g13.bloodMax, 10);
  assertEquals(g13.bloodPerTurn, 1);
  assertEquals(g13.traitMax, 5);

  const g11 = applyGenerationPools(11);
  assertEquals(g11.bloodMax, 12);
  assertEquals(g11.bloodPerTurn, 1);
  assertEquals(g11.traitMax, 5);

  const g8 = applyGenerationPools(8);
  assertEquals(g8.bloodMax, 15);
  assertEquals(g8.bloodPerTurn, 3);
  assertEquals(g8.traitMax, 5);

  const g7 = applyGenerationPools(7);
  assertEquals(g7.bloodMax, 20);
  assertEquals(g7.bloodPerTurn, 4);
  assertEquals(g7.traitMax, 6);

  // Explicit path applied onto a live draft (no BG Generation).
  const c = blank("matrix-gen-explicit");
  must(applySet(c, "clan", "ventrue").ok, "clan");
  assertEquals(c.generation, 13);
  assertEquals(c.bloodMax, 10);

  const pools = applyGenerationPools(9);
  c.generation = 9;
  c.bloodMax = pools.bloodMax;
  c.bloodPerTurn = pools.bloodPerTurn;
  c.bloodPool = pools.bloodMax;
  assertEquals(c.bloodMax, 14);
  assertEquals(c.bloodPerTurn, 2);
  assertEquals(c.bloodPool, 14);

  // seedVtmDerived without Generation BG re-asserts default 13 pools
  // unless BG dots are present -- document that BG path wins via seed.
  c.backgrounds = {};
  seedVtmDerived(c);
  assertEquals(c.generation, 13);
  assertEquals(c.bloodMax, 10);
});

Deno.test(
  "matrix: generation BG dots re-seed pools across the 0-5 range",
  OPTS,
  () => {
    const c = blank("matrix-gen-sweep");
    prepToStep5(c, "toreador", "Gen Sweep");
    // Dots 0 = no Generation BG (default gen 13 from clan seed).
    assertEquals(c.generation, 13);
    assertEquals(c.bloodMax, 10);
    for (let dots = 1; dots <= 5; dots++) {
      must(applySet(c, "Generation", String(dots)).ok, `Generation=${dots}`);
      const gen = generationFromBgDots(dots);
      assertEquals(c.generation, gen, `dots ${dots} -> gen`);
      const pools = applyGenerationPools(gen);
      assertEquals(c.bloodMax, pools.bloodMax, `dots ${dots} bloodMax`);
      assertEquals(
        c.bloodPerTurn,
        pools.bloodPerTurn,
        `dots ${dots} bloodPerTurn`,
      );
    }
    // Clearing Generation (0) returns to base 13.
    must(applySet(c, "Generation", "0").ok, "Generation=0 clear");
    assertEquals(c.generation, 13);
    assertEquals(c.bloodMax, 10);
  },
);

// ---------------------------------------------------------------------------
// Merit / flaw allow-reject (clan-gated where the engine enforces it)
// ---------------------------------------------------------------------------

Deno.test(
  "matrix: out-of-clan discipline rejected without Additional Discipline",
  OPTS,
  () => {
    const c = blank("matrix-ooc-reject");
    prepToStep5(c, "brujah", "OOC Reject");
    // Brujah in-clan: Celerity, Potence, Presence -- Necromancy is out.
    const gate = chargenDisciplineGate(c, "Necromancy");
    assertEquals(gate.ok, false);
    assertStringIncludes(gate.message!, "Brujah");
    assertStringIncludes(gate.message!, "Additional Discipline");
    const r = applySet(c, "Necromancy", "1");
    assertEquals(r.ok, false);
    assertEquals(c.disciplines?.["Necromancy"], undefined);
  },
);

Deno.test(
  "matrix: Additional Discipline merit allows exactly one out-of-clan",
  OPTS,
  () => {
    const c = blank("matrix-adddisc");
    prepToStep5(c, "ventrue", "Add Disc");
    // Merits require step 4 complete (gate in applySet).
    must(applySet(c, "merit", "Additional Discipline").ok, "merit");
    assert(hasAdditionalDiscipline(c));
    assertEquals(c.merits?.["Additional Discipline"], 5);
    assertEquals(c.freebiesRemaining, 10);

    // First OOC pick allowed.
    must(applySet(c, "Necromancy", "1").ok, "Necromancy via merit");
    assertEquals(c.disciplines?.["Necromancy"], 1);

    // Second, different OOC pick rejected.
    const g2 = chargenDisciplineGate(c, "Protean");
    assertEquals(g2.ok, false);
    assertStringIncludes(g2.message!, "Necromancy");
    const r2 = applySet(c, "Protean", "1");
    assertEquals(r2.ok, false);

    // In-clan still fine.
    must(applySet(c, "Dominate", "2").ok, "in-clan Dominate");
  },
);

Deno.test(
  "matrix: Caitiff free-picks any Discipline and is flagged for ST",
  OPTS,
  () => {
    const c = blank("matrix-caitiff-gate");
    prepToStep5(c, "caitiff", "Caitiff Free");
    assertEquals(chargenDisciplineGate(c, "Vicissitude").ok, true);
    assertEquals(chargenDisciplineGate(c, "Thaumaturgy").ok, true);
    must(applySet(c, "Vicissitude", "2").ok, "Vicissitude");
    assertStringIncludes(c.staffNotes, "Caitiff free-pick");
    must(applySet(c, "Thaumaturgy", "1").ok, "Thaumaturgy");
    // Marker appended once, not per pick.
    assertEquals(c.staffNotes.split("Caitiff free-pick").length - 1, 1);
  },
);

Deno.test(
  "matrix: Clan Friendship merit requires clan detail; bare reject",
  OPTS,
  () => {
    const c = blank("matrix-clan-friend");
    prepToStep5(c, "malkavian", "Clan Friend");
    const bare = applySet(c, "merit", "Clan Friendship");
    assertEquals(bare.ok, false);
    assertStringIncludes(bare.message!.toLowerCase(), "clan");
    must(
      applySet(c, "merit", "Clan Friendship: Brujah").ok,
      "Clan Friendship detail",
    );
    assertEquals(c.merits?.["Clan Friendship (Brujah)"], 4);
  },
);

Deno.test(
  "matrix: generic merit allow + flaw allow/reject (unknown + cap)",
  OPTS,
  () => {
    const c = blank("matrix-mf-generic");
    prepToStep5(c, "gangrel", "Merit Flaw");
    must(applySet(c, "merit", "Acute Sense").ok, "merit Acute Sense");
    assertEquals(c.merits?.["Acute Sense"], 1);
    assertEquals(c.freebiesRemaining, 14);

    must(applySet(c, "flaw", "Dark Secret").ok, "flaw Dark Secret");
    assertEquals(c.flaws?.["Dark Secret"], 1);
    assertEquals(c.freebiesRemaining, 15); // +1 from flaw

    must(applySet(c, "flaw", "Enemy").ok, "Enemy");
    assertEquals(c.flaws?.["Enemy"], 1);

    // Unknown flaw rejects.
    const unknown = applySet(c, "flaw", "Not A Real Flaw");
    assertEquals(unknown.ok, false);
    assertStringIncludes(unknown.message!, "Unknown flaw");

    // Cap: pile cheap 1-pt flaws until room is full, then reject.
    // Dark Secret + Enemy = 2; need 5 more to hit the 7-pt cap.
    const cheap = [
      "Impatient",
      "Shy",
      "Soft-Hearted",
      "Speech Impediment",
      "Nightmares",
    ];
    for (const f of cheap) {
      must(applySet(c, "flaw", f).ok, `flaw ${f}`);
    }
    const total = Object.values(c.flaws ?? {}).reduce((s, v) => s + v, 0);
    assertEquals(total, 7, "flaw cap filled");
    const over = applySet(c, "flaw", "Hard of Hearing");
    assertEquals(over.ok, false);
    assertStringIncludes(over.message!, "exceeding");
  },
);

// ---------------------------------------------------------------------------
// Smoke: every clan id is reachable via applySet and seeds defaults
// ---------------------------------------------------------------------------

Deno.test("matrix: every clan seeds virtues/generation defaults", OPTS, () => {
  for (const clan of VTM_CLANS) {
    const c = blank(`seed-${clan.id}`);
    // Enum accepts id (or case-insensitive display for single-token names).
    const r = applySet(c, "clan", clan.id);
    must(r.ok, `clan ${clan.id}: ${r.message}`);
    assertEquals(c.clan, clan.id);
    assertEquals(c.generation, 13);
    assertEquals(c.path, "Humanity");
    assertExistsVirtues(c);
    assertEquals(c.bloodMax, 10);
    assertEquals(c.bloodPerTurn, 1);
    assertEquals(c.willpower, 1); // Courage base 1
    assertEquals(c.humanity, 2); // 1+1
  }
});

function assertExistsVirtues(c: IWoDChar): void {
  assert(c.virtues, "virtues seeded");
  assertEquals(c.virtues!["Conscience"], 1);
  assertEquals(c.virtues!["Self-Control"], 1);
  assertEquals(c.virtues!["Courage"], 1);
}
