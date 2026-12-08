/** Vampire powers (supplement Ch.3) — the AB-only powers, designed here.
 *
 * These five have no counterpart in the base rules, so their mechanics are
 * built from the base's vocabulary: resisted Willpower rolls (Hypnosis
 * , the Resistance quality's "adds her Resistance level to any
 * rolls against being controlled or dominated through supernatural means"
 * , and one-roll-many-targets (gang-up and multi-actions).
 *
 * Every power states a resistance opportunity, a duration, a scope, and
 * limits, as the supplement requires (Ch.2).
 */
import { canonicalSlug, VAMPIRE_AGES } from "./data.ts";
import { d10 } from "./sensing.ts";
import { successLevels } from "./rules.ts";
import type { ICinChar, IVampireAge } from "./types.ts";

/** The vampire powers a character may hold. */
export const VAMPIRE_POWER_SLUGS = [
  "blood-sense",
  "gaze",
  "voice",
  "deep-mesmerism",
  "animal-to-call",
  "dream-walker",
  "psychic-feeding",
  "master-vampire",
  "blood-bond",
  "mass-mesmerism",
  "advanced-animal-call",
  "territorial-presence",
  "human-servant-bond",
];

/** How many animals a caller may have at once. */
export function animalsCallable(c: ICinChar): number {
  return c.qualities.some((e) =>
      canonicalSlug(e.slug) === "advanced-animal-call"
    )
    ? 3
    : 1;
}

/** True when a contested call is resolved in the caller's favour. */
export function callWinsTies(c: ICinChar): boolean {
  return c.qualities.some((e) =>
    canonicalSlug(e.slug) === "advanced-animal-call"
  );
}

/**
 * Resistance to supernatural control.
 *
 * The base Resistance quality applies to "the hypnotic powers some demons
 * and vampires have". A Master's dominance and a territorial
 * claim both subtract from it.
 */
export function resistanceBonus(c: ICinChar): number {
  return c.qualities
    .filter((e) => canonicalSlug(e.slug) === "resistance")
    .reduce((sum, e) => sum + (e.level || 1), 0);
}

/**
 * Modifier applied to a resistance roll the target makes against the
 * master.
 *
 * A Master's aura is felt by lesser supernaturals wherever the Master
 * is; a territorial claim reaches further, into the claimed place.
 */
export function dominancePenalty(
  target: ICinChar,
  master: ICinChar,
  inTerritory = false,
): number {
  if (!lesserSupernatural(target)) return 0;
  let penalty = 0;
  if (hasMasterAura(master)) penalty += 2;
  if (inTerritory && territoryOf(master)) penalty += 2;
  return penalty;
}

/** Is the character a Master Vampire? */
export function hasMasterAura(c: ICinChar): boolean {
  return c.qualities.some((e) => canonicalSlug(e.slug) === "master-vampire");
}

/** The place the character has claimed, if any. */
export function territoryOf(c: ICinChar): string {
  return c.territory ?? "";
}

/**
 * Is the character a supernatural of lesser rank than a Master Vampire?
 *
 * Vampires who are not Masters, lycanthropes who are not Alphas, and
 * the undead all feel a Master's dominance.
 */
export function lesserSupernatural(c: ICinChar): boolean {
  if (hasMasterAura(c)) return false;
  if (isAlpha(c)) return false;
  const supernatural = c.qualities.some((e) => {
    const s = canonicalSlug(e.slug);
    return [
      "vampire",
      "werewolf",
      "revenant",
      "animator",
      "zombie",
      "immortal",
    ].includes(s);
  });
  return supernatural || c.template?.toLowerCase() === "lycanthrope";
}

/** Is the character an Alpha? */
export function isAlpha(c: ICinChar): boolean {
  return ["alpha-i", "alpha-ii", "alpha-iii"].some((s) =>
    c.qualities.some((e) => canonicalSlug(e.slug) === s)
  );
}

/**
 * The vampire age tier.
 *
 * The base Age Quality is two points per level and each level adds one
 * century, so the tier follows the character's age in centuries.
 */
export function vampireTier(c: ICinChar): IVampireAge | undefined {
  const centuries = ageCenturies(c);
  if (centuries < 1) return undefined;
  let best: IVampireAge | undefined;
  for (const t of VAMPIRE_AGES) {
    if (centuries >= t.centuries) best = t;
  }
  return best;
}

/** The character's age in centuries (one per Age level). */
export function ageCenturies(c: ICinChar): number {
  return c.qualities
    .filter((e) => canonicalSlug(e.slug) === "age")
    .reduce((sum, e) => sum + (e.level || 1), 0);
}

/** How many vampire powers the character holds. */
export function vampirePowerCount(c: ICinChar): number {
  return c.qualities.filter((e) =>
    VAMPIRE_POWER_SLUGS.includes(canonicalSlug(e.slug))
  ).length;
}

/**
 * Is the character within their age tier's power ceiling?
 *
 * The recovered tiers (Fledgling 7, Established 8, Elder 9, Ancient 10+)
 * count the vampire powers a vampire of that age may carry; there are
 * exactly seven non-Master vampire powers, so a Fledgling may hold all of
 * them but no Master Vampire.
 */
export function overPowerCeiling(c: ICinChar): boolean {
  const tier = vampireTier(c);
  if (!tier || tier.powerCeiling == null) return false;
  return vampirePowerCount(c) > tier.powerCeiling;
}

/**
 * Resolve a contested animal call.
 *
 * The handler resists with a Willpower (doubled) roll; the caller's
 * result wins ties only with Advanced Animal Call.
 */
export function resolveCall(
  caller: ICinChar,
  handlerRoll: number,
  handlerWillpower: number,
): { called: boolean; callerTotal: number; handlerTotal: number } {
  const callerTotal = (caller.attrs.willpower ?? 0) * 2 + d10();
  const handlerTotal = handlerWillpower * 2 + handlerRoll;
  const called = callWinsTies(caller)
    ? callerTotal >= handlerTotal
    : callerTotal > handlerTotal;
  return { called, callerTotal, handlerTotal };
}

/**
 * Resolve a mass mesmerism: one roll from the Master, each person in
 * range rolls against it.
 */
export function resolveMassMesmerism(
  master: ICinChar,
  victims: { c: ICinChar; roll: number }[],
): { masterTotal: number; affected: string[]; resisted: string[] } {
  const masterTotal = (master.attrs.willpower ?? 0) * 2 + d10();
  const affected: string[] = [];
  const resisted: string[] = [];
  for (const v of victims) {
    const targetTotal = (v.c.attrs.willpower ?? 0) * 2 + v.roll +
      resistanceBonus(v.c) +
      dominancePenalty(v.c, master);
    const name = v.c.name || "someone";
    if (targetTotal < masterTotal) affected.push(name);
    else resisted.push(name);
  }
  return { masterTotal, affected, resisted };
}

/** Success Levels of a resisted contest total. */
export function contestSL(total: number): number {
  return successLevels(total);
}
