// tests/chargen_e2e_splats.test.ts -- Full chargen path to submit-ready
// for mortal, kinfolk, and vtm (wta is covered in chargen_e2e.test.ts),
// plus the mortal -> ghoul lifecycle via core/embrace.ts + core/ghoul.ts.
// Core engine only (no command layer): applySet / applyPriority /
// applySpend / applyFreebiesDone / advanceStep / validateStep.
import { assertEquals, assertStringIncludes } from "jsr:@std/assert";

import "../splats/mortal/index.ts";
import "../splats/kinfolk/index.ts";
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
import { GHOUL_VITAE_MS, ghoulStatus, isGhoul } from "../core/ghoul.ts";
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

// Steps 2-4 are splat-independent: identity, 7/5/3 attrs, 13/9/5 abils.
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

// Step 5 is backgrounds-only for non-wta splats (5 dots).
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
  must(done.ok, "done");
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

Deno.test("e2e: mortal chargen to submit-ready", OPTS, () => {
  const c = blank("mortal", "e2e-mortal");
  // Step 1 trivially complete for mortal (no sub-template).
  assertEquals(validateStep(c, 1).complete, true, issues(c, 1));
  must(advanceStep(c).ok, "advance 1->2");
  driveSteps2to4(c, "Maya Normal");
  driveStep5Backgrounds(c);
  must(applySpend(c, "Willpower", "2").ok, "wp");
  assertEquals(c.freebiesRemaining < 15, true);
  finishFreebies(c);
});

Deno.test("e2e: kinfolk chargen to submit-ready", OPTS, () => {
  const c = blank("kinfolk", "e2e-kinfolk");
  // Step 1 trivially complete for kinfolk (no breed/auspice/tribe gate).
  assertEquals(validateStep(c, 1).complete, true, issues(c, 1));
  must(advanceStep(c).ok, "advance 1->2");
  driveSteps2to4(c, "Kara Kin");
  driveStep5Backgrounds(c);
  must(applySpend(c, "Gnosis", "1").ok, "gnosis");
  assertEquals(c.freebiesRemaining < 15, true);
  finishFreebies(c);
});

Deno.test("e2e: vampire (brujah) chargen to submit-ready", OPTS, () => {
  const c = blank("vtm", "e2e-vtm");
  // Step 1 requires a valid clan.
  assertEquals(validateStep(c, 1).complete, false, "clan missing");
  must(applySet(c, "clan", "brujah").ok, "clan");
  assertEquals(validateStep(c, 1).complete, true, issues(c, 1));
  must(advanceStep(c).ok, "advance 1->2");
  driveSteps2to4(c, "Vera Night");
  driveStep5Backgrounds(c);
  must(applySpend(c, "Willpower", "2").ok, "wp");
  finishFreebies(c);
  assertEquals(c.clan, "brujah");
});

Deno.test("e2e: approved mortal -> ghoul lifecycle", OPTS, () => {
  const domitor = blank("vtm", "e2e-domitor");
  domitor.clan = "ventrue";
  const thrall = blank("mortal", "e2e-thrall");
  thrall.status = "approved";

  // Only Kindred create ghouls; mortals cannot.
  const notKindred = makeGhoul(thrall, blank("mortal", "e2e-other"));
  assertEquals(notKindred.ok, false);
  assertStringIncludes(notKindred.message, "Only Kindred");

  const ghouled = makeGhoul(domitor, thrall);
  must(ghouled.ok, ghouled.message);
  assertEquals(isGhoul(thrall), true);
  assertEquals(thrall.bloodPool, 2);

  // Fresh vitae: not in withdrawal.
  const fresh = ghoulStatus(thrall);
  assertEquals(fresh.isGhoul, true);
  assertEquals(fresh.inWithdrawal, false);

  // Starved past the vitae window: withdrawal.
  thrall.ghoulLastFedAt = Date.now() - GHOUL_VITAE_MS - 1000;
  const starved = ghoulStatus(thrall);
  assertEquals(starved.inWithdrawal, true);
});
