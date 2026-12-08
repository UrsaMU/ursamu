/** Supernatural senses (Anita Blake supplement, Chapter 8).
 *
 * Each sense unlocks a sensing mode. A character without a sense cannot
 * read auras at all — physical evidence (fangs, transformation) is a
 * separate matter and is not modelled here.
 */
import sensesData from "../data/senses.json" with { type: "json" };
import type { ISense } from "./types.ts";

export const SENSES: readonly ISense[] = sensesData as ISense[];

export function senseDef(slug: string): ISense | undefined {
  const s = slug.trim().toLowerCase();
  return SENSES.find((x) => x.slug === s);
}

/** The best sense a character owns, strongest first. */
export function bestSense(slugs: string[]): ISense | undefined {
  const order = ["insight", "the-sight", "supernatural-sense"];
  for (const want of order) {
    const found = order.find((o) => o === want && slugs.includes(o));
    if (found) return senseDef(found);
  }
  return undefined;
}
