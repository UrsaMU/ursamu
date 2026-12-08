/** Data-table types for Cinematic Unisystem catalogs. */
import type { AttrKey } from "./types.ts";

/**
 * Citation key for the vendored rules supplement
 * (books/anita-blake-supplement.txt). Data rows carry
 * `source: "supplement Ch.N"` so every rule can be traced to a chapter.
 */
export const SUPPLEMENT_BOOK = "anita-blake-supplement";

export interface IQEntry {
  slug: string;
  level: number;
  note: string;
  /** Granted by a template package — not charged to the pool. */
  granted?: boolean;
  /** The level the package granted, when levels were bought on top. */
  grantedLevel?: number;
  /**
   * Conferred by staff: the prerequisites are waived, but the points
   * are still spent (ABU Ch.1 keeps the pools separate).
   */
  waived?: boolean;
}

export interface IMaskState {
  active: boolean;
  aspects: string[];
  impression: string;
  /**
   * How visible the character's current power use is. supplement Ch.8: a visible
   * power use weakens the Mask (minor -1, obvious -2, major -3, extreme
   * may always fail).
   */
  powerUse?: "passive" | "minor" | "obvious" | "major" | "extreme";
  /**
   * Temporary Mask granted by a spell such as Veil Aura (supplement Ch.8).
   * `expires` is a millisecond timestamp.
   */
  temporary?: { level: number; expires: number };
  /**
   * Fabricated signature projected by False Mask (supplement Ch.8).
   */
  falseImpression?: string;
}

export interface IPrereq {
  q?: string;
  qLevel?: [string, number];
  attr?: [AttrKey, number];
  skill?: [string, number];
  tier?: string;
  any?: IPrereq[];
  /** At least N purchases of a given slug (supplement Ch.3 Master Vampire). */
  qCount?: [string, number];
  /** Character age at least N (supplement Ch.3 Master Vampire). */
  age?: number;
}

export interface IPower {
  slug: string;
  name: string;
  cost: number;
  perLevel?: boolean;
  max?: number;
  attrBonus?: Partial<Record<AttrKey, number>>;
  prereq?: IPrereq;
  approval?: string;
  /**
   * Total package price — buying this replaces the priced-in prereqs
   * instead of charging both (supplement Ch.4 Alpha II/III).
   */
  totalCost?: boolean;
  /** Slugs absorbed by this package and no longer charged. */
  includes?: string[];
  /** Attribute bonuses that apply only in animal/hybrid form. */
  transformedBonus?: Partial<Record<AttrKey, number>>;
  /**
   * What the power does, in the catalogue. The player's own qualifier
   * lives on the character's trait entry, never here.
   */
  desc?: string;
  /** Powers that go with this one — shown by +cg/info. */
  associated?: string[];
  source?: string;
}

export interface IQuality {
  slug: string;
  name: string;
  kind: "quality" | "drawback" | "either";
  cost: number;
  max?: number;
  perLevel?: boolean;
  /**
   * Alternative tiers: the total cost of holding that level. Used by
   * "1-, 3-, or 6-point Quality" style entries (base rules), where
   * each tier replaces the cost of the one below rather than adding to it.
   */
  levelCosts?: number[];
  prereq?: IPrereq;
  approval?: string;
  /**
   * What the trait is, in the catalogue. The player's own qualifier
   * (an organisation, a weakness, a damage type) lives on the
   * character's trait entry, never here.
   */
  desc?: string;
  /** Powers that go with this trait — shown by +cg/info. */
  associated?: string[];
  source?: string;
}

/** Spell side-effect family. */
export type SpellNature = "quick" | "altruistic" | "harmful" | "summoning";

export interface ISpellDef {
  slug: string;
  name: string;
  /** Power Level — required Success Levels for a clean casting. */
  pl: number;
  /** May be quick-cast (Sorcery required). */
  quick: boolean;
  nature: SpellNature;
  effect: string;
  /** Casting Attribute — Willpower or Intelligence (supplement Ch.6). */
  attr?: "willpower" | "intelligence";
  /** Temporary Mask granted, equal to the casting Success Levels. */
  grantsMask?: boolean;
  /** Duration in hours per Success Level (supplement Ch.8 Veil Aura). */
  durationPerSl?: number;
  source?: string;
}

export interface ISkillDef {
  slug: string;
  name: string;
  attr: string;
}

export interface IManeuver {
  slug: string;
  name: string;
  roll: string;
  damage: string;
  type: string;
}

export interface ICharType {
  slug: string;
  name: string;
  attrPoints: number;
  qualityPoints: number;
  drawbackPoints: number;
  skillPoints: number;
  dramaPoints: number;
}

export interface IDmg {
  mult?: number;
  plus?: number;
  fixed?: number;
}

export interface IWeapon {
  slug: string;
  name: string;
  dmg: IDmg;
  type: "Bash" | "Slash/stab" | "Bullet";
  skill: string;
  range: "Melee" | "Pistol" | "Rifle";
  hands: 1 | 2;
  special?: string;
}

export interface IArmor {
  slug: string;
  name: string;
  protection: { bash: number; slash: number; bullet: number };
  coverage: string;
}

export interface ITemplate {
  slug: string;
  name: string;
  attrBonus?: Partial<Record<AttrKey, number>>;
  weaknesses?: string;
  includes?: { slug: string; level: number }[];
  /** Mechanical benefits the package grants (base rules, race packages). */
  perks?: ITemplatePerks;
  source?: string;
}

/**
 * Mechanical benefits a race package grants.
 *
 * Modelled on the base rules' race packages: the Vampire
 * package takes one-fifth bullet damage, regenerates a Life Point per
 * Constitution level every hour, and hears and smells better than
 * people.
 */
export interface ITemplatePerks {
  /** Divisor applied to Bullet damage (one-fifth for vampires). */
  bulletDivisor?: number;
  /** Life Points healed per Constitution level, per regeneration period. */
  regenPerCon?: number;
  /** "hour" | "minute" | "turn" — how often regeneration happens. */
  regenPeriod?: "hour" | "minute" | "turn";
  /** Bonus to hearing and smell/taste Perception rolls. */
  senses?: number;
  /** Bonus to those rolls when blood is involved. */
  bloodSenses?: number;
  /** Damage multiplier when a listed vulnerability is exploited. */
  vulnerabilities?: { kind: string; multiplier: number }[];
}

/**
 * A vampire age tier (supplement Ch.3).
 *
 * The recovered source preserved the numbers but not the column labels,
 * so these are the house names: a power ceiling and an age in centuries.
 */
export interface IVampireAge {
  slug: string;
  name: string;
  /** Maximum power rating for the tier. */
  powerCeiling: number | null;
  /** Minimum age, in centuries. */
  centuries: number;
  source?: string;
}

/**
 * Lycanthrope species trait (supplement Ch.4). Granted at no Quality cost by the
 * species selection; carries the free species bonus.
 */
export interface ISpecies {
  slug: string;
  name: string;
  /** Skills granted a bonus level. */
  skills?: string[];
  skillBonus?: number;
  /** Extra damage on natural attacks. */
  biteBonus?: number;
  /** Plain-language description of the trait. */
  note?: string;
  source?: string;
}

/**
 * Recovered example Quality allocation (supplement Ch.10).
 *
 * These are reference allocations, not complete character sheets. Where the
 * recovered text has unclear entries or arithmetic problems, `issue` says
 * so explicitly rather than silently correcting it.
 */
export interface IExample {
  slug: string;
  name: string;
  qualities: { slug: string; level: number; note: string }[];
  /** Quality points the recovered allocation claims to cost. */
  total: number;
  source: string;
  /** Known arithmetic or definition problem with this allocation. */
  issue?: string;
  note?: string;
}

/**
 * A rule the supplement leaves unresolved (supplement Ch.12).
 *
 * These are recorded so that nobody automates a guess; they are never
 * enforced.
 */
export interface IOpenQuestion {
  id: string;
  chapter: string;
  topic: string;
  detail: string;
  status: "open" | "superseded" | "implemented-pending-confirmation";
}

/**
 * Supernatural sense (supplement Ch.8). Each sense unlocks a sensing mode and
 * may set a different roll formula.
 */
export interface ISense {
  slug: string;
  name: string;
  /** Roll formula for a focused examination. */
  roll: "perception-notice" | "none";
  /** Highest Success Level band the sense can resolve. */
  depth: number;
  /** Intrusive — the target may notice (supplement Ch.8). */
  intrusive?: boolean;
  source?: string;
}
