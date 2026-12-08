/** Experience point improvements (Cinematic Unisystem RPG).
 * Pure math — the +xp/spend command lives in commands/background.ts. */
import { ATTR_HUMAN_MAX } from "./rules.ts";
import type { AttrKey, ICinChar } from "./types.ts";
import { isSupernatural } from "./validation.ts";

/** Supernatural absolute attribute ceiling for Cast Members. */
export const ATTR_ABS_MAX = 12;

/**
 * Experience award schedule (Anita Blake supplement, Chapter 9).
 *
 * "Award 2 XP per active month, +1 for meaningful plot participation, and
 * +1 for a major story conclusion. Typical maximum: 4 XP per month."
 */
export const XP_PER_MONTH = 2;
export const XP_PLOT = 1;
export const XP_CONCLUSION = 1;
export const XP_MONTHLY_MAX = 4;

/** Qualifying XP award events. */
export const XP_EVENTS = ["month", "plot", "conclusion"] as const;
export type XpEvent = typeof XP_EVENTS[number];

/** Points awarded for an XP event. */
export function xpEventValue(ev: string): number {
  if (ev === "month") return XP_PER_MONTH;
  if (ev === "plot") return XP_PLOT;
  if (ev === "conclusion") return XP_CONCLUSION;
  return 0;
}

/** A rolling month key, used to reset the monthly cap. */
export function monthKey(now = new Date()): string {
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${now.getUTCFullYear()}-${m}`;
}

/**
 * Award XP for a qualifying event, honouring the monthly maximum.
 */
export function awardXpEvent(
  c: ICinChar,
  ev: string,
  now = new Date(),
): { granted: number; note: string } {
  const key = monthKey(now);
  const tracker = c.xpMonth;
  const awarded = tracker?.key === key ? tracker.awarded : 0;
  const value = xpEventValue(ev);
  const room = Math.max(0, XP_MONTHLY_MAX - awarded);
  const granted = Math.min(value, room);
  if (granted > 0) {
    c.xpEarned = (c.xpEarned ?? 0) + granted;
  }
  c.xpMonth = { key, awarded: awarded + granted };
  const note = granted < value
    ? ` (monthly maximum of ${XP_MONTHLY_MAX} reached)`
    : "";
  return { granted, note };
}

/** Improving an Attribute costs 5x the new level, minimum 15. */
export function attrImproveCost(newLevel: number): number {
  return Math.max(15, 5 * newLevel);
}

/** Raising a skill costs 2x the new level; a brand-new skill costs 5. */
export function skillImproveCost(currentLevel: number): number {
  return currentLevel <= 0 ? 5 : 2 * (currentLevel + 1);
}

export function hasTeenager(c: ICinChar): boolean {
  return c.drawbacks.some((e) => e.slug === "teenager");
}

/** Slayers and special critters ignore the human raise limits.
 * Slayerhood is the chosen-one quality; vampires et al. use templates. */
export function isSlayerish(c: ICinChar): boolean {
  return isSupernatural(c) ||
    c.qualities.some((e) => e.slug === "chosen-one");
}

/** Total post-creation raises allowed per Attribute: humans one level,
 * pre-18 growth spurts (Teenager) two; special critters are uncapped
 * in count but hit the absolute ceiling. */
export function attrRaiseLimit(c: ICinChar): number {
  if (isSlayerish(c)) return Number.POSITIVE_INFINITY;
  return hasTeenager(c) ? 2 : 1;
}

export function attrRaisesUsed(c: ICinChar, key: AttrKey): number {
  return c.attrRaises?.[key] ?? 0;
}

export interface RaiseCheck {
  cost?: number;
  error?: string;
}

/** Validate a +1 Attribute raise, returning its XP cost or the reason. */
export function checkAttrRaise(c: ICinChar, key: AttrKey): RaiseCheck {
  const next = (c.attrs[key] ?? 0) + 1;
  if (isSlayerish(c)) {
    if (next > ATTR_ABS_MAX) {
      return { error: `Cast Members cap at ${ATTR_ABS_MAX}` };
    }
    return { cost: attrImproveCost(next) };
  }
  if (next > ATTR_HUMAN_MAX) {
    return { error: `Human maximum is ${ATTR_HUMAN_MAX}` };
  }
  if (attrRaisesUsed(c, key) >= attrRaiseLimit(c)) {
    return {
      error: hasTeenager(c)
        ? "Already grown +2 (youthful limit)"
        : "Humans improve each Attribute one level only",
    };
  }
  return { cost: attrImproveCost(next) };
}

/** XP available to spend. */
export function xpAvailable(c: ICinChar): number {
  return (c.xpEarned ?? 0) - (c.xpSpent ?? 0);
}
