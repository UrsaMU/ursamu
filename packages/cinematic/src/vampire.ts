/** Vampire rules (supplement Ch.3, resolved against the base rules).
 *
 * The base race package gives:
 *   - +3 Strength, +2 Dexterity, +2 Constitution, two Hard to Kill
 *   - +2 to hearing and smell/taste Perception rolls, +4 for blood
 *   - one-fifth damage from bullets; other weapons hurt normally
 *   - one Life Point per Constitution level every hour (fire: per day)
 *   - immortal; vulnerable to sunlight, holy symbols, stakes through
 *     the heart, and beheading
 */
import { canonicalSlug, templateDef } from "./data.ts";
import { d10 } from "./sensing.ts";
import { attrTotal, successLevels } from "./rules.ts";
import type { ICinChar, ITemplatePerks } from "./types.ts";

/** The perks the character's template grants, if any. */
export function templatePerks(c: ICinChar): ITemplatePerks | undefined {
  if (!c.template) return undefined;
  return templateDef(c.template)?.perks;
}

/** Regeneration level the character holds. */
export function regenerationLevel(c: ICinChar): number {
  return c.qualities
    .filter((e) => canonicalSlug(e.slug) === "regeneration")
    .reduce((sum, e) => sum + (e.level || 1), 0);
}

/**
 * Life Points healed by one regeneration period.
 *
 * "Regeneration always works in blocks of Life Points equal to the
 * character's Constitution level" (base rules).
 */
export function regenAmount(c: ICinChar): number {
  const lvl = regenerationLevel(c);
  if (lvl < 1) return 0;
  // The character's Constitution, template bonuses included.
  return attrTotal(c, "constitution");
}

/** How often the character's regeneration happens. */
export function regenPeriod(c: ICinChar): "hour" | "minute" | "turn" {
  const lvl = regenerationLevel(c);
  if (lvl >= 3) return "turn";
  if (lvl === 2) return "minute";
  return "hour";
}

/** Bonus to hearing and smell/taste Perception rolls. */
export function senseBonus(c: ICinChar): number {
  return templatePerks(c)?.senses ?? 0;
}

/** The bigger bonus when the scent in question is blood. */
export function bloodSenseBonus(c: ICinChar): number {
  return templatePerks(c)?.bloodSenses ?? 0;
}

/**
 * Bonus to a Notice roll when tracking blood.
 *
 * The Vampire package grants +2 to hearing and smell/taste Perception
 * rolls, +4 when blood is involved (base rules). Blood Sense
 * is the same bonus bought separately.
 */
export function bloodTrackingBonus(
  sensor: ICinChar,
  target: ICinChar,
): number {
  if (!isVampire(target)) return 0;
  const fromPower =
    sensor.qualities.some((e) => canonicalSlug(e.slug) === "blood-sense")
      ? 4
      : 0;
  return Math.max(bloodSenseBonus(sensor), fromPower);
}

/**
 * Iron Mind: the mind cannot be read.
 *
 * The base rules: "immune to all forms of Telepathy ... and all
 * spells or powers that seek to read or control his thoughts or
 * emotions." It does not block senses that read power rather than minds
 * (Basic Supernatural Sense, The Sight).
 */
export function mindProtected(c: ICinChar): boolean {
  return c.qualities.some((e) => canonicalSlug(e.slug) === "iron-mind");
}

/** Is the character a vampire (template or power)? */
export function isVampire(c: ICinChar): boolean {
  if (c.template?.toLowerCase() === "vampire") return true;
  return c.qualities.some((e) => canonicalSlug(e.slug) === "vampire");
}

/** Divisor applied to Bullet damage, if the character resists bullets. */
export function bulletDivisor(c: ICinChar): number {
  return templatePerks(c)?.bulletDivisor ?? 1;
}

/**
 * Divisor the Reduced Damage quality applies to a damage type.
 *
 * Level 1 halves, level 2 divides by five, level 3 by ten (base rules
 * ). The damage type goes in the trait's note.
 */
export function reducedDamageDivisor(
  c: ICinChar,
  damageType: string,
): number {
  const e = c.qualities.find((x) => canonicalSlug(x.slug) === "reduced-damage");
  if (!e) return 1;
  const note = (e.note ?? "").trim().toLowerCase();
  if (!note || note !== damageType.toLowerCase()) return 1;
  return e.level >= 3 ? 10 : e.level === 2 ? 5 : 2;
}

/** Damage multiplier when a vulnerability is exploited. */
export function vulnerabilityMultiplier(
  c: ICinChar,
  kind: string,
): number {
  const vulns = templatePerks(c)?.vulnerabilities ?? [];
  const hit = vulns.find((v) => v.kind === kind);
  if (hit) return hit.multiplier;
  // The Vulnerability drawback: level 2 doubles the damage, level 3
  // multiplies it by five (base rules).
  const e = c.drawbacks.find((x) => canonicalSlug(x.slug) === "vulnerability");
  if (!e) return 1;
  const note = (e.note ?? "").trim().toLowerCase();
  if (!note || note !== kind.trim().toLowerCase()) return 1;
  return e.level >= 3 ? 5 : 2;
}

/** How long the character has gone without blood. */
export function daysWithoutBlood(c: ICinChar): number {
  return c.daysSinceBlood ?? 0;
}

/**
 * Starvation penalties.
 *
 * "After two days, each day without food lowers the vamp's Strength and
 * Constitution by one" (base rules).
 */
export function starvationPenalty(c: ICinChar): {
  strength: number;
  constitution: number;
} {
  const days = daysWithoutBlood(c);
  if (days <= 2) return { strength: 0, constitution: 0 };
  const loss = days - 2;
  return { strength: -loss, constitution: -loss };
}

/**
 * A resisted Willpower contest (base rules, Hypnosis).
 *
 * Both sides roll Willpower doubled. Unless the target beats or ties
 * the result, the actor's power lands.
 */
export function resolveMesmerism(
  actor: ICinChar,
  target: ICinChar,
  actorRoll: number,
  targetRoll: number,
): {
  resisted: boolean;
  actorTotal: number;
  targetTotal: number;
  sl: number;
} {
  const actorTotal = (actor.attrs.willpower ?? 0) * 2 + actorRoll;
  const targetTotal = (target.attrs.willpower ?? 0) * 2 + targetRoll;
  return {
    resisted: targetTotal >= actorTotal,
    actorTotal,
    targetTotal,
    sl: successLevels(actorTotal),
  };
}

/**
 * Commands that the supplement forbids.
 *
 * "The prior supplement excludes forced sexual or romantic actions."
 */
const FORBIDDEN_COMMANDS = [
  "sex",
  "sexual",
  "kiss",
  "kissed",
  "seduce",
  "seduc",
  "love",
  "loves",
  "romance",
  "romantic",
  "bed",
  "undress",
  "strip",
  "embrace",
  "hug",
];

export function forbiddenMesmerism(text: string): boolean {
  const t = text.toLowerCase();
  return FORBIDDEN_COMMANDS.some((w) => new RegExp(`\\b${w}\\w*\\b`).test(t));
}

/** Roll a d10 for a resisted contest. */
export function rollD10(): number {
  return d10();
}
