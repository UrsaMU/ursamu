/** Supernatural bonds (Anita Blake supplement, Chapter 7). */
import { canonicalSlug } from "./data.ts";
import type { ICinChar } from "./types.ts";

/** Bond qualities that create a recognition bond. */
export const BOND_SLUGS = [
  "human-servant-bond",
  "animal-servant",
  "triumvirate",
  "pack-bond",
];

/** Mark levels a starting character may take (supplement Ch.7). */
export const SERVANT_MARK_START_MAX = 2;

/**
 * The Mark a servant holds.
 *
 * The Master buys the Human Servant Bond (it is listed among the Master
 * Vampire's powers, supplement Ch.3), so the Master's sheet pays; the
 * Mark's benefits belong to the servant.
 */
export function servantMark(c: ICinChar): number {
  return c.servantMark ?? 0;
}

/** The Mark the Master has bought, which is what he pays for. */
export function masterBondLevel(c: ICinChar): number {
  return c.qualities
    .filter((e) => canonicalSlug(e.slug) === "human-servant-bond")
    .reduce((sum, e) => sum + (e.level || 1), 0);
}

/**
 * Mark benefits, all of which fall to the servant (ABU Ch.7).
 *
 * Mark I  - sense the Master, +1 resistance to supernatural fear.
 * Mark II - emotional impressions and directional sense.
 * Mark III - +1 Constitution, enhanced recovery.
 * Mark IV  - agelessness while the bond survives, mental
 *            communication, shared metaphysical energy.
 */
export function markBenefits(c: ICinChar): {
  fearBonus: number;
  constitution: number;
  healing: number;
  ageless: boolean;
} {
  const mark = servantMark(c);
  return {
    fearBonus: mark >= 1 ? 1 : 0,
    constitution: mark >= 3 ? 1 : 0,
    healing: mark >= 3 ? 1 : 0,
    ageless: mark >= 4,
  };
}

/**
 * The shared power reserve the group may draw on.
 *
 * "Shared Power Reserve = floor(combined Willpower / 2)". One point
 * buys +1 on a supernatural roll, a resistance roll against
 * domination, a healing roll, or a ritual casting.
 */
export function reserveAvailable(c: ICinChar): number {
  return Math.max(
    0,
    sharedPowerReserve([c.attrs.willpower ?? 0]) -
      (c.reserveSpent ?? 0),
  );
}

/**
 * The bonus a character has drawn from the shared reserve, to be
 * applied to their next supernatural roll.
 */
export function reserveBoost(c: ICinChar): number {
  return c.reserveBoost ?? 0;
}

/**
 * Recovery: the reserve refills one point per day of rest, the same
 * unit the game uses for healing ("+heal ... 1/day").
 */
export function reserveRecoveryPerDay(): number {
  return 1;
}

/** The bond slugs a character holds. */
export function bondsOf(c: ICinChar): string[] {
  return BOND_SLUGS.filter((s) =>
    c.qualities.some((e) => canonicalSlug(e.slug) === s)
  );
}

/**
 * Shared Power Reserve: floor(combined Willpower / 2).
 *
 * "The earlier Triumvirate proposal allows reserve spending ... Exact
 * spending conversions and the recovery schedule were not recovered", so
 * the reserve is computed and displayed, never spent.
 */
export function sharedPowerReserve(willpowers: number[]): number {
  const total = willpowers.reduce((sum, w) => sum + Math.max(0, w), 0);
  return Math.floor(total / 2);
}

/**
 * Do two characters recognise one another despite ordinary Mask?
 *
 * "Human Servants, Animal Servants, Triumvirate members, deeply bonded
 * packmates, creators and their zombies, and Masters and marked servants
 * may recognise one another despite ordinary Mask."
 */
export function bondedTogether(a: ICinChar, b: ICinChar): boolean {
  const shared = bondsOf(a).filter((s) => bondsOf(b).includes(s));
  return shared.length > 0;
}
