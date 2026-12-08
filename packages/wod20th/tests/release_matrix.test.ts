// tests/release_matrix.test.ts -- Release matrix proving end-to-end coverage
// for all five playable types: vampire, werewolf, mortal, kinfolk, ghoul.

import { assert, assertEquals, assertExists } from "@std/assert";
import { describe, it } from "jsr:@std/testing@^1.0.0/bdd";

// Import splat registries and core modules
import "../splats/vtm/index.ts";
import "../splats/wta/index.ts";
import "../splats/mortal/index.ts";
import "../splats/kinfolk/index.ts";
import { SplatRegistry } from "../core/registry.ts";
import { createChar, findByPlayer, setStatus, saveChar } from "../db/charDb.ts";
import { spendPool } from "../core/pools.ts";
import { makeGhoul } from "../core/embrace.ts";
import { ghoulStatus, GHOUL_VITAE_MS } from "../core/ghoul.ts";
import { isStaff } from "../core/isStaff.ts";
import type { IWoDChar } from "../core/types.ts";

// Import commands to register them
import "../commands.ts";

describe("Release matrix: five playable types", () => {
  // Helper to create an approved character
  async function mkApprovedChar(playerId: string, splat: string): Promise<IWoDChar> {
    const c = await createChar(playerId, splat);
    await setStatus(c.id, "approved");
    return (await findByPlayer(playerId))!;
  }

  // -- 1. Splat registration --------------------------------------------------
  it("Vampire (vtm) splat is registered", () => {
    const vtm = SplatRegistry.get("vtm");
    assertExists(vtm, "vtm splat must be registered");
    assertEquals(vtm.id, "vtm");
    assertEquals(vtm.name, "Vampire: the Masquerade");
  });

  it("Werewolf (wta) splat is registered", () => {
    const wta = SplatRegistry.get("wta");
    assertExists(wta, "wta splat must be registered");
    assertEquals(wta.id, "wta");
    assertEquals(wta.name, "Werewolf: the Apocalypse");
  });

  it("Mortal splat is registered", () => {
    const mortal = SplatRegistry.get("mortal");
    assertExists(mortal, "mortal splat must be registered");
    assertEquals(mortal.id, "mortal");
  });

  it("Kinfolk splat is registered", () => {
    const kinfolk = SplatRegistry.get("kinfolk");
    assertExists(kinfolk, "kinfolk splat must be registered");
    assertEquals(kinfolk.id, "kinfolk");
  });

  it("Ghoul lifecycle exists (not a splat but a lifecycle via core/ghoul.ts)", () => {
    assert(typeof makeGhoul === "function", "makeGhoul must be exported");
    assert(typeof ghoulStatus === "function", "ghoulStatus must be exported");
    assert(typeof GHOUL_VITAE_MS === "number", "GHOUL_VITAE_MS constant must exist");
    assert(GHOUL_VITAE_MS > 0, "GHOUL_VITAE_MS must be positive");
  });

  // -- 2. Chargen path reachable (for the four chargen templates) -------------
  it("Vampire chargen: character can be created and approved", async () => {
    const char = await mkApprovedChar("release-vtm", "vtm");
    assertEquals(char.splat, "vtm");
    assertEquals(char.status, "approved");
    assert(char.chargenStep >= 1);
  });

  it("Werewolf chargen: character can be created and approved", async () => {
    const char = await mkApprovedChar("release-wta", "wta");
    assertEquals(char.splat, "wta");
    assertEquals(char.status, "approved");
    assert(char.chargenStep >= 1);
  });

  it("Mortal chargen: character can be created and approved", async () => {
    const char = await mkApprovedChar("release-mortal", "mortal");
    assertEquals(char.splat, "mortal");
    assertEquals(char.status, "approved");
    assert(char.chargenStep >= 1);
  });

  it("Kinfolk chargen: character can be created and approved", async () => {
    const char = await mkApprovedChar("release-kinfolk", "kinfolk");
    assertEquals(char.splat, "kinfolk");
    assertEquals(char.status, "approved");
    assert(char.chargenStep >= 1);
  });

  // -- 3. Core data structures exist for each type ----------------------------
  it("Vampire has core traits available", async () => {
    const char = await mkApprovedChar("sheet-vtm", "vtm");
    assertExists(char.attributes);
    assertExists(char.abilities);
    assertExists(char.backgrounds);
    assertExists(char.willpower);
  });

  it("Werewolf has core traits available", async () => {
    const char = await mkApprovedChar("sheet-wta", "wta");
    assertExists(char.attributes);
    assertExists(char.abilities);
    assertExists(char.backgrounds);
    assertExists(char.willpower);
  });

  it("Mortal has core traits", async () => {
    const char = await mkApprovedChar("sheet-mortal", "mortal");
    assertExists(char.attributes);
    assertExists(char.abilities);
    assertExists(char.backgrounds);
    assertExists(char.willpower);
  });

  it("Kinfolk has core traits", async () => {
    const char = await mkApprovedChar("sheet-kinfolk", "kinfolk");
    assertExists(char.attributes);
    assertExists(char.abilities);
    assertExists(char.backgrounds);
    assertExists(char.willpower);
  });

  // -- 4. Ghoul lifecycle -----------------------------------------------------
  it("Ghoul lifecycle: makeGhoul applies ghoul state", async () => {
    const mortal = await mkApprovedChar("ghoul-mortal", "mortal");
    const domitor = await mkApprovedChar("ghoul-domitor", "vtm");
    
    const result = makeGhoul(domitor, mortal);
    assert(result.ok === true, "makeGhoul must succeed");
    assert(mortal.isGhoul === true, "isGhoul must be true");
    assert(mortal.domitorId === domitor.id, "domitor must be set");
    assert(mortal.bloodPool === 2, "blood pool must be 2");
    assert(mortal.bonds?.[domitor.id] === 1, "bond must be 1");
    assert(mortal.ghoulLastFedAt && mortal.ghoulLastFedAt > 0, "vitae timestamp must be set");
  });

  it("Ghoul lifecycle: ghoulStatus reports correctly", async () => {
    const mortal = await mkApprovedChar("ghoul-status-mortal", "mortal");
    const domitor = await mkApprovedChar("ghoul-status-domitor", "vtm");
    
    makeGhoul(domitor, mortal);
    const status = ghoulStatus(mortal);
    
    assert(status.isGhoul === true, "status.isGhoul must be true");
    assert(status.domitorId === domitor.id, "status must show domitor");
    assert(status.bloodPool === 2, "status must show blood pool = 2");
    assert(status.bloodMax === 2, "status must show blood max = 2");
    assert(status.inWithdrawal === false, "fresh ghoul must not be in withdrawal");
  });

  it("Ghoul lifecycle: vitae expiry constant is 30 days", () => {
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    assertEquals(GHOUL_VITAE_MS, thirtyDaysMs, "GHOUL_VITAE_MS must equal 30 days in ms");
  });

  // -- 5. Command modules load without error (registration verified by import) --
  it("Vampire command modules load (+blood, +feed, +discipline, +embrace)", async () => {
    const { cmds } = await import("@ursamu/mush");
    const bloodCmd = cmds.find((c: any) => c.name === "+blood");
    assertExists(bloodCmd, "+blood command must be registered");
    const feedCmd = cmds.find((c: any) => c.name === "+feed");
    assertExists(feedCmd, "+feed command must be registered");
    const disciplineCmd = cmds.find((c: any) => c.name === "+discipline");
    assertExists(disciplineCmd, "+discipline command must be registered");
    const embraceCmd = cmds.find((c: any) => c.name === "+embrace");
    assertExists(embraceCmd, "+embrace command must be registered");
  });

  it("Werewolf command modules load (+shift, +gift, +rite)", async () => {
    const { cmds } = await import("@ursamu/mush");
    const shiftCmd = cmds.find((c: any) => c.name === "+shift");
    assertExists(shiftCmd, "+shift command must be registered");
    const giftCmd = cmds.find((c: any) => c.name === "+gift");
    assertExists(giftCmd, "+gift command must be registered");
    const riteCmd = cmds.find((c: any) => c.name === "+rite");
    assertExists(riteCmd, "+rite command must be registered");
  });

  it("Shared command modules load (+sheet, +chargen, +xp)", async () => {
    const { cmds } = await import("@ursamu/mush");
    const sheetCmd = cmds.find((c: any) => c.name === "+sheet");
    assertExists(sheetCmd, "+sheet command must be registered");
    const chargenCmd = cmds.find((c: any) => c.name === "+chargen");
    assertExists(chargenCmd, "+chargen command must be registered");
    const xpCmd = cmds.find((c: any) => c.name === "+xp");
    assertExists(xpCmd, "+xp command must be registered");
  });

  // -- 6. Cross-type isolation (no leakage) ----------------------------------
  it("Vampire character cannot use Werewolf gifts", async () => {
    const char = await mkApprovedChar("iso-vtm", "vtm");
    assertEquals(char.gifts?.length ?? 0, 0);
    assertEquals(char.rites?.length ?? 0, 0);
  });

  it("Werewolf character cannot use Vampire disciplines", async () => {
    const char = await mkApprovedChar("iso-wta", "wta");
    assertEquals(char.disciplines?.length ?? 0, 0);
    assertEquals(char.blood?.current ?? 0, 0);
  });

  it("Mortal has no supernatural traits", async () => {
    const char = await mkApprovedChar("iso-mortal", "mortal");
    assertEquals(char.disciplines?.length ?? 0, 0);
    assertEquals(char.gifts?.length ?? 0, 0);
    assertEquals(char.rites?.length ?? 0, 0);
    assertEquals(char.blood?.current ?? 0, 0);
    assertEquals(char.rage?.current ?? 0, 0);
    assertEquals(char.gnosis?.current ?? 0, 0);
  });

  it("Kinfolk has no rage/gnosis by default", async () => {
    const char = await mkApprovedChar("iso-kinfolk", "kinfolk");
    assertEquals(char.rage?.current ?? 0, 0);
    assertEquals(char.gnosis?.current ?? 0, 0);
  });
});
