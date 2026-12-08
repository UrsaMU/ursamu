/** Spellcasting workflow math (Cinematic Unisystem RPG).
 * Pure helpers — the +cast family lives in commands/magic.ts. */
import { canonicalSlug } from "./data.ts";
import { successLevels } from "./rules.ts";
import type { ICinChar } from "./types.ts";

/** Sorcery quality levels (Improved Spellcasting source). */
export function sorceryLevel(c: ICinChar): number {
  return c.qualities
    .filter((e) => canonicalSlug(e.slug) === "sorcery")
    .reduce((sum, e) => sum + (e.level || 1), 0);
}

/** Best telekinetic talent: Sorcery or Telekinesis, whichever is higher. */
export function tkLevel(c: ICinChar): number {
  const tele = c.qualities
    .filter((e) => canonicalSlug(e.slug) === "telekinesis")
    .reduce((sum, e) => sum + (e.level || 1), 0);
  return Math.max(sorceryLevel(c), tele);
}

/**
 * Casting bonus before the die: Casting Attribute + Occultism + Sorcery
 * (capped at +5) + power boost, which ignores the cap.
 *
 * supplement Ch.6: "Use the Attribute specified for the spell or ritual." Spells
 * that name no attribute cast on Willpower.
 */
export function castingBonus(
  c: ICinChar,
  attr: "willpower" | "intelligence" = "willpower",
): number {
  const base = (c.attrs[attr] ?? c.attrs.willpower ?? 0) +
    (c.skills["occultism"] ?? 0);
  return base + Math.min(sorceryLevel(c), 5) + (c.boostLevels ?? 0);
}

/** Repeat-casting fatigue: cumulative -2 per spell since significant rest,
 * plus -1 for reusing a spell; Sorcery levels above five absorb the
 * decrease. */
export function fatiguePenalty(c: ICinChar, slug: string): number {
  const log = c.castLog ?? [];
  const raw = -2 * log.length + (log.includes(slug) ? -1 : 0);
  const absorb = Math.max(0, sorceryLevel(c) - 5);
  return Math.min(0, raw + absorb);
}

/** Research time: one hour per Power Level minus half an hour per Success
 * Level of Int + Occultism, minimum half an hour. */
export function researchHours(pl: number, sl: number): number {
  return Math.max(0.5, pl - 0.5 * Math.max(0, sl));
}

/** Life-force sacrifice: +1 per 5 LP, capped at Willpower; may be added
 * after the roll. */
export function sacrificeBonus(lp: number, will: number): number {
  if (lp < 5) return 0;
  return Math.min(Math.floor(lp / 5), will);
}

/** Destroyed enchanted ingredient: +2x its Power Level, one spell. */
export function relicBonus(itemPL: number): number {
  return 2 * Math.max(0, itemPL);
}

export interface BoostControl {
  /** Success Levels needed on Will (not doubled), or null for no roll. */
  needed: number | null;
}

/** Power-boost control roll: boost <= Will needs 1 SL; up to 2x
 * Will needs 3 SL; at/above 2x Will there is no roll. Draining another
 * magician doubles both thresholds. Addicts fail automatically. */
export function boostControl(
  boost: number,
  will: number,
  drain = false,
): BoostControl {
  const need1 = drain ? 2 : 1;
  const need3 = drain ? 6 : 3;
  if (boost < 2 * will) {
    return { needed: boost <= will ? need1 : need3 };
  }
  return { needed: null };
}

export interface SideBand {
  /** Inclusive upper roll bound. */
  max: number;
  title: string;
  detail: string;
}

const QUICK: SideBand[] = [
  { max: 4, title: "Lucked Out", detail: "The spell still works." },
  {
    max: 7,
    title: "Weakened",
    detail: "Works, but duration, damage, or effect is halved (or partial).",
  },
  {
    max: 10,
    title: "Backlash",
    detail: "Works, but the caster takes 5 LP damage per Power Level.",
  },
  {
    max: 13,
    title: "Reversed",
    detail: "The effect is completely reversed.",
  },
  {
    max: 15,
    title: "Wrong Target",
    detail: "Affects someone (or something) else — Director's pick.",
  },
  {
    max: 99,
    title: "Rampant",
    detail: "Completely unexpected effect; area damage or summoned entities.",
  },
];

const ALTRUISTIC: SideBand[] = [
  { max: 4, title: "Lucked Out", detail: "The spell still works." },
  {
    max: 7,
    title: "Delayed",
    detail: "Seems to fail, then takes effect at a dramatic moment.",
  },
  {
    max: 10,
    title: "Weakened",
    detail: "Duration, damage, or effect halved (else delayed as above).",
  },
  {
    max: 13,
    title: "Trivial",
    detail: "Only a trivial effect — minutes-long curses, apple portals.",
  },
  {
    max: 15,
    title: "Wrong Target",
    detail: "Affects someone else — Director's pick (else trivial).",
  },
  {
    max: 99,
    title: "Rampant",
    detail: "Completely unexpected effect; area damage or summoned entities.",
  },
];

const HARMFUL: SideBand[] = [
  {
    max: 4,
    title: "Delayed",
    detail: "Seems to fail, then lands dramatically.",
  },
  {
    max: 7,
    title: "Jinxed",
    detail: "Bad Luck drawback equal to the PL for 24 hours.",
  },
  {
    max: 10,
    title: "Backlash",
    detail: "Works, but the caster takes 5 LP damage per Power Level.",
  },
  {
    max: 13,
    title: "Backfire",
    detail: "Strikes the caster or an ally (or reverses a harmful aid).",
  },
  {
    max: 15,
    title: "Cataclysm",
    detail: "5 LP per PL to caster and room; fires, quake damage.",
  },
  {
    max: 99,
    title: "Rampant",
    detail: "Completely unexpected effect; area damage or summoned entities.",
  },
];

const SUMMONING: SideBand[] = [
  { max: 4, title: "Lucked Out", detail: "The spell still works." },
  {
    max: 7,
    title: "Delayed",
    detail: "Seems to fail, then takes effect at a dramatic moment.",
  },
  {
    max: 8,
    title: "Wrong Place",
    detail: "The creature appears elsewhere — Main Street, bedrooms.",
  },
  {
    max: 10,
    title: "Wrong Place",
    detail: "The creature appears elsewhere — Main Street, bedrooms.",
  },
  {
    max: 13,
    title: "Wrong Creature",
    detail: "Same power, wrong being; bindings fail or weaken.",
  },
  {
    max: 15,
    title: "Worse Creature",
    detail: "Stronger arrival, delayed, elsewhere. Bodies later.",
  },
  {
    max: 99,
    title: "Gateway",
    detail: "Dimensional gateway opens, 30 seconds to 30 days.",
  },
];

export const SIDE_TABLES = {
  quick: QUICK,
  altruistic: ALTRUISTIC,
  harmful: HARMFUL,
  summoning: SUMMONING,
} as const;

export type SideKind = keyof typeof SIDE_TABLES;

/** Side-effect lookup: d10 + PL + modifiers on the spell's table. */
export function sideEffect(kind: SideKind, total: number): SideBand {
  const table = SIDE_TABLES[kind] ?? HARMFUL;
  return table.find((b) => total <= b.max) ?? table[table.length - 1];
}

/** Telekinetic toss damage: 2x SL, Bash. */
export function tkTossDamage(sl: number): number {
  return 2 * Math.max(0, sl);
}

/** Full casting resolution shared by +cast and +dispel. */
export interface CastOutcome {
  total: number;
  sl: number;
  label: "fizzle" | "mishap" | "clean";
}

export function resolveCast(total: number, pl: number): CastOutcome {
  const sl = successLevels(total);
  if (total < 9) return { total, sl, label: "fizzle" };
  return { total, sl, label: sl >= pl ? "clean" : "mishap" };
}
