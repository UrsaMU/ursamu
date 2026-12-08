/** Animator and Necromancer mechanics (Anita Blake supplement, Chapter 5). */
import { canonicalSlug } from "./data.ts";
import { successLevels } from "./rules.ts";
import type { ICinChar } from "./types.ts";

/** The Death Rating of the remains (supplement Ch.5). */
export type DeathRating = 1 | 2 | 3 | 4 | 5 | 6;

/** What each Death Rating means. */
export const DEATH_RATINGS: Record<DeathRating, string> = {
  1: "recently dead",
  2: "dead for weeks or months",
  3: "dead for years",
  4: "dead for decades",
  5: "century-old or otherwise difficult remains",
  6: "supernatural or plot-level cases",
};

/** The character's Animation rating. */
export function animationLevel(c: ICinChar): number {
  return c.qualities
    .filter((e) => canonicalSlug(e.slug) === "animation")
    .reduce((sum, e) => sum + (e.level || 1), 0);
}

/** Difficulty of a raising: 9 + Death Rating. */
export function raisingDifficulty(deathRating: number): number {
  return 9 + Math.max(1, Math.min(6, Math.round(deathRating)));
}

/** Raising roll: Willpower + Animation + 1d10. */
export function raisingTotal(c: ICinChar, roll: number): number {
  return (c.attrs.willpower ?? 0) + animationLevel(c) + roll;
}

/** Resolve a raising attempt. */
export function resolveRaising(
  c: ICinChar,
  deathRating: number,
  roll: number,
): {
  total: number;
  difficulty: number;
  sl: number;
  success: boolean;
  control: string;
} {
  const total = raisingTotal(c, roll);
  const difficulty = raisingDifficulty(deathRating);
  const sl = successLevels(total);
  const success = total >= difficulty;
  return {
    total,
    difficulty,
    sl,
    success,
    // "The recovered control rating is Animation + net Success Levels" —
    // the definition of net Success Levels is not recovered, so the rating
    // is left to staff.
    control: success
      ? `Control: Animation ${animationLevel(c)} plus net Success Levels ` +
        `(${sl} SL) — staff sets the control rating.`
      : "The remains do not answer.",
  };
}

/** Zombies a character can raise without penalty. */
export function massAnimationSafe(c: ICinChar): number {
  return animationLevel(c);
}

/**
 * Penalty for raising more zombies than the safe capacity.
 *
 * "Safe capacity equals the Animation rating. Each doubling band beyond
 * safe capacity imposes a further -1 penalty: -1 for the first doubling,
 * -2 for the next, and -3 for the next."
 */
export function massAnimationPenalty(
  animation: number,
  count: number,
): number {
  if (animation <= 0 || count <= animation) return 0;
  const bands = Math.ceil(Math.log2(count / animation));
  return -Math.min(bands, 3);
}
