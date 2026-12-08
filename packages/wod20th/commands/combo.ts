// commands/combo.ts -- +combo, routed by splat: Kindred (VtM) get the
// combination-discipline catalog; Garou (WtA) get the combo-gift catalog.
// Both flows share the +gift command structure (frenzy gate, fail-closed
// pool spend, hook AFTER persist) and the combo XP plumbing below.
import { addCmd, gameHooks } from "@ursamu/ursamu";
import type { IUrsamuSDK } from "@ursamu/ursamu";
import "../hooks.ts";
import { findByPlayer, saveChar } from "../db/charDb.ts";
import { createXpEntry } from "../db/xpDb.ts";
import {
  activateCombo,
  canLearnCombo,
  comboXpCost,
  eligibleCombos,
  forgetCombo,
  getComboGift,
  knowsCombo,
  learnCombo,
} from "../core/comboGifts.ts";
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
} from "../core/comboDisciplines.ts";
import { regainPool, spendPool } from "../core/pools.ts";
import { WTA_COMBO_GIFTS } from "../splats/wta/data/comboGifts.ts";
import { VTM_COMBO_DISCIPLINES } from "../splats/vtm/data/comboDisciplines.ts";
import { lookupGift } from "../core/giftAction.ts";
import { frenzyBlockMessage } from "../core/frenzyGate.ts";
import { poseRoom } from "../core/poseRoom.ts";
import { shiftedDisplayName } from "../core/displayName.ts";
import { footer, header } from "../core/format.ts";
import type {
  IComboDisciplineDef,
  IComboGiftDef,
  IWoDChar,
} from "../core/types.ts";
import { emitXpSpent } from "../hooks.ts";
import { isStaff } from "../core/isStaff.ts";

// -- Shared XP plumbing -----------------------------------------------------

function xpRemaining(char: IWoDChar): number {
  return char.xpTotal - char.xpSpent;
}

/** Affordability check for a combo XP cost (fail-closed, player-visible). */
function checkXpAfford(
  u: IUrsamuSDK,
  char: IWoDChar,
  name: string,
  cost: number,
): boolean {
  const remaining = xpRemaining(char);
  if (cost > remaining) {
    u.send(`${name} costs ${cost} XP -- you have ${remaining}.`);
    return false;
  }
  return true;
}

/**
 * Commit a combo XP spend: statLog entry, audit-trail row in wod20th.xp
 * (parity with core/xp.ts spendXp()), persist, and emit the hook. Trait
 * path `comboGifts.<slug>` is shared by both splat catalogs.
 */
async function commitXpCombo(
  u: IUrsamuSDK,
  char: IWoDChar,
  slug: string,
  name: string,
  label: string,
  suffix: string,
  cost: number,
): Promise<void> {
  const ts = Date.now();
  char.xpSpent += cost;
  char.statLog.push({
    staffId: char.playerId,
    trait: `comboGifts.${slug}`,
    old: null,
    new: name,
    ts,
  });
  await createXpEntry({
    id: crypto.randomUUID(),
    charId: char.id,
    playerId: char.playerId,
    type: "spend",
    trait: `comboGifts.${slug}`,
    oldValue: 0,
    newValue: 1,
    amount: -cost,
    reason: `Learned ${label} ${name}${suffix}.`,
    ts,
  });
  await saveChar(char);
  emitXpSpent({
    playerId: u.me.id,
    charId: char.id,
    trait: `comboGifts.${slug}`,
    cost,
  });
  u.send(
    `%cgLearned %ch${name}%cn%cg${suffix} for %ch${cost} XP%cn%cg. ` +
      `${xpRemaining(char)} XP remaining.%cn`,
  );
}

// -- WtA combo-gift renderers -----------------------------------------------

function fmtComboRow(def: IComboGiftDef): string {
  const restr = def.restrictions.length
    ? ` %cw(${def.restrictions.join(",")})%cn`
    : "";
  return `  L${def.level} %ch${def.name}%cn  %cw[${def.slug}]%cn${restr}`;
}

async function renderCatalog(): Promise<string> {
  const lines: string[] = [header("Combo Gifts -- Catalog")];
  const all = Object.values(WTA_COMBO_GIFTS).sort((a, b) =>
    a.level - b.level || a.name.localeCompare(b.name)
  );
  if (all.length === 0) lines.push("  (No combo gifts defined.)");
  else for (const def of all) lines.push(fmtComboRow(def));
  lines.push(footer());
  return lines.join("%r");
}

async function renderKnown(char: IWoDChar): Promise<string> {
  const lines: string[] = [header("Combo Gifts Known")];
  const known = char.comboGifts ?? [];
  if (known.length === 0) {
    lines.push("  (You know no combo gifts.)");
  } else {
    const defs = known
      .map((s) => getComboGift(s))
      .filter((d): d is IComboGiftDef => !!d)
      .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
    for (const def of defs) lines.push(fmtComboRow(def));
  }
  lines.push(footer());
  return lines.join("%r");
}

async function renderEligible(char: IWoDChar): Promise<string> {
  const lines: string[] = [header("Combo Gifts -- Eligible to Learn")];
  const elig = eligibleCombos(char);
  if (elig.length === 0) {
    lines.push("  (No combo gifts currently eligible.)");
  } else {
    for (const def of elig) {
      lines.push(`${fmtComboRow(def)}  %cy(${comboXpCost(def)} XP)%cn`);
    }
  }
  lines.push(footer());
  return lines.join("%r");
}

async function renderInfo(
  char: IWoDChar | null,
  def: IComboGiftDef,
): Promise<string> {
  const lines: string[] = [
    header(def.name),
    `  Slug:         ${def.slug}`,
    `  Level:        ${def.level}`,
    `  Restrictions: ${
      def.restrictions.length ? def.restrictions.join(", ") : "(open)"
    }`,
    `  XP cost:      ${comboXpCost(def)}`,
    "  Prereqs:",
  ];
  for (const p of def.prereqs) {
    const hit = lookupGift(p);
    const known = char && hit
      ? (char.gifts ?? []).some((g) =>
        g.toLowerCase() === hit.def.name.toLowerCase()
      )
      : false;
    const mark = known ? "%cgY%cn" : "%cr.%cn";
    const name = hit ? hit.def.name : p;
    lines.push(`    [${mark}] ${name}  %cw[${p}]%cn`);
  }
  if (def.action.roll) {
    lines.push(
      `  Roll:         ${def.action.roll.pool} (diff ${
        def.action.roll.difficulty ?? 6
      })`,
    );
  }
  const c = def.action.cost;
  if (c) {
    const parts: string[] = [];
    if (c.gnosis) parts.push(`${c.gnosis} Gnosis`);
    if (c.willpower) parts.push(`${c.willpower} Willpower`);
    if (c.rage) parts.push(`${c.rage} Rage`);
    if (c.blood) parts.push(`${c.blood} Blood`);
    lines.push(`  Cost:         ${parts.join(", ") || "(none)"}`);
  } else {
    lines.push(`  Cost:         ${def.level} Gnosis (default)`);
  }
  if (def.action.duration) lines.push(`  Duration:     ${def.action.duration}`);
  lines.push(`  Effect:       ${def.action.description}`);
  lines.push(footer());
  return lines.join("%r");
}

/**
 * The Garou combo-gift flow. Returns false for an unknown switch so the
 * caller can print help.
 */
async function execWta(
  u: IUrsamuSDK,
  char: IWoDChar,
  sw: string,
  arg: string,
): Promise<boolean> {
  if (sw === "info") {
    const def = getComboGift(arg);
    if (!def) {
      u.send(`Unknown combo gift: ${arg}`);
      return true;
    }
    u.send(await renderInfo(char, def));
    return true;
  }

  if (sw === "eligible") {
    u.send(await renderEligible(char));
    return true;
  }

  if (sw === "learn") {
    if (!arg) {
      u.send("Usage: +combo/learn <slug>");
      return true;
    }
    if (char.status !== "approved") {
      u.send("XP spending is only available on approved characters.");
      return true;
    }
    const check = canLearnCombo(char, arg);
    if (!check.ok || !check.def) {
      u.send(check.reason);
      return true;
    }
    const cost = comboXpCost(check.def);
    if (!checkXpAfford(u, char, check.def.name, cost)) return true;
    const res = learnCombo(char, arg);
    if (!res.ok) {
      u.send(res.message);
      return true;
    }
    await commitXpCombo(
      u,
      char,
      check.def.slug,
      check.def.name,
      "combo gift",
      ` (L${check.def.level})`,
      cost,
    );
    return true;
  }

  if (sw === "forget") {
    if (!isStaff(u)) {
      u.send("%crPermission denied.%cn");
      return true;
    }
    if (!arg) {
      u.send("Usage: +combo/forget <slug>");
      return true;
    }
    const res = forgetCombo(char, arg);
    if (!res.ok) {
      u.send(res.message);
      return true;
    }
    await saveChar(char);
    u.send(`%cy${res.message}%cn`);
    return true;
  }

  if (sw === "use") {
    if (!arg) {
      u.send("Usage: +combo/use <slug>");
      return true;
    }

    const block = frenzyBlockMessage(char, "activate a combo gift");
    if (block) {
      u.send(block);
      return true;
    }

    const result = activateCombo(char, arg);
    if (!result.ok) {
      u.send(result.message);
      return true;
    }

    const breakdown = result.costBreakdown ?? { gnosis: result.level ?? 1 };
    const spends: Array<
      { pool: "gnosis" | "willpower" | "rage"; amt: number }
    > = [];
    if (breakdown.gnosis) {
      spends.push({ pool: "gnosis", amt: breakdown.gnosis });
    }
    if (breakdown.willpower) {
      spends.push({ pool: "willpower", amt: breakdown.willpower });
    }
    if (breakdown.rage) spends.push({ pool: "rage", amt: breakdown.rage });

    // Pre-flight check across ALL pools BEFORE spending any (fail-closed).
    for (const s of spends) {
      const pre = spendPool(char, s.pool, s.amt);
      if (!pre.ok) {
        u.send(pre.message);
        return true;
      }
    }

    const spent: string[] = [];
    for (const s of spends) {
      const spend = spendPool(char, s.pool, s.amt);
      if (!spend.ok) {
        u.send(spend.message);
        return true;
      }
      if (s.pool === "gnosis") char.gnosisCurrent = spend.remaining;
      if (s.pool === "willpower") char.willpowerCurrent = spend.remaining;
      if (s.pool === "rage") char.rageCurrent = spend.remaining;
      spent.push(`-${s.amt} ${s.pool[0].toUpperCase() + s.pool.slice(1)}`);
    }

    await saveChar(char);

    gameHooks.emit("wod20th:gift-used", {
      playerId: u.me.id,
      charId: char.id,
      slug: result.slug,
      cost: result.cost ?? 0,
      costBreakdown: breakdown,
      poolSize: result.poolSize,
      netSuccesses: result.roll?.netSuccesses,
      botch: result.roll?.botch,
    });

    const loginName = u.util.displayName(u.me, u.me);
    const seenAs = shiftedDisplayName(char, loginName);
    const costStr = spent.length ? spent.join(", ") : "no cost";
    u.send(
      `%cgYou unleash combo gift %ch${result.name}%cn%cg ` +
        `(level %cy${result.level}%cn%cg, ${costStr}).%cn`,
    );
    if (result.roll && result.poolLabel) {
      const r = result.roll;
      const outcome = r.botch
        ? "%crBOTCH%cn"
        : r.exceptional
        ? `%cgexceptional (${r.netSuccesses})%cn`
        : r.netSuccesses > 0
        ? `%cg${r.netSuccesses} success${r.netSuccesses === 1 ? "" : "es"}%cn`
        : "%cyfailure%cn";
      u.send(
        `  Roll: %cw${result.poolLabel}%cn (${r.pool}d, diff ${r.difficulty}) ` +
          `[${r.dice.join(",")}] -> ${outcome}`,
      );
    }
    if (result.action?.description) {
      u.send(`  %cwEffect:%cn ${result.action.description}`);
    }
    poseRoom(
      u,
      `%cy${seenAs}%cn weaves the combo gift %ch${result.name}%cn.`,
    );
    return true;
  }

  return false;
}

// -- VtM combination-discipline renderers (mirrors the WtA renderers) --------

function fmtDisciplineRow(def: IComboDisciplineDef): string {
  let req = formatPrereqSet(def.prereqs);
  if (def.anyOf && def.anyOf.length > 0) {
    req += ` + ${def.anyOf.map((s) => `(${formatPrereqSet(s)})`).join(" or ")}`;
  }
  return `  %ch${def.name}%cn  %cw[${def.slug}]%cn  %cu${req}%cn`;
}

async function renderVtmCatalog(): Promise<string> {
  const lines: string[] = [header("Combination Disciplines -- Catalog")];
  const all = Object.values(VTM_COMBO_DISCIPLINES).sort((a, b) =>
    a.name.localeCompare(b.name)
  );
  if (all.length === 0) {
    lines.push("  (No combination disciplines defined.)");
  } else {
    for (const def of all) lines.push(fmtDisciplineRow(def));
  }
  lines.push(footer());
  return lines.join("%r");
}

async function renderVtmKnown(char: IWoDChar): Promise<string> {
  const lines: string[] = [header("Combination Disciplines Known")];
  const known = char.comboGifts ?? [];
  if (known.length === 0) {
    lines.push("  (You know no combination disciplines.)");
  } else {
    const defs = known
      .map((s) => getComboDiscipline(s))
      .filter((d): d is IComboDisciplineDef => !!d)
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const def of defs) lines.push(fmtDisciplineRow(def));
  }
  lines.push(footer());
  return lines.join("%r");
}

async function renderVtmEligible(char: IWoDChar): Promise<string> {
  const lines: string[] = [
    header("Combination Disciplines -- Eligible to Learn"),
  ];
  const elig = eligibleComboDisciplines(char);
  if (elig.length === 0) {
    lines.push("  (No combination disciplines currently eligible.)");
  } else {
    for (const def of elig) {
      lines.push(
        `${fmtDisciplineRow(def)}  %cy(${comboDisciplineXpCost(def)} XP)%cn`,
      );
    }
  }
  lines.push(footer());
  return lines.join("%r");
}

async function renderVtmInfo(
  char: IWoDChar | null,
  def: IComboDisciplineDef,
): Promise<string> {
  const lines: string[] = [
    header(def.name),
    `  Slug:         ${def.slug}`,
    `  Source:       ${def.source}`,
    `  XP cost:      ${
      comboDisciplineXpCost(def)
    } (formula: 3 x sum of prereq levels)`,
    "  Prereqs:",
  ];
  for (const [name, lvl] of Object.entries(def.prereqs)) {
    const known = char ? (char.disciplines?.[name] ?? 0) >= lvl : false;
    const mark = known ? "%cgY%cn" : "%cr.%cn";
    lines.push(`    [${mark}] ${name} ${lvl}`);
  }
  if (def.anyOf && def.anyOf.length > 0) {
    lines.push("  Alternatives (any one additionally required):");
    for (const set of def.anyOf) {
      const known = char
        ? Object.entries(set).some(([name, lvl]) =>
          (char.disciplines?.[name] ?? 0) >= lvl
        )
        : false;
      const mark = known ? "%cgY%cn" : "%cr.%cn";
      lines.push(`    [${mark}] ${formatPrereqSet(set)}`);
    }
  }
  if (def.action.roll) {
    lines.push(
      `  Roll:         ${def.action.roll.pool} (diff ${
        def.action.roll.difficulty ?? 6
      })`,
    );
  }
  const c = def.action.cost;
  const parts: string[] = [];
  if (c?.blood) parts.push(`${c.blood} Blood`);
  if (c?.willpower) parts.push(`${c.willpower} Willpower`);
  lines.push(
    `  Cost:         ${parts.join(", ") || "(none)"}` +
      (c?.blood ? " (respecting your per-turn Blood limit)" : ""),
  );
  if (def.regainBlood) {
    lines.push(`  Regains:      up to ${def.regainBlood} Blood`);
  }
  if (def.action.duration) lines.push(`  Duration:     ${def.action.duration}`);
  lines.push(`  Effect:       ${def.action.description}`);
  lines.push(footer());
  return lines.join("%r");
}

/**
 * The Kindred combination-discipline flow. Returns false for an unknown
 * switch so the caller can print help.
 */
async function execVtm(
  u: IUrsamuSDK,
  char: IWoDChar,
  sw: string,
  arg: string,
): Promise<boolean> {
  if (sw === "info") {
    const def = getComboDiscipline(arg);
    if (!def) {
      u.send(`Unknown combination discipline: ${arg}`);
      return true;
    }
    u.send(await renderVtmInfo(char, def));
    return true;
  }

  if (sw === "eligible") {
    u.send(await renderVtmEligible(char));
    return true;
  }

  if (sw === "learn") {
    if (!arg) {
      u.send("Usage: +combo/learn <slug>");
      return true;
    }
    if (char.status !== "approved") {
      u.send("XP spending is only available on approved characters.");
      return true;
    }
    const check = canLearnComboDiscipline(char, arg);
    if (!check.ok || !check.def) {
      u.send(check.reason);
      return true;
    }
    const cost = comboDisciplineXpCost(check.def);
    if (!checkXpAfford(u, char, check.def.name, cost)) return true;
    const res = learnComboDiscipline(char, arg);
    if (!res.ok) {
      u.send(res.message);
      return true;
    }
    await commitXpCombo(
      u,
      char,
      check.def.slug,
      check.def.name,
      "combination discipline",
      "",
      cost,
    );
    return true;
  }

  if (sw === "forget") {
    if (!isStaff(u)) {
      u.send("%crPermission denied.%cn");
      return true;
    }
    if (!arg) {
      u.send("Usage: +combo/forget <slug>");
      return true;
    }
    const res = forgetComboDiscipline(char, arg);
    if (!res.ok) {
      u.send(res.message);
      return true;
    }
    await saveChar(char);
    u.send(`%cy${res.message}%cn`);
    return true;
  }

  if (sw === "use") {
    if (!arg) {
      u.send("Usage: +combo/use <slug>");
      return true;
    }

    const block = frenzyBlockMessage(char, "activate a combination discipline");
    if (block) {
      u.send(block);
      return true;
    }

    const result = activateComboDiscipline(char, arg);
    if (!result.ok) {
      u.send(result.message);
      return true;
    }

    const breakdown = result.costBreakdown ?? {};
    const spends: Array<{ pool: "blood" | "willpower"; amt: number }> = [];
    if (breakdown.blood) spends.push({ pool: "blood", amt: breakdown.blood });
    if (breakdown.willpower) {
      spends.push({ pool: "willpower", amt: breakdown.willpower });
    }

    // Pre-flight check across ALL costs BEFORE spending any (fail-closed).
    for (const s of spends) {
      const pre = spendPool(char, s.pool, s.amt);
      if (!pre.ok) {
        u.send(pre.message);
        return true;
      }
    }

    const spent: string[] = [];
    for (const s of spends) {
      const spend = spendPool(char, s.pool, s.amt);
      if (!spend.ok) {
        u.send(spend.message);
        return true;
      }
      if (s.pool === "blood") char.bloodPool = spend.remaining;
      if (s.pool === "willpower") char.willpowerCurrent = spend.remaining;
      spent.push(`-${s.amt} ${s.pool[0].toUpperCase() + s.pool.slice(1)}`);
    }

    // Regain effect (e.g. Suck It Up), capped at bloodMax by regainPool.
    if (result.regainBlood && result.regainBlood > 0) {
      const r = regainPool(char, "blood", result.regainBlood);
      if (r.ok && r.current !== undefined) {
        char.bloodPool = r.current;
        spent.push(`+${result.regainBlood} Blood`);
      }
    }

    await saveChar(char);

    gameHooks.emit("wod20th:gift-used", {
      playerId: u.me.id,
      charId: char.id,
      slug: result.slug,
      cost: result.cost ?? 0,
      costBreakdown: breakdown,
      poolSize: result.poolSize,
      netSuccesses: result.roll?.netSuccesses,
      botch: result.roll?.botch,
    });

    const loginName = u.util.displayName(u.me, u.me);
    const seenAs = shiftedDisplayName(char, loginName);
    const costStr = spent.length ? spent.join(", ") : "no cost";
    u.send(
      `%cgYou weave combination discipline %ch${result.name}%cn%cg ` +
        `(${costStr}).%cn`,
    );
    if (result.roll && result.poolLabel) {
      const r = result.roll;
      const outcome = r.botch
        ? "%crBOTCH%cn"
        : r.exceptional
        ? `%cgexceptional (${r.netSuccesses})%cn`
        : r.netSuccesses > 0
        ? `%cg${r.netSuccesses} success${r.netSuccesses === 1 ? "" : "es"}%cn`
        : "%cyfailure%cn";
      u.send(
        `  Roll: %cw${result.poolLabel}%cn (${r.pool}d, diff ${r.difficulty}) ` +
          `[${r.dice.join(",")}] -> ${outcome}`,
      );
    }
    if (result.action?.description) {
      u.send(`  %cwEffect:%cn ${result.action.description}`);
    }
    poseRoom(
      u,
      `%cy${seenAs}%cn weaves the combination discipline %ch${result.name}%cn.`,
    );
    return true;
  }

  return false;
}

// -- Command registration ----------------------------------------------------

addCmd({
  name: "+combo",
  pattern: /^\+combo(?:\/(\S+))?\s*(.*)/i,
  lock: "connected",
  category: "Werewolf",
  help: `+combo[/switch] [<arg>]  -- combo gifts & disciplines, routed by splat.

Garou (WtA) browse and learn combo gifts; Kindred (VtM) browse and learn
combination disciplines. One command family for both.

SYNTAX
  +combo                      List what you know (per your splat).
  +combo/list                 List the full catalog (per your splat).
  +combo/info <slug>          Details, prereqs, and cost for one combo.
  +combo/eligible             List combos you currently qualify to learn.
  +combo/learn <slug>         Spend XP to learn a combo (prereqs required).
  +combo/use <slug>           Activate a known combo.
  +combo/forget <slug>        (Staff) Remove a combo from your known list.

EXAMPLES
  +combo/list
  +combo/info cooking-the-books       (Garou: combo gift)
  +combo/info tenebrous-veil          (Kindred: combination discipline)
  +combo/learn tenebrous-veil
  +combo/use tenebrous-veil

SEE ALSO: +help combo, +help gift, +help discipline`,

  exec: async (u: IUrsamuSDK) => {
    const sw = (u.cmd.args[0] ?? "").toLowerCase().trim();
    const arg = u.util.stripSubs(u.cmd.args[1] ?? "").trim();

    // /list -- catalog (catalog choice follows the player's splat when
    // they have a char; legacy WtA catalog otherwise).
    if (sw === "list") {
      const char = await findByPlayer(u.me.id);
      if (char?.splat === "vtm") {
        u.send(await renderVtmCatalog());
      } else {
        u.send(await renderCatalog());
      }
      return;
    }

    // /info -- usage without arg.
    if (sw === "info" && !arg) {
      u.send("Usage: +combo/info <slug>");
      return;
    }

    // From here, an owned character is required.
    const char = await findByPlayer(u.me.id);
    if (!char) {
      u.send("You have no character on file.");
      return;
    }

    if (char.splat !== "wta" && char.splat !== "vtm") {
      u.send(
        "Only Garou (WtA) or Kindred (VtM) characters can use combo gifts.",
      );
      return;
    }

    if (char.splat === "vtm") {
      if (await execVtm(u, char, sw, arg)) return;
      u.send(`Unknown switch: /${sw}. See +help combo.`);
      return;
    }

    if (await execWta(u, char, sw, arg)) return;
    u.send(`Unknown switch: /${sw}. See +help combo.`);

    void knowsCombo; // tree-shaking guard for unused export
    void knowsComboDiscipline; // ditto
  },
});
