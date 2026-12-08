/** Fear Tests and the Panic Table (Cinematic Unisystem RPG). */
import type { ICinChar } from "./types.ts";

/** Success threshold — same 9+ as every other test. */
export const FEAR_TARGET = 9;

export interface PanicEntry {
  key: "startled" | "freak-out" | "run-away" | "total-terror";
  title: string;
  detail: string;
}

/** Panic Table by Fear Test result. null = 9+: holds it together. */
export function panicFor(total: number): PanicEntry | null {
  if (total >= FEAR_TARGET) return null;
  if (total >= 7) {
    return {
      key: "startled",
      title: "Startled",
      detail:
        "Startled but not paralyzed; act normally, but Initiative is lost" +
        " — the critter wins Initiative automatically this Turn.",
    };
  }
  if (total >= 5) {
    return {
      key: "freak-out",
      title: "Freak Out",
      detail: "Scream and/or flinch away. Only defense actions this Turn;" +
        " no Full Defense.",
    };
  }
  if (total >= 3) {
    return {
      key: "run-away",
      title: "Run Away!",
      detail: "Flee for a full Turn (cower if cornered). No attacks; defenses" +
        " at -2. Re-test each Turn with penalties reduced by one until" +
        " you snap out of it.",
    };
  }
  return {
    key: "total-terror",
    title: "Total Terror",
    detail: "Not in control of your actions — pass out, lose your lunch," +
      " or some other embarrassing fate.",
  };
}

export interface FearOpts {
  horror?: boolean;
  extra?: number;
  fastReaction?: boolean;
  nervesBonus?: number;
}

/** d10 + Willpower (doubled, or undoubled for /horror) + bonuses. */
export function fearTotal(
  roll: number,
  will: number,
  opts: FearOpts = {},
): number {
  const base = opts.horror ? roll + will : roll + 2 * will;
  return base + (opts.extra ?? 0) + (opts.fastReaction ? 1 : 0) +
    (opts.nervesBonus ?? 0);
}

/** Nerves of Steel: immune except vs. the strangest manifestations. */
export function hasNervesOfSteel(c: ICinChar): boolean {
  return c.qualities.some((e) => e.slug === "nerves-of-steel");
}

/** Fast Reaction Time: +1 on Willpower Tests to resist fear. */
export function hasFastReaction(c: ICinChar): boolean {
  return c.qualities.some((e) => e.slug === "fast-reaction-time");
}
