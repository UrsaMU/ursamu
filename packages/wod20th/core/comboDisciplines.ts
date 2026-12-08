// core/comboDisciplines.ts -- Pure helpers for VtM combination disciplines
// (lookup, discipline-level eligibility, XP = 3 x sum of prereq levels,
// learn/forget, cost preflight + activation roll). Persistence, pool spends,
// and the frenzy gate live in the command layer; this file mutates only
// `char.comboGifts` (same storage as WtA combo gifts -- slug namespaces are
// disjoint and the operation is splat-routed). Blood costs are gated by the
// generation per-turn limit (fail-closed: over-limit costs are rejected,
// never silently capped).
import type {
  IComboDisciplineDef,
  IGiftActionCost,
  IWoDChar,
} from "./types.ts";
import {
  DEFAULT_DIFFICULTY,
  type IDiceRoll,
  resolvePoolExpr,
  rollDice,
} from "./dice.ts";
import { VTM_COMBO_DISCIPLINES } from "../splats/vtm/data/comboDisciplines.ts";
import { bloodPerTurnLimit } from "./pools.ts";
import { IComboActivation, type IComboOpResult } from "./comboGifts.ts";
import { isKindred } from "./kindred.ts";
import { woundPenalty } from "./wounds.ts";

/** Normalize a user-supplied slug to lookup key form. */
function normSlug(slug: string): string {
  return (slug ?? "").toLowerCase().trim().replace(/\s+/g, "-");
}

function normName(name: string): string {
  return (name ?? "").toLowerCase().trim().replace(/\s+/g, " ");
}

/** Case-insensitive lookup of a discipline's current dots on the char. */
function discLevel(char: IWoDChar, name: string): number {
  const q = normName(name);
  if (!q) return 0;
  for (const [k, v] of Object.entries(char.disciplines ?? {})) {
    if (normName(k) === q && typeof v === "number") return v;
  }
  return 0;
}

/** Sum of the discipline levels in one prereq set (used for XP cost). */
function setLevels(set: Record<string, number>): number {
  return Object.values(set).reduce((sum, n) => sum + n, 0);
}

/** Look up a combo discipline by slug (accepts hyphen/space variants). */
export function getComboDiscipline(
  slug: string,
): IComboDisciplineDef | undefined {
  const key = normSlug(slug);
  if (!key) return undefined;
  if (VTM_COMBO_DISCIPLINES[key]) return VTM_COMBO_DISCIPLINES[key];
  // Tolerate space-separated input ("tenebrous veil").
  for (const def of Object.values(VTM_COMBO_DISCIPLINES)) {
    if (def.name.toLowerCase() === slug.toLowerCase().trim()) return def;
  }
  return undefined;
}

/** Does the character's discipline dots satisfy one prereq set entirely? */
function meetsSet(char: IWoDChar, set: Record<string, number>): boolean {
  return Object.entries(set).every(([name, lvl]) =>
    discLevel(char, name) >= lvl
  );
}

/**
 * Requirement check: the base `prereqs` set must always be met, and when
 * `anyOf` alternatives exist at least one must ALSO be met.
 */
export function prereqsMet(
  char: IWoDChar,
  def: IComboDisciplineDef,
): boolean {
  if (!meetsSet(char, def.prereqs)) return false;
  if (def.anyOf && def.anyOf.length > 0) {
    return def.anyOf.some((set) => meetsSet(char, set));
  }
  return true;
}

/** Human-readable list of name+level (no discipline) entries. */
export function formatPrereqSet(set: Record<string, number>): string {
  return Object.entries(set)
    .map(([name, lvl]) => `${name} ${lvl}`)
    .join(" + ");
}

/** What the character is missing, for canLearn messages. */
function missingPrereqList(
  char: IWoDChar,
  def: IComboDisciplineDef,
): string {
  const missing: string[] = Object.entries(def.prereqs)
    .filter(([name, lvl]) => discLevel(char, name) < lvl)
    .map(([name, lvl]) => `${name} ${lvl}`);
  if (def.anyOf && def.anyOf.length > 0) {
    const alt = def.anyOf
      .map((set) => `(${formatPrereqSet(set)})`)
      .join(" or ");
    if (!def.anyOf.some((set) => meetsSet(char, set))) {
      missing.push(alt);
    }
  }
  return missing.join(", ");
}

/** All combos this character currently qualifies to learn (not yet known). */
export function eligibleComboDisciplines(
  char: IWoDChar,
): IComboDisciplineDef[] {
  const known = new Set((char.comboGifts ?? []).map((s) => s.toLowerCase()));
  return Object.values(VTM_COMBO_DISCIPLINES).filter((def) =>
    !known.has(def.slug) && prereqsMet(char, def)
  );
}

/** Has the character learned this combo? */
export function knowsComboDiscipline(char: IWoDChar, slug: string): boolean {
  const def = getComboDiscipline(slug);
  if (!def) return false;
  return (char.comboGifts ?? []).some((s) => s.toLowerCase() === def.slug);
}

/** Boolean + reason: can this char learn the named combo? */
export function canLearnComboDiscipline(
  char: IWoDChar,
  slug: string,
): { ok: boolean; reason: string; def?: IComboDisciplineDef } {
  const def = getComboDiscipline(slug);
  if (!def) {
    return { ok: false, reason: `Unknown combination discipline: ${slug}` };
  }
  if (knowsComboDiscipline(char, def.slug)) {
    return { ok: false, reason: `${def.name} is already known.`, def };
  }
  if (!prereqsMet(char, def)) {
    return {
      ok: false,
      reason: `Missing prereq discipline(s): ${missingPrereqList(char, def)}.`,
      def,
    };
  }
  return { ok: true, reason: "", def };
}

/**
 * XP cost to learn a VtM combo = 3 x sum of prereq levels, using the
 * cheapest `anyOf` set when alternatives exist. `xpCostOverride` (book
 * citation) wins. Throws on malformed data entries so a broken def can
 * never grant free or negative-cost combos.
 */
export function comboDisciplineXpCost(def: IComboDisciplineDef): number {
  const all = Object.values(def.prereqs);
  for (const set of def.anyOf ?? []) all.push(...Object.values(set));
  for (const lvl of all) {
    if (!Number.isInteger(lvl) || lvl < 1 || lvl > 5) {
      throw new Error(
        `Invalid combo discipline prereq level: ${lvl} (must be integer 1-5)`,
      );
    }
  }
  if (def.xpCostOverride !== undefined) {
    if (
      !Number.isInteger(def.xpCostOverride) || def.xpCostOverride <= 0
    ) {
      throw new Error(
        `Invalid xpCostOverride for ${def.slug}: ${def.xpCostOverride}`,
      );
    }
    return def.xpCostOverride;
  }
  let levels = setLevels(def.prereqs);
  if (def.anyOf && def.anyOf.length > 0) {
    levels += Math.min(...def.anyOf.map(setLevels));
  }
  return levels * 3;
}

/**
 * Add a combo to the character's learned list. Pure: mutates char.comboGifts.
 * Caller still spends XP and persists.
 */
export function learnComboDiscipline(
  char: IWoDChar,
  slug: string,
): IComboOpResult {
  const check = canLearnComboDiscipline(char, slug);
  if (!check.ok || !check.def) return { ok: false, message: check.reason };
  char.comboGifts = [...(char.comboGifts ?? []), check.def.slug];
  return { ok: true, message: `Learned ${check.def.name}.` };
}

/** Remove a combo from the known list. Pure; caller persists. */
export function forgetComboDiscipline(
  char: IWoDChar,
  slug: string,
): IComboOpResult {
  const def = getComboDiscipline(slug);
  if (!def) {
    return { ok: false, message: `Unknown combination discipline: ${slug}` };
  }
  if (!knowsComboDiscipline(char, def.slug)) {
    return { ok: false, message: `${def.name} is not known.` };
  }
  char.comboGifts = (char.comboGifts ?? []).filter((s) =>
    s.toLowerCase() !== def.slug
  );
  return { ok: true, message: `Forgot ${def.name}.` };
}

/**
 * Affordability preflight for Blood / Willpool costs (fail-closed). Blood
 * above the generation per-turn limit is rejected outright, never capped.
 */
export function canAffordDisciplineCost(
  char: IWoDChar,
  cost: IGiftActionCost,
): string | null {
  if (cost.blood && cost.blood > 0) {
    const cur = char.bloodPool ?? 0;
    if (cur < cost.blood) {
      return `Insufficient Blood (${cur}/${cost.blood}).`;
    }
    const perTurn = bloodPerTurnLimit(char);
    if (cost.blood > perTurn) {
      return `Cannot spend ${cost.blood} Blood in a turn -- your limit is ${perTurn}.`;
    }
  }
  if (cost.willpower && cost.willpower > 0) {
    const cur = char.willpowerCurrent ?? char.willpower ?? 0;
    if (cur < cost.willpower) {
      return `Insufficient Willpower (${cur}/${cost.willpower}).`;
    }
  }
  return null;
}

/**
 * Resolve a VtM combination-discipline activation: validates known,
 * pre-flights costs (including the per-turn blood limit), and (when
 * declared) rolls the action pool. The caller MUST still spend the pooled
 * resources, apply any `regainBlood`, persist, and pose the room.
 */
export function activateComboDiscipline(
  char: IWoDChar,
  slug: string,
): IComboActivation {
  // Fail-closed splat gate: the command layer routes by splat, but direct
  // callers must not be able to spend Kindred vitae through WtA-style paths.
  if (!isKindred(char)) {
    return {
      ok: false,
      slug: normSlug(slug),
      message: "Only Kindred characters can use combination disciplines.",
    };
  }
  const key = normSlug(slug);
  if (!key) {
    return { ok: false, slug: key, message: "Usage: +combo/use <slug>" };
  }
  const def = getComboDiscipline(key);
  if (!def) {
    return {
      ok: false,
      slug: key,
      message: `Unknown combination discipline: ${slug}`,
    };
  }
  if (!knowsComboDiscipline(char, def.slug)) {
    return {
      ok: false,
      slug: def.slug,
      name: def.name,
      message: `You have not learned ${def.name}.`,
    };
  }

  const action = def.action;
  const costBreakdown: IGiftActionCost = action.cost ?? {};

  const shortfall = canAffordDisciplineCost(char, costBreakdown);
  if (shortfall) {
    return {
      ok: false,
      slug: def.slug,
      name: def.name,
      action,
      costBreakdown,
      message: shortfall,
    };
  }

  let roll: IDiceRoll | undefined;
  let poolSize: number | undefined;
  let poolLabel: string | undefined;
  if (action.roll) {
    const resolved = resolvePoolExpr(char, action.roll.pool);
    if (!resolved) {
      return {
        ok: false,
        slug: def.slug,
        name: def.name,
        action,
        costBreakdown,
        message: `Cannot resolve pool: ${action.roll.pool}`,
      };
    }
    // Wound penalties apply to every dice pool, as with gifts/WtA combos.
    poolSize = Math.max(0, resolved.pool - woundPenalty(char));
    poolLabel = action.roll.pool;
    if (poolSize <= 0) {
      return {
        ok: false,
        slug: def.slug,
        name: def.name,
        action,
        costBreakdown,
        poolSize,
        poolLabel,
        message: `Insufficient dice pool for ${poolLabel} (${poolSize}).`,
      };
    }
    roll = rollDice(poolSize, action.roll.difficulty ?? DEFAULT_DIFFICULTY);
  }

  return {
    ok: true,
    slug: def.slug,
    name: def.name,
    cost: 0,
    costBreakdown,
    action,
    poolSize,
    poolLabel,
    roll,
    regainBlood: def.regainBlood,
    message: `${def.name} activated.`,
  };
}
