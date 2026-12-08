/** Lycanthrope species traits (Anita Blake supplement, Chapter 4).
 *
 * "The chargen specification provides these species traits without an
 * additional Quality cost." The bonus is free, but it still has to be
 * applied somewhere the rules can see it.
 */
import speciesData from "../data/species.json" with { type: "json" };
import { canonicalSlug } from "./data.ts";
import type { ICinChar, ISpecies } from "./types.ts";

export const SPECIES: readonly ISpecies[] = speciesData as ISpecies[];

export function speciesDef(slug: string): ISpecies | undefined {
  const s = slug.trim().toLowerCase();
  return SPECIES.find((x) => x.slug === s);
}

/** The character's species, if any. */
export function speciesOf(c: ICinChar): ISpecies | undefined {
  return c.species ? speciesDef(c.species) : undefined;
}

/**
 * Species skill bonus.
 *
 * A species may name one skill, or several alternatives — the Wererat
 * gains a level of urban Crime or Notice.
 */
export function speciesSkillBonus(c: ICinChar, skill: string): number {
  const sp = speciesOf(c);
  if (!sp) return 0;
  if (sp.skills?.includes(skill)) return sp.skillBonus ?? 1;
  return 0;
}

/** Effective skill rating: purchased plus species trait. */
export function skillTotal(c: ICinChar, skill: string): number {
  return (c.skills[skill] ?? 0) + speciesSkillBonus(c, skill);
}

/** Extra bite damage from the species (Werehyena). */
export function speciesBiteBonus(c: ICinChar): number {
  return speciesOf(c)?.biteBonus ?? 0;
}
