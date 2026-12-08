// tests/chargen_ghoul.test.ts -- Ghoul sub-path coverage.
//
// CODE REALITY (not a dual chargen entry):
//   There is NO isGhoul-flagged draft through chargen. core/chargen.ts and
//   core/validator.ts never read isGhoul / ghoulDisciplines / ghoulLastFedAt.
//   Ghouls are created ONLY after an approved mortal (or kinfolk) via
//   makeGhoul(domitor, thrall) in core/embrace.ts, which requires:
//     - domitor is Kindred (splat vtm)
//     - thrall is not Kindred
//     - thrall.status === "approved"
//   Limited disciplines (GHOUL_DISC_MAX), vitae clock (GHOUL_VITAE_MS), and
//   withdrawal live in core/ghoul.ts and apply post-makeGhoul.
//
// This suite therefore:
//   (A) documents the unsupported draft path (rejections + no chargen gate)
//   (B) drives mortal chargen → approved → makeGhoul lifecycle with
//       ghoulStatus / ghoulLastFedAt / GHOUL_VITAE_MS / discipline bounds
import { assertEquals, assertStringIncludes } from "jsr:@std/assert";

import "../splats/mortal/index.ts";
import "../splats/vtm/index.ts";
import {
  advanceStep,
  applyFreebiesDone,
  applyPriority,
  applySet,
  applySpend,
} from "../core/chargen.ts";
import { validateStep } from "../core/validator.ts";
import { makeGhoul } from "../core/embrace.ts";
import {
  applyGhoulWithdrawal,
  feedGhoulVitae,
  GHOUL_DISC_MAX,
  GHOUL_VITAE_DAYS,
  GHOUL_VITAE_MS,
  ghoulStatus,
  isGhoul,
  setGhoulDiscipline,
  ungoul,
} from "../core/ghoul.ts";
import type { IWoDChar } from "../core/types.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

function blank(splat: IWoDChar["splat"], id: string): IWoDChar {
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

/** Finish a mortal draft through chargen steps 1-6 to submit-ready. */
function finishMortalChargen(c: IWoDChar, name: string): void {
  assertEquals(c.splat, "mortal");
  assertEquals(validateStep(c, 1).complete, true, issues(c, 1));
  must(advanceStep(c).ok, "advance 1->2");

  must(applySet(c, "fullName", name).ok, "fullName");
  must(applySet(c, "age", "28").ok, "age");
  must(applySet(c, "concept", "Bodyguard").ok, "concept");
  must(applySet(c, "nature", "Caregiver").ok, "nature");
  must(applySet(c, "demeanor", "Soldier").ok, "demeanor");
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

  must(applySet(c, "Allies", "2").ok, "allies");
  must(applySet(c, "Contacts", "2").ok, "contacts");
  must(applySet(c, "Resources", "1").ok, "resources");
  assertEquals(validateStep(c, 5).complete, true, issues(c, 5));
  must(advanceStep(c).ok, "advance 5->6");
  assertEquals(c.chargenStep, 6);

  must(applySpend(c, "Willpower", "2").ok, "wp");
  const done = applyFreebiesDone(c);
  must(done.ok, "done");
  assertEquals(validateStep(c, 6).complete, true, issues(c, 6));
  c.status = "submitted";
}

function kindredDomitor(id = "domitor"): IWoDChar {
  const d = blank("vtm", id);
  d.status = "approved";
  d.clan = "ventrue";
  d.generation = 12;
  d.bloodMax = 11;
  d.bloodPool = 11;
  d.bloodPerTurn = 1;
  return d;
}

// ---------------------------------------------------------------------------
// (A) Unsupported draft isGhoul path -- assert what the code actually does
// ---------------------------------------------------------------------------

Deno.test(
  "ghoul: draft isGhoul flag is NOT a chargen entry path",
  OPTS,
  () => {
    // Chargen never gates on isGhoul: a draft mortal with isGhoul set still
    // completes step 1 the same way a plain mortal does (no clan/disc gate).
    const flagged = blank("mortal", "ghoul-draft-flag");
    flagged.isGhoul = true;
    assertEquals(validateStep(flagged, 1).complete, true, issues(flagged, 1));
    // No discipline list is required or validated at chargen for ghouls.
    assertEquals(flagged.ghoulDisciplines, undefined);
    assertEquals(flagged.disciplines, undefined);

    // makeGhoul refuses non-approved targets (draft / submitted both fail).
    const dom = kindredDomitor("dom-reject-draft");
    const draft = blank("mortal", "still-draft");
    const rDraft = makeGhoul(dom, draft);
    assertEquals(rDraft.ok, false);
    assertStringIncludes(rDraft.message, "approved");

    const submitted = blank("mortal", "submitted-only");
    submitted.status = "submitted";
    const rSub = makeGhoul(dom, submitted);
    assertEquals(rSub.ok, false);
    assertStringIncludes(rSub.message, "approved");

    // Manually flagging isGhoul on a draft does not make isGhoul() true
    // once splat is vtm (Kindred), and makeGhoul still won't accept Kindred.
    const kindred = blank("vtm", "already-kindred");
    kindred.status = "approved";
    kindred.clan = "brujah";
    const rKindred = makeGhoul(dom, kindred);
    assertEquals(rKindred.ok, false);
    assertStringIncludes(rKindred.message, "Kindred cannot be ghouled");
  },
);

Deno.test(
  "ghoul: makeGhoul negative guards (domitor + target)",
  OPTS,
  () => {
    const thrall = blank("mortal", "thrall-neg");
    thrall.status = "approved";

    // Non-Kindred cannot create ghouls.
    const mortalDom = blank("mortal", "fake-dom");
    mortalDom.status = "approved";
    const rMortal = makeGhoul(mortalDom, thrall);
    assertEquals(rMortal.ok, false);
    assertStringIncludes(rMortal.message, "Only Kindred");

    // Domitor must be Kindred even if isGhoul-flagged mortal.
    const fakeGhoulDom = blank("mortal", "fake-ghoul-dom");
    fakeGhoulDom.status = "approved";
    fakeGhoulDom.isGhoul = true;
    const rFake = makeGhoul(fakeGhoulDom, thrall);
    assertEquals(rFake.ok, false);
    assertStringIncludes(rFake.message, "Only Kindred");
  },
);

// ---------------------------------------------------------------------------
// (B) Intended path: mortal chargen → approved → makeGhoul + vitae lifecycle
// ---------------------------------------------------------------------------

Deno.test(
  "ghoul: mortal chargen then makeGhoul sets pool/bond/clock",
  OPTS,
  () => {
    const thrall = blank("mortal", "ghoul-thrall");
    finishMortalChargen(thrall, "Maya Thrall");
    assertEquals(thrall.status, "submitted");
    // Staff approval is the gate before makeGhoul.
    thrall.status = "approved";

    const before = Date.now();
    const dom = kindredDomitor("dom-happy");
    const r = makeGhoul(dom, thrall);
    must(r.ok, r.message);

    // splat stays mortal; ghoul is a flag, not a separate splat.
    assertEquals(thrall.splat, "mortal");
    assertEquals(isGhoul(thrall), true);
    assertEquals(thrall.isGhoul, true);
    assertEquals(thrall.domitorId, "dom-happy");
    assertEquals(thrall.bloodMax, 2);
    assertEquals(thrall.bloodPerTurn, 1);
    assertEquals(thrall.bloodPool, 2);
    assertEquals(thrall.bonds?.["dom-happy"], 1);
    assertEquals(typeof thrall.ghoulLastFedAt, "number");
    assertEquals((thrall.ghoulLastFedAt ?? 0) >= before, true);

    const st = ghoulStatus(thrall);
    assertEquals(st.isGhoul, true);
    assertEquals(st.inWithdrawal, false);
    assertEquals(st.bloodPool, 2);
    assertEquals(st.bloodMax, 2);
    assertEquals(st.domitorId, "dom-happy");
    assertEquals(st.daysSinceFed, 0);
    assertEquals(st.disciplines, {});
  },
);

Deno.test(
  "ghoul: limited disciplines via setGhoulDiscipline (GHOUL_DISC_MAX)",
  OPTS,
  () => {
    const thrall = blank("mortal", "ghoul-disc");
    thrall.status = "approved";
    const dom = kindredDomitor("dom-disc");
    must(makeGhoul(dom, thrall).ok, "makeGhoul");

    // Happy: one-dot Potence (typical ghoul gift).
    const ok1 = setGhoulDiscipline(thrall, "Potence", 1);
    must(ok1.ok, ok1.message);
    assertEquals(thrall.ghoulDisciplines?.Potence, 1);
    assertEquals(ghoulStatus(thrall).disciplines.Potence, 1);

    // Bound: cannot exceed GHOUL_DISC_MAX (no full Kindred discipline gate).
    const over = setGhoulDiscipline(thrall, "Potence", GHOUL_DISC_MAX + 1);
    assertEquals(over.ok, false);
    assertStringIncludes(over.message, `0-${GHOUL_DISC_MAX}`);
    assertEquals(thrall.ghoulDisciplines?.Potence, 1);

    // Clear.
    const cleared = setGhoulDiscipline(thrall, "Potence", 0);
    must(cleared.ok, cleared.message);
    assertEquals(thrall.ghoulDisciplines, undefined);

    // Non-ghoul rejected.
    const plain = blank("mortal", "not-ghoul");
    plain.status = "approved";
    const bad = setGhoulDiscipline(plain, "Potence", 1);
    assertEquals(bad.ok, false);
    assertStringIncludes(bad.message, "not a ghoul");
  },
);

Deno.test(
  "ghoul: vitae expiry window (GHOUL_VITAE_MS) and withdrawal",
  OPTS,
  () => {
    const thrall = blank("mortal", "ghoul-vitae");
    thrall.status = "approved";
    const dom = kindredDomitor("dom-vitae");
    must(makeGhoul(dom, thrall).ok, "makeGhoul");
    must(setGhoulDiscipline(thrall, "Potence", 1).ok, "disc");

    const fedAt = thrall.ghoulLastFedAt!;
    assertEquals(GHOUL_VITAE_DAYS, 30);
    assertEquals(GHOUL_VITAE_MS, 30 * 24 * 60 * 60 * 1000);

    // Exactly at the boundary: still maintained (strict >).
    const atEdge = ghoulStatus(thrall, fedAt + GHOUL_VITAE_MS);
    assertEquals(atEdge.inWithdrawal, false);
    assertEquals(atEdge.daysSinceFed, GHOUL_VITAE_DAYS);

    // One ms past window: withdrawal flag.
    const past = ghoulStatus(thrall, fedAt + GHOUL_VITAE_MS + 1);
    assertEquals(past.inWithdrawal, true);
    assertEquals(past.daysSinceFed, GHOUL_VITAE_DAYS);

    // applyGhoulWithdrawal without force while still fresh: no-op.
    thrall.ghoulLastFedAt = Date.now();
    const early = applyGhoulWithdrawal(thrall, false);
    assertEquals(early.ok, true);
    assertEquals(early.withdrew, false);
    assertEquals(thrall.ghoulDisciplines?.Potence, 1);

    // Past window + apply: disciplines cleared, BP zeroed, aging flags.
    thrall.ghoulLastFedAt = Date.now() - GHOUL_VITAE_MS - 1000;
    const w = applyGhoulWithdrawal(thrall, false);
    assertEquals(w.ok, true);
    assertEquals(w.withdrew, true);
    assertEquals(thrall.ghoulDisciplines, undefined);
    assertEquals(thrall.bloodPool, 0);
    assertEquals(thrall.powerFlags?.ghoulWithdrawing, true);
    assertEquals(thrall.powerFlags?.ghoulAging, true);
  },
);

Deno.test(
  "ghoul: feedGhoulVitae resets clock and deepens bond",
  OPTS,
  () => {
    const thrall = blank("mortal", "ghoul-feed");
    thrall.status = "approved";
    const dom = kindredDomitor("dom-feed");
    dom.bloodPool = 5;
    must(makeGhoul(dom, thrall).ok, "makeGhoul");
    thrall.ghoulLastFedAt = Date.now() - GHOUL_VITAE_MS - 5000;
    thrall.bloodPool = 0;
    assertEquals(ghoulStatus(thrall).inWithdrawal, true);

    const before = Date.now();
    const fed = feedGhoulVitae(dom, thrall, 1);
    must(fed.ok, fed.message);
    assertEquals(dom.bloodPool, 4);
    assertEquals(thrall.bloodPool, 1);
    assertEquals((thrall.ghoulLastFedAt ?? 0) >= before, true);
    assertEquals(ghoulStatus(thrall).inWithdrawal, false);
    // Bond deepens one step (was 1 from makeGhoul).
    assertEquals(thrall.bonds?.["dom-feed"], 2);

    // Wrong domitor rejected.
    const other = kindredDomitor("other-dom");
    other.bloodPool = 5;
    const wrong = feedGhoulVitae(other, thrall, 1);
    assertEquals(wrong.ok, false);
    assertStringIncludes(wrong.message, "another domitor");
  },
);

Deno.test("ghoul: ungoul clears state back to mortal", OPTS, () => {
  const thrall = blank("mortal", "ghoul-ungoul");
  thrall.status = "approved";
  const dom = kindredDomitor("dom-ungoul");
  must(makeGhoul(dom, thrall).ok, "makeGhoul");
  must(setGhoulDiscipline(thrall, "Fortitude", 1).ok, "disc");

  const u = ungoul(thrall);
  must(u.ok, u.message);
  assertEquals(isGhoul(thrall), false);
  assertEquals(thrall.isGhoul, undefined);
  assertEquals(thrall.domitorId, undefined);
  assertEquals(thrall.bloodMax, undefined);
  assertEquals(thrall.bloodPool, undefined);
  assertEquals(thrall.bloodPerTurn, undefined);
  assertEquals(thrall.ghoulLastFedAt, undefined);
  assertEquals(thrall.ghoulDisciplines, undefined);
  assertEquals(thrall.splat, "mortal");
});
