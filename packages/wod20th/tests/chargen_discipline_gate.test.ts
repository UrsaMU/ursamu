// tests/chargen_discipline_gate.test.ts -- VtM clan-Discipline gate (V20
// p.83, p.124): clanned vampires pick clan Disciplines in chargen, Caitiff
// pick freely (flagged for ST), Additional Discipline covers one extra.
import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert";

import "../splats/vtm/index.ts";
import { applySet, applySpend } from "../core/chargen.ts";
import { chargenDisciplineGate, hasAdditionalDiscipline } from "../core/xp.ts";
import type { IWoDChar } from "../core/types.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

function blankVtm(id: string): IWoDChar {
  return {
    id,
    playerId: `${id}-player`,
    splat: "vtm",
    status: "draft",
    chargenStep: 6,
    concept: "Gate Tester",
    fullName: "Gate Tester",
    age: "30",
    nature: "Survivor",
    demeanor: "Loner",
    attributePriority: ["physical", "social", "mental"],
    attributes: {
      Strength: 2,
      Dexterity: 2,
      Stamina: 3,
      Charisma: 1,
      Manipulation: 1,
      Appearance: 1,
      Perception: 2,
      Intelligence: 1,
      Wits: 2,
    },
    attributeSpecialties: {},
    abilityPriority: ["talents", "skills", "knowledges"],
    abilities: {
      Alertness: 3,
      Athletics: 3,
      Brawl: 3,
      Empathy: 2,
      Streetwise: 2,
      Stealth: 3,
      Survival: 3,
      Melee: 2,
      Crafts: 1,
      Occult: 3,
      Investigation: 2,
    },
    abilitySpecialties: {},
    backgrounds: { Allies: 2, Contacts: 2, Resources: 1 },
    virtues: { Conscience: 1, "Self-Control": 1, Courage: 1 },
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

function ventrue(id: string): IWoDChar {
  const c = blankVtm(id);
  const r = applySet({ ...c, chargenStep: 1 }, "clan", "Ventrue");
  assert(r.ok, r.message);
  c.clan = "ventrue";
  return c;
}

Deno.test("gate: in-clan discipline allowed", OPTS, () => {
  const c = ventrue("gate-ventrue");
  const g = chargenDisciplineGate(c, "Dominate");
  assertEquals(g.ok, true);
  const r = applySet(c, "Dominate", "2");
  assert(r.ok, r.message);
  assertEquals(c.disciplines?.["Dominate"], 2);
});

Deno.test("gate: out-of-clan discipline rejected with guidance", OPTS, () => {
  const c = ventrue("gate-ventrue-nec");
  const g = chargenDisciplineGate(c, "Necromancy");
  assertEquals(g.ok, false);
  assertStringIncludes(g.message!, "Ventrue");
  assertStringIncludes(g.message!, "Additional Discipline");
  const r = applySet(c, "Necromancy", "1");
  assertEquals(r.ok, false);
  assertEquals(c.disciplines?.["Necromancy"], undefined);
  const s = applySpend(c, "Necromancy", "1");
  assertEquals(s.ok, false);
});

Deno.test("gate: Countermagic rides with Thaumaturgy", OPTS, () => {
  const t = blankVtm("gate-tremere");
  t.clan = "tremere";
  assertEquals(
    chargenDisciplineGate(t, "Thaumaturgical Countermagic").ok,
    true,
  );
  const v = ventrue("gate-ventrue-counter");
  assertEquals(
    chargenDisciplineGate(v, "Thaumaturgical Countermagic").ok,
    false,
  );
});

Deno.test("gate: Caitiff picks freely, flagged once for ST", OPTS, () => {
  const c = blankVtm("gate-caitiff");
  c.clan = "caitiff";
  assertEquals(chargenDisciplineGate(c, "Vicissitude").ok, true);
  assertEquals(chargenDisciplineGate(c, "Thaumaturgy").ok, true);
  const r1 = applySet(c, "Vicissitude", "2");
  assert(r1.ok, r1.message);
  assertStringIncludes(c.staffNotes, "Caitiff free-pick");
  const r2 = applySet(c, "Thaumaturgy", "1");
  assert(r2.ok, r2.message);
  // Marker appended once, not per pick.
  assertEquals(c.staffNotes.split("Caitiff free-pick").length - 1, 1);
});

Deno.test("gate: Additional Discipline covers exactly one extra", OPTS, () => {
  const c = ventrue("gate-adddisc");
  c.merits = { "Additional Discipline": 5 };
  assert(hasAdditionalDiscipline(c));
  assertEquals(chargenDisciplineGate(c, "Necromancy").ok, true);
  const r = applySet(c, "Necromancy", "1");
  assert(r.ok, r.message);
  // A second, different out-of-clan pick is rejected.
  const g2 = chargenDisciplineGate(c, "Protean");
  assertEquals(g2.ok, false);
  assertStringIncludes(g2.message!, "Necromancy");
  // Without the merit there is no slack at all.
  const c2 = ventrue("gate-nomerit");
  assertEquals(chargenDisciplineGate(c2, "Necromancy").ok, false);
});

Deno.test("gate: magic paths bypass the clan gate", OPTS, () => {
  const t = blankVtm("gate-path");
  t.clan = "tremere";
  const r = applySet(t, "Green Path", "1");
  assert(r.ok, r.message);
  assertEquals(t.disciplines?.["The Green Path"], 1);
});

Deno.test("gate: clanless chars pass (step 1 blocks advance)", OPTS, () => {
  const c = blankVtm("gate-clanless");
  assertEquals(chargenDisciplineGate(c, "Quietus").ok, true);
});

Deno.test(
  "no steal: bare clan= is sub-template, not Clan Friendship",
  OPTS,
  () => {
    const c = blankVtm("gate-nosteal");
    const r = applySet(c, "clan", "Brujah");
    assert(r.ok, r.message);
    assertEquals(c.clan, "brujah");
    assertEquals(c.merits?.["Clan Friendship"], undefined);
  },
);
