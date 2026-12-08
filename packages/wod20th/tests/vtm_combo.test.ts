// tests/vtm_combo.test.ts -- VtM combination disciplines: catalog integrity,
// prereq eligibility (incl. anyOf alternatives and non-Kindred refusal), XP
// cost formula (3 x sum of prereq levels, book overrides), learn/forget
// round-trips, and activation preflight (unknown slug, unlearned, rolls,
// blood costs, per-turn Blood limit, regain effect).
import { assert, assertEquals, assertFalse, assertThrows } from "@std/assert";
import { describe, it } from "jsr:@std/testing@^1.0.0/bdd";

import {
  activateComboDiscipline,
  canLearnComboDiscipline,
  comboDisciplineXpCost,
  eligibleComboDisciplines,
  forgetComboDiscipline,
  formatPrereqSet,
  getComboDiscipline,
  knowsComboDiscipline,
  learnComboDiscipline,
  prereqsMet,
} from "../core/comboDisciplines.ts";
import { VTM_COMBO_DISCIPLINES } from "../splats/vtm/data/comboDisciplines.ts";
import type { IComboDisciplineDef, IWoDChar } from "../core/types.ts";

function mk(over: Partial<IWoDChar> = {}): IWoDChar {
  const now = Date.now();
  return {
    id: "v1",
    playerId: "p1",
    splat: "vtm",
    status: "approved",
    chargenStep: 6,
    concept: "x",
    attributePriority: ["", "", ""],
    attributes: {
      Strength: 3,
      Dexterity: 3,
      Stamina: 3,
      Charisma: 3,
      Manipulation: 3,
      Appearance: 3,
      Perception: 3,
      Intelligence: 2,
      Wits: 2,
    },
    attributeSpecialties: {},
    abilityPriority: ["", "", ""],
    abilities: {
      Alertness: 3,
      AnimalKen: 3 as unknown as never, // replaced below
    } as unknown as IWoDChar["abilities"],
    abilitySpecialties: {},
    backgrounds: {},
    willpower: 6,
    willpowerCurrent: 6,
    freebiesRemaining: 0,
    freebiesLog: [],
    xpTotal: 100,
    xpSpent: 0,
    notes: [],
    staffNotes: "",
    statLog: [],
    createdAt: now,
    updatedAt: now,
    clan: "brujah",
    generation: 12,
    bloodMax: 11,
    bloodPool: 10,
    bloodPerTurn: 2,
    disciplines: { Animalism: 3, Dominate: 3 },
    virtues: { Conscience: 3, "Self-Control": 3, Courage: 3 },
    health: {
      boxes: [""],
      penalties: [],
    } as unknown as IWoDChar["health"],
    ...over,
  };
}

// Abilities needed by the roll pools used across the catalog.
function withRollAbilities(
  pred: Partial<IWoDChar>,
): IWoDChar {
  return mk({
    ...pred,
    abilities: {
      // (IWoDChar abilities keys are the VtM 30; keep a working subset.)
      ...({
        Alertness: 3,
        AnimalKen: 3,
        Empathy: 3,
        Expression: 3,
        Leadership: 3,
        Performance: 3,
        Subterfuge: 3,
      } as unknown as IWoDChar["abilities"]),
      ...(pred.abilities ?? {}),
    },
  });
}

/** Read a vtm disciplinary lookup key case-insensitively via the helper. */
function discDotsTest(char: IWoDChar, name: string): number {
  const q = name.toLowerCase();
  for (const [k, v] of Object.entries(char.disciplines ?? {})) {
    if (k.toLowerCase() === q && typeof v === "number") return v;
  }
  return 0;
}

// -- Catalog -----------------------------------------------------------------

describe("VtM combo disciplines -- catalog", () => {
  it("has exactly 19 curated entries, each with slug/source/description", () => {
    const entries = Object.values(VTM_COMBO_DISCIPLINES);
    assertEquals(entries.length, 19);
    for (const def of entries) {
      assertEquals(def.slug.length > 0, true);
      assertEquals(def.name.length > 0, true);
      assertEquals(def.source.length > 0, true);
      assertEquals(def.action.description.length > 0, true);
      assertEquals(Object.keys(def.prereqs).length > 0, true, def.slug);
    }
  });

  it("lookup by slug (hyphen and space forms) and unknown slugs", () => {
    assert(getComboDiscipline("tenebrous-veil"));
    assert(getComboDiscipline("Tenebrous Veil"));
    assertFalse(getComboDiscipline("no-such-combo"));
    assertFalse(getComboDiscipline(""));
  });
});

// -- Eligibility ------------------------------------------------------------

describe("VtM combo disciplines -- prereq eligibility", () => {
  it("all prereqs must be met (aspect-of-beast)", () => {
    const def = getComboDiscipline("aspect-of-beast")!;
    const ok = mk({ disciplines: { Animalism: 3, Dominate: 3 } });
    assert(prereqsMet(ok, def));
    const bad = mk({ disciplines: { Animalism: 3, Dominate: 2 } });
    assertFalse(prereqsMet(bad, def));
    const none = mk({ disciplines: {} });
    assertFalse(prereqsMet(none, def));
  });

  it("anyOf: retain-the-quick-blood needs Celerity 3 + (Quietus or Protean) 3", () => {
    const def = getComboDiscipline("retain-the-quick-blood")!;
    assert(prereqsMet(
      mk({
        disciplines: { Celerity: 3, Quietus: 3 },
      }),
      def,
    ));
    assert(prereqsMet(
      mk({
        disciplines: { Celerity: 3, Protean: 3 },
      }),
      def,
    ));
    // Alternative discipline alone is not enough (base prereq missing).
    assertFalse(prereqsMet(mk({ disciplines: { Protean: 3 } }), def));
    // Base prereq alone is not enough (no alternative satisfied).
    assertFalse(prereqsMet(mk({ disciplines: { Celerity: 3 } }), def));
    // Satisfying an unrelated discipline is irrelevant.
    assertFalse(prereqsMet(
      mk({
        disciplines: { Celerity: 3, Fortitude: 3 },
      }),
      def,
    ));
  });

  it("eligible excludes known combos; missing prereqs surface in reasons", () => {
    const char = mk({ disciplines: { Animalism: 3, Dominate: 3 } });
    const elig = eligibleComboDisciplines(char);
    assert(elig.some((d) => d.slug === "aspect-of-beast"));
    const learned = mk({
      disciplines: { Animalism: 3, Dominate: 3 },
      comboGifts: ["aspect-of-beast"],
    });
    assertFalse(
      eligibleComboDisciplines(learned).some((d) =>
        d.slug === "aspect-of-beast"
      ),
    );

    const check = canLearnComboDiscipline(
      mk({ disciplines: {} }),
      "aspect-of-beast",
    );
    assertFalse(check.ok);
    assert(/Missing prereq/.test(check.reason));
    assert(/Animalism 3/.test(check.reason));
    assert(/Dominate 3/.test(check.reason));
    assert(/Unknown combination discipline/.test(
      canLearnComboDiscipline(mk(), "not-a-combo").reason,
    ));
  });

  it("prereq text formatting", () => {
    const def = getComboDiscipline("aspect-of-beast")!;
    assertEquals(formatPrereqSet(def.prereqs), "Animalism 3 + Dominate 3");
  });
});

// -- XP cost ------------------------------------------------------------------

describe("VtM combo disciplines -- XP cost (3 x sum, book overrides)", () => {
  const cases: Array<[string, number]> = [
    ["aspect-of-beast", 18], // 3 x (3 + 3)
    ["tenebrous-veil", 6], // 3 x (1 + 1)
    ["suck-it-up", 9], // 3 x (1 + 2)
    ["slenderman", 15], // 3 x (3 + 2)
    ["retain-the-quick-blood", 18], // 3 x (3 + 3 via cheapest anyOf)
    ["quickshift", 21], // book override (formula would say 18)
    ["guardian-vigil", 12], // book override (formula would say 9)
    ["give-em-hell", 12], // 3 x (3 + 1 via cheapest anyOf)
  ];
  for (const [slug, expected] of cases) {
    it(`xp cost for ${slug} is ${expected}`, () => {
      const def = getComboDiscipline(slug)!;
      assertEquals(comboDisciplineXpCost(def), expected);
    });
  }

  it("rejects malformed prereq levels and overrides (fail-closed)", () => {
    const bad = mk();
    const mkDef = (
      over: Partial<IComboDisciplineDef>,
    ): IComboDisciplineDef => ({
      slug: "x",
      name: "X",
      source: "Test",
      prereqs: { Celerity: 1 },
      action: { description: "" },
      ...over,
    });
    assertThrows(() =>
      comboDisciplineXpCost(mkDef({ prereqs: { Celerity: 0 } }))
    );
    assertThrows(() =>
      comboDisciplineXpCost(mkDef({ prereqs: { Celerity: 9 } }))
    );
    assertThrows(() => comboDisciplineXpCost(mkDef({ xpCostOverride: 0 })));
    assertThrows(() => comboDisciplineXpCost(mkDef({ xpCostOverride: -4 })));
  });

  it("cheapest anyOf set drives the formula", () => {
    const def = getComboDiscipline("give-em-hell")!;
    // Presence 3 + (Fortitude 1 OR Potence 1) -> (3 + 1) * 3 = 12, not 15.
    assert(comboDisciplineXpCost(def) === 12);
    void discDotsTest;
  });
});

// -- Learn / forget ------------------------------------------------------------

describe("VtM combo disciplines -- learn / forget", () => {
  it("learn/forget round-trip and duplicate protection", () => {
    const char = mk({ disciplines: { Animalism: 3, Dominate: 3 } });
    assertFalse(knowsComboDiscipline(char, "aspect-of-beast"));

    const learn = learnComboDiscipline(char, "aspect-of-beast");
    assert(learn.ok);
    assert(knowsComboDiscipline(char, "aspect-of-beast"));
    assertEquals(char.comboGifts, ["aspect-of-beast"]);

    const again = learnComboDiscipline(char, "aspect-of-beast");
    assertFalse(again.ok);
    assert(/already known/i.test(again.message));
    assertEquals(char.comboGifts, ["aspect-of-beast"]);

    const forget = forgetComboDiscipline(char, "aspect-of-beast");
    assert(forget.ok);
    assertFalse(knowsComboDiscipline(char, "aspect-of-beast"));
    assertEquals(char.comboGifts, []);

    const reforget = forgetComboDiscipline(char, "aspect-of-beast");
    assertFalse(reforget.ok);
    assert(/is not known/.test(reforget.message));

    const forgetUnknown = forgetComboDiscipline(char, "not-a-combo");
    assertFalse(forgetUnknown.ok);
    assert(/Unknown combination discipline/.test(forgetUnknown.message));
  });

  it("learn respects prereqs (blocked when missing)", () => {
    const char = mk({ disciplines: { Animalism: 3 } });
    const res = learnComboDiscipline(char, "aspect-of-beast");
    assertFalse(res.ok);
    assert(/prereq/i.test(res.message));
    assertEquals(char.comboGifts ?? [], []);
  });
});

// -- Activation ---------------------------------------------------------------

describe("VtM combo disciplines -- activation preflight", () => {
  it("non-Kindred characters are refused (fail-closed)", () => {
    const wolf = withRollAbilities({ splat: "wta" });
    const r = activateComboDiscipline(wolf, "tenebrous-veil");
    assertFalse(r.ok);
    assert(/Only Kindred/.test(r.message!));
  });

  it("unknown and unlearned slugs are refused", () => {
    const char = mk();
    const unknown = activateComboDiscipline(char, "not-a-combo");
    assertFalse(unknown.ok);
    assert(/Unknown combination discipline/.test(unknown.message!));

    const unlearned = activateComboDiscipline(char, "tenebrous-veil");
    assertFalse(unlearned.ok);
    assert(/have not learned/i.test(unlearned.message!));
  });

  it("passive/no-cost combos activate without a roll", () => {
    const char = mk({ disciplines: { Obfuscate: 1, Obtenebration: 1 } });
    const learn = learnComboDiscipline(char, "tenebrous-veil");
    assert(learn.ok);
    const r = activateComboDiscipline(char, "tenebrous-veil");
    assert(r.ok);
    assertEquals(r.roll, undefined);
    assertEquals(r.name, "Tenebrous Veil");
    assert(r.action);
  });

  it("rolling combos resolve pools and report a dice roll", () => {
    const char = withRollAbilities({
      disciplines: { Animalism: 3, Dominate: 3 },
      comboGifts: ["aspect-of-beast"],
      health: undefined,
    });
    const r = activateComboDiscipline(char, "aspect-of-beast");
    assert(r.ok, r.message);
    assert(r.roll);
    // resolvePoolExpr counts an attribute as 1 + dots (engine convention),
    // so Manipulation+Expression = (1+3) + 3 = 7 dice, difficulty 6.
    assertEquals(r.roll!.pool, 7);
    assertEquals(r.roll!.difficulty, 6);
    assertEquals(r.roll!.dice.length, 7);
    assertEquals(r.poolLabel, "Manipulation+Expression");
    // Willpower 1 cost is preflight-checked, not spent here.
    assert(r.costBreakdown?.willpower === 1);
  });

  it("insufficient Blood refuses cleanly", () => {
    const char = mk({
      disciplines: { Obfuscate: 2, Presence: 2 },
      comboGifts: ["memory-rift"],
      bloodPool: 0,
    });
    const r = activateComboDiscipline(char, "memory-rift");
    assertFalse(r.ok);
    assert(/Insufficient Blood/.test(r.message!));
  });

  it("per-turn Blood limit refuses oversize costs (fail-closed, never capped)", () => {
    const char = mk({
      disciplines: { Protean: 4, Vicissitude: 2 },
      comboGifts: ["quickshift"],
      bloodPool: 10,
      bloodPerTurn: 2, // cost is 4
    });
    const r = activateComboDiscipline(char, "quickshift");
    assertFalse(r.ok);
    assert(/limit is 2/.test(r.message!));
    // Nothing spent on refusal.
    assertEquals(char.bloodPool, 10);
  });

  it("regain effect is declared for Suck It Up", () => {
    const char = mk({
      disciplines: { Animalism: 1, Protean: 2 },
      comboGifts: ["suck-it-up"],
    });
    const r = activateComboDiscipline(char, "suck-it-up");
    assert(r.ok, r.message);
    assertEquals(r.regainBlood, 3);
    // The caller applies the regain; core must not touch bloodPool itself.
    assertEquals(char.bloodPool, 10);
  });

  it("insufficient Willpower refuses for WP-cost combos", () => {
    const char = withRollAbilities({
      disciplines: { Animalism: 3, Dominate: 3 },
      comboGifts: ["aspect-of-beast"],
      willpowerCurrent: 0,
    });
    const r = activateComboDiscipline(char, "aspect-of-beast");
    assertFalse(r.ok);
    assert(/Insufficient Willpower/.test(r.message!));
  });
});
