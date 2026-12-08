/** Sheet + context formatting (78-col, MUSH codes closed with %cn).
 * Layout via engine header/divider/footer so game.layout.* config
 * and registerHeader/Divider/Footer stacks win. */
import { divider, footer, header } from "@ursamu/mush";
import { SKILLS, traitDef } from "./data.ts";
import type { SheetGearView } from "./gear-object.ts";
import {
  ATTR_LABELS,
  type AttrKey,
  type ICinChar,
  type IQEntry,
} from "./types.ts";
import { maxLP, remainingLP, woundPenalty } from "./injury.ts";
import { attrTotal as ruleAttrTotal } from "./rules.ts";

const W = 78;

function y(s: string): string {
  return `%cy${s}%cn`;
}

/** Engine divider section: blank, bold title, rule (config-aware). */
function sect(title: string): string[] {
  return divider(title, "-", W).split("\n");
}

export const TIERS: Record<string, string> = {
  whitehat: "Mortal",
  hero: "Hero",
  experienced: "Veteran",
};

export function attrTotal(c: ICinChar, key: AttrKey): number {
  return ruleAttrTotal(c, key);
}

export function val(v: string, fallback: string): string {
  const t = v.trim();
  return t.length ? t : fallback;
}

/** `Name(note)` cell for a trait entry. */
export function traitName(e: IQEntry): string {
  const q = traitDef(e.slug);
  const nm = q?.name ?? e.slug;
  return e.note ? `${nm}(${e.note})` : nm;
}

/**
 * Level cell for a trait.
 *
 * A package has no level, so the cell is left blank — the traits list
 * only shows traits the character owns, and a blank reads as "bought,
 * no rating" where "--" would read as "not taken" (the Skills list
 * uses "--" for exactly that).
 */
export function traitLabel(e: IQEntry): string {
  const q = traitDef(e.slug);
  const rated = q
    ? ("perLevel" in q && !!q.perLevel) ||
      ("levelCosts" in q && !!q.levelCosts)
    : false;
  if (rated || e.level > 1) return String(e.level);
  return "";
}

/** Two-column grid (78-col): `${name.padEnd(31)}${v.padStart(5)}` per half. */
export function grid2(cells: [string, string][]): string[] {
  const lines: string[] = [];
  for (let i = 0; i < cells.length; i += 2) {
    const l = cells[i];
    const r = cells[i + 1];
    const row = ` ${l[0].padEnd(31)}${l[1].padStart(5)}` +
      (r ? `    ${r[0].padEnd(31)}${r[1].padStart(5)}` : "");
    lines.push(row.trimEnd());
  }
  return lines;
}

export function attrBonusLine(b?: Partial<Record<string, number>>): string {
  if (!b) return "no attribute bonus";
  const short: Record<string, string> = {
    strength: "Str",
    dexterity: "Dex",
    constitution: "Con",
    intelligence: "Int",
    perception: "Per",
    willpower: "Wil",
  };
  const parts = Object.entries(b).map(
    ([k, v]) => `+${v} ${short[k] ?? k}`,
  );
  return parts.length ? parts.join(", ") : "no attribute bonus";
}

/** Format equipped gear block (objects preferred over sheet slugs). */
export function formatGearSection(gear?: SheetGearView | null): string[] {
  const lines = [...sect("GEAR")];
  const w = gear?.weapon;
  const a = gear?.armor;
  if (!w && !a) {
    lines.push(` Weapon: --`.padEnd(41) + `Armor: --`);
    return lines;
  }
  const wLabel = w ? `${w.name}${w.source === "object" ? "" : " *"}` : "--";
  const aLabel = a ? `${a.name}${a.source === "object" ? "" : " *"}` : "--";
  lines.push(
    ` Weapon: ${wLabel}`.padEnd(41).slice(0, 41) +
      `Armor: ${aLabel}`,
  );
  if (w?.detail) {
    lines.push(`  ${w.detail}`);
  }
  if (a?.detail) {
    lines.push(`  ${a.detail}`);
  }
  if ((w && w.source === "sheet") || (a && a.source === "sheet")) {
    lines.push(`  * sheet slug (no equipped object)`);
  }
  return lines;
}

export function formatSheet(
  targetName: string,
  c: ICinChar,
  gear?: SheetGearView | null,
): string {
  const lpMax = maxLP(c);
  const lpCur = remainingLP(c);
  const pen = woundPenalty(c);
  const tier = (TIERS[c.type] ?? "--") + (c.older ? ", Older Set" : "");
  const lines: string[] = header(
    `Character sheet for: ${targetName}`,
    "=",
    W,
  ).split("\n");
  lines.push(
    ` Concept: ${val(c.concept, "--").slice(0, 24)}`.padEnd(41) +
      `Tier: ${tier}`,
  );
  lines.push(
    ` Template: ${val(c.template, templateOf(c)).slice(0, 40)}`,
  );
  // Gear after header identity, before attributes — combat-relevant.
  lines.push(...formatGearSection(gear ?? sheetGearFromChar(c)));
  lines.push(...sect("ATTRIBUTES"));
  const phys: AttrKey[] = ["strength", "dexterity", "constitution"];
  const mental: AttrKey[] = [
    "intelligence",
    "perception",
    "willpower",
  ];
  const attrCells: [string, string][] = [];
  for (let i = 0; i < 3; i++) {
    attrCells.push([
      ATTR_LABELS[phys[i]],
      String(attrTotal(c, phys[i])),
    ]);
    attrCells.push([
      ATTR_LABELS[mental[i]],
      String(attrTotal(c, mental[i])),
    ]);
  }
  lines.push(...grid2(attrCells));
  lines.push(...sect("SKILLS"));
  const skillCells: [string, string][] = SKILLS.map((s) => [
    s.name,
    String(c.skills[s.slug] ?? 0) === "0" ? "--" : String(c.skills[s.slug]),
  ]);
  lines.push(...grid2(skillCells));
  lines.push(...sect("QUALITIES & POWERS"));
  if (c.qualities.length === 0) lines.push(` (none)`);
  else {
    lines.push(
      ...grid2(
        c.qualities.map((e) =>
          [traitName(e), traitLabel(e)] as [string, string]
        ),
      ),
    );
  }
  lines.push(...sect("DRAWBACKS"));
  if (c.drawbacks.length === 0) lines.push(` (none)`);
  else {
    lines.push(
      ...grid2(
        c.drawbacks.map((e) =>
          [traitName(e), traitLabel(e)] as [string, string]
        ),
      ),
    );
  }
  lines.push(` Template Weaknesses: ${val(c.weaknesses, "None")}`);
  lines.push(...sect("HEALTH & PROGRESS"));
  const left = (s: string) => s.padEnd(41).slice(0, 41);
  lines.push(
    ` ${left(`Life Points: ${lpCur} / ${lpMax}`)}` +
      `Drama Points: ${c.dramaPoints - c.dramaSpent}`,
  );
  const hurt: string[] = [];
  if (pen > 0) hurt.push(`wound penalty -${pen} to combat rolls`);
  if (lpCur <= -10 && !c.stabilized) hurt.push("dying — roll +survival");
  else if (lpCur <= 0) hurt.push("roll +conscious to stay up");
  if (c.stabilized) hurt.push("stabilized");
  if (hurt.length > 0) lines.push(` Injury: ${hurt.join("; ")}`);
  const mood: string[] = [];
  if (c.fury) mood.push("Righteous Fury (+5 attacks)");
  if (c.grief) mood.push("grief-stricken (-2 rolls, no feats/twists/fury)");
  if (c.aidBonus) mood.push("heroic aid +10 on next roll");
  if ((c.dramaDebt ?? 0) > 0) mood.push(`resurrection debt ${c.dramaDebt}`);
  if (mood.length > 0) lines.push(` Drama: ${mood.join("; ")}`);
  const mg: string[] = [];
  if ((c.boostUses ?? 0) > 0) {
    mg.push(`boost +${c.boostLevels} (${c.boostUses} uses left)`);
  }
  if (c.boostCrash) mg.push("crashed — +rest to recover");
  if (c.ties) mg.push(`${c.ties} ties`);
  if ((c.castLog?.length ?? 0) > 0) mg.push(`fatigue x${c.castLog.length}`);
  if (mg.length > 0) lines.push(` Magic: ${mg.join("; ")}`);
  if (c.stance === "fulldef") {
    lines.push(` Stance: Full Defense (+3 defense, no attacks)`);
  } else if (c.stance === "fulloff") {
    lines.push(` Stance: Full Offense (+2 attacks, no defense)`);
  } else if (c.stance === "down") {
    lines.push(` Stance: Knocked Down (-4, a Turn to stand)`);
  }
  lines.push(
    ` ${left(`Conditions: ${val(c.conditions, "None")}`.slice(0, 41))}` +
      `XP: ${c.xpEarned - c.xpSpent} avail / ${c.xpEarned} earned`,
  );
  lines.push(
    ` ${left(`Current Form: ${val(c.currentForm, "Human")}`.slice(0, 41))}` +
      `Active Effects: ${val(c.activeEffects, "None")}`,
  );
  lines.push(...sect("STAFF NOTES"));
  const approval = c.status === "approved"
    ? "Approved"
    : c.status === "submitted"
    ? "Pending"
    : c.status === "revision"
    ? "Revision"
    : "Unsubmitted";
  lines.push(
    ` ${left(`Approval: ${approval}`)}` +
      `Reviewed by: ${val(c.reviewedBy, "--")}`,
  );
  if (c.reviewNote) {
    lines.push(` Notes: ${c.reviewNote}`);
  }
  lines.push(footer("", "=", W));
  return lines.join("%r");
}

/**
 * Sync fallback when inventory was not scanned: catalog names from
 * sheet slugs only (marked as sheet source by resolveSheetGear path).
 */
export function sheetGearFromChar(c: ICinChar): SheetGearView {
  // Lazy import avoided — callers with inventory should pass gear.
  // Minimal: names only via slug strings for offline formatSheet tests.
  const weapon = c.weapon?.trim()
    ? {
      name: c.weapon,
      slug: c.weapon,
      detail: "",
      source: "sheet" as const,
    }
    : null;
  const armor = c.armor?.trim()
    ? {
      name: c.armor,
      slug: c.armor,
      detail: "",
      source: "sheet" as const,
    }
    : null;
  return { weapon, armor };
}

/** First supernatural template quality, else Human. */
export function templateOf(c: ICinChar): string {
  const sup = ["vampire", "werewolf", "revenant", "robot", "chosen-one"];
  const hit = c.qualities.find((e) => sup.includes(e.slug));
  return hit ? (traitDef(hit.slug)?.name ?? hit.slug) : "Human";
}

export interface IRollResult {
  roll: number;
  modifiers: number;
  total: number;
  sl: number;
  label: string;
}
