/** Static game data — JSON tables, slug-keyed. */
import armorData from "../data/armor.json" with { type: "json" };
import charTypesData from "../data/charactertypes.json" with { type: "json" };
import examplesData from "../data/examples.json" with { type: "json" };
import maneuversData from "../data/maneuvers.json" with { type: "json" };
import openQuestionsData from "../data/open-questions.json" with {
  type: "json",
};
import powersData from "../data/powers.json" with { type: "json" };
import qualitiesData from "../data/qualities.json" with { type: "json" };
import skillsData from "../data/skills.json" with { type: "json" };
import spellsData from "../data/spells.json" with { type: "json" };
import templatesData from "../data/templates.json" with { type: "json" };
import vampireAgesData from "../data/vampire-ages.json" with { type: "json" };
import weaponsData from "../data/weapons.json" with { type: "json" };
import type {
  IArmor,
  ICharType,
  IExample,
  IManeuver,
  IOpenQuestion,
  IPower,
  IQuality,
  ISkillDef,
  ISpellDef,
  ITemplate,
  IVampireAge,
  IWeapon,
} from "./types.ts";

export const CHAR_TYPES: readonly ICharType[] = charTypesData as ICharType[];
export const SKILLS: readonly ISkillDef[] = skillsData as ISkillDef[];
export const QUALITIES: readonly IQuality[] = qualitiesData as IQuality[];
export const MANEUVERS: readonly IManeuver[] = maneuversData as IManeuver[];
export const TEMPLATES: readonly ITemplate[] = templatesData as ITemplate[];
export const WEAPONS: readonly IWeapon[] = weaponsData as IWeapon[];
export const POWERS: readonly IPower[] = powersData as IPower[];
export const ARMOR: readonly IArmor[] = armorData as IArmor[];
export const SPELLS: readonly ISpellDef[] = spellsData as ISpellDef[];
/** Recovered example allocations (supplement Ch.10). */
export const EXAMPLES: readonly IExample[] = examplesData as IExample[];
/** Vampire age tiers (supplement Ch.3) — staff reference. */
export const VAMPIRE_AGES: readonly IVampireAge[] =
  vampireAgesData as IVampireAge[];

/** Rules the supplement leaves unresolved (supplement Ch.12). */
export const OPEN_QUESTIONS: readonly IOpenQuestion[] =
  openQuestionsData as IOpenQuestion[];

export function spellDef(slug: string): ISpellDef | undefined {
  const s = slug.toLowerCase();
  return SPELLS.find((p) => p.slug === s || p.name.toLowerCase() === s);
}

/** Supernatural quality/power slug -> template display name. */
export function templateForQuality(slug: string): string | undefined {
  if (slug === "werewolf") return "Lycanthrope";
  if (slug === "animator") return "Animator";
  const t = templateDef(slug);
  return t && t.slug !== "mortal" ? t.name : undefined;
}

export function templateDef(slug: string): ITemplate | undefined {
  const s = slug.toLowerCase();
  return TEMPLATES.find((t) => t.slug === s || t.name.toLowerCase() === s);
}

export function weaponDef(slug: string): IWeapon | undefined {
  return WEAPONS.find((w) => w.slug === slug);
}

export function armorDef(slug: string): IArmor | undefined {
  return ARMOR.find((a) => a.slug === slug);
}

export function charType(slug: string): ICharType | undefined {
  return CHAR_TYPES.find((t) => t.slug === slug);
}

export function skillDef(slug: string): ISkillDef | undefined {
  return SKILLS.find((s) => s.slug === slug);
}

export function qualityDef(slug: string): IQuality | undefined {
  const s = canonicalSlug(slug);
  return QUALITIES.find((q) => q.slug === s);
}

/**
 * Slugs renamed when the catalog was reconciled with the Anita Blake
 * supplement (supplement Ch.6). Old sheets keep resolving.
 */
const RENAMED: Record<string, string> = {
  "telekinesis-p": "telekinesis",
  "psychometry-p": "psychometry",
};

/** Resolve a deprecated slug to its current one. */
export function canonicalSlug(slug: string): string {
  const s = slug.trim().toLowerCase();
  return RENAMED[s] ?? s;
}

/** Purchase catalog lookup: qualities and powers share the pool. */
export function traitDef(slug: string): IQuality | IPower | undefined {
  return qualityDef(slug) ?? powerDef(slug);
}

export function powerDef(slug: string): IPower | undefined {
  const s = canonicalSlug(slug);
  return POWERS.find((p) => p.slug === s);
}

export function maneuverDef(slug: string): IManeuver | undefined {
  return MANEUVERS.find((m) => m.slug === slug);
}
