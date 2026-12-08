/** Cinematic Unisystem character schema (state.cinematic). */
import type { IMaskState, IQEntry, ISpellDef } from "./data-types.ts";
import type { IGift } from "./gifts.ts";

export type {
  IArmor,
  ICharType,
  IDmg,
  IExample,
  IManeuver,
  IMaskState,
  IOpenQuestion,
  IPower,
  IPrereq,
  IQEntry,
  IQuality,
  ISense,
  ISkillDef,
  ISpecies,
  ISpellDef,
  ITemplate,
  ITemplatePerks,
  IVampireAge,
  IWeapon,
} from "./data-types.ts";

export type { IGift } from "./gifts.ts";

export const ATTRS = [
  "strength",
  "dexterity",
  "constitution",
  "intelligence",
  "perception",
  "willpower",
] as const;

export type AttrKey = (typeof ATTRS)[number];

export const ATTR_LABELS: Record<AttrKey, string> = {
  strength: "Strength",
  dexterity: "Dexterity",
  constitution: "Constitution",
  intelligence: "Intelligence",
  perception: "Perception",
  willpower: "Willpower",
};

export type CharTypeSlug = "whitehat" | "hero" | "experienced" | "";

export type ChargenStatus =
  | "none"
  | "draft"
  | "submitted"
  | "revision"
  | "approved";

export interface ICinChar {
  name: string;
  concept: string;
  type: CharTypeSlug;
  template: string;
  /** Older Set: +10 skill points for mature characters. */
  older: boolean;
  attrs: Record<AttrKey, number>;
  attrBonus: Partial<Record<AttrKey, number>>;
  skills: Record<string, number>;
  qualities: IQEntry[];
  drawbacks: IQEntry[];
  weaknesses: string;
  dramaPoints: number;
  dramaSpent: number;
  damage: number;
  /** Dying character stabilized — no further Survival Tests. */
  stabilized: boolean;
  /** Righteous Fury active: +5 to all attacks for the fight. */
  fury: boolean;
  /** Grief-stricken: -2 to all rolls, feats/twists/fury blocked. */
  grief: boolean;
  /** Heroic aid from another: +10 to the next roll. */
  aidBonus: boolean;
  /** Back From the Dead installments still owed. */
  dramaDebt: number;
  /** Canon spell slugs researched into the grimoire. */
  spells: string[];
  /** Director-set custom spells (made, not researched). */
  customSpells: ISpellDef[];
  /** Slugs cast since significant rest (repeat-casting fatigue). */
  castLog: string[];
  /** Power boost: bonus Sorcery levels ignoring the +5 cap. */
  boostLevels: number;
  /** Boost uses remaining (one per spell/telekinesis). */
  boostUses: number;
  /** Post-boost crash: attrs halved until meal + 8h sleep. */
  boostCrash: boolean;
  /** Pre-crash attrs, restored by +rest. */
  crashAttrs: Partial<Record<AttrKey, number>>;
  /** Dimension ties: "" | "dark" | "light" (side-effect mods). */
  ties: string;
  /** Conferred supernatural gifts (templates on approval/grant). */
  gifts: IGift[];
  /** Combat stance tracker: "" | "fulldef" | "fulloff" | "down". */
  stance: string;
  conditions: string;
  currentForm: string;
  activeEffects: string;
  xpEarned: number;
  xpSpent: number;
  /** Drama Points awarded this week, and the week they count for. */
  dramaWeek?: { key: string; awarded: number };
  /** XP awarded this month, and the month they count for. */
  xpMonth?: { key: string; awarded: number };
  /** Post-creation Attribute raises per attribute (caps). */
  attrRaises: Partial<Record<AttrKey, number>>;
  status: ChargenStatus;
  reviewedBy: string;
  reviewNote: string;
  step: number;
  background: string;
  mask: IMaskState;
  weapon: string;
  armor: string;
  /**
   * Built under the pre-supplement pool rule, where Drawback points
   * granted extra Quality points. supplement Ch.1 keeps the pools separate;
   * staff migrate old sheets onto this flag (see +chargen/audit).
   */
  legacyPools?: boolean;
  /** Lycanthrope species slug (supplement Ch.4). */
  species?: string;
  /** Days since the character last fed on blood (supplement Ch.3). */
  daysSinceBlood?: number;
  /** Temporary Strength/Constitution loss from starvation. */
  starveLoss?: number;
  /** The place this character has claimed as their territory. */
  territory?: string;
  /** Ids of characters bound to this one by blood. */
  bloodBonds?: string[];
  /** The Mark this character holds as a Human Servant (ABU Ch.7). */
  servantMark?: number;
  /** Reserve points this character has spent from the shared reserve. */
  reserveSpent?: number;
  /** Bonus drawn from the shared reserve, for the next supernatural roll. */
  reserveBoost?: number;
  /** Target of a successful Mesmerism, and the scope given. */
  mesmeric?: { targetId: string; scope: string; until: number };
}

export const EMPTY_ATTRS: Record<AttrKey, number> = {
  strength: 0,
  dexterity: 0,
  constitution: 0,
  intelligence: 0,
  perception: 0,
  willpower: 0,
};

export function blankChar(): ICinChar {
  return {
    name: "",
    concept: "",
    type: "",
    template: "",
    older: false,
    attrs: { ...EMPTY_ATTRS },
    attrBonus: {},
    skills: {},
    qualities: [],
    drawbacks: [],
    weaknesses: "",
    dramaPoints: 0,
    dramaSpent: 0,
    damage: 0,
    stabilized: false,
    fury: false,
    grief: false,
    aidBonus: false,
    dramaDebt: 0,
    spells: [],
    customSpells: [],
    castLog: [],
    boostLevels: 0,
    boostUses: 0,
    boostCrash: false,
    crashAttrs: {},
    ties: "",
    gifts: [],
    stance: "",
    conditions: "",
    currentForm: "",
    activeEffects: "",
    xpEarned: 0,
    xpSpent: 0,
    attrRaises: {},
    status: "none",
    reviewedBy: "",
    reviewNote: "",
    step: 1,
    background: "",
    mask: { active: false, aspects: [], impression: "" },
    weapon: "",
    armor: "",
  };
}

/** Accept legacy string entries (slug only, level 1). */
function toEntries(raw: unknown): IQEntry[] {
  const arr = Array.isArray(raw) ? raw : [];
  return arr.map((e) =>
    typeof e === "string" ? { slug: e, level: 1, note: "" } : {
      slug: String(e?.slug ?? ""),
      level: Number(e?.level ?? 1) || 1,
      note: String(e?.note ?? ""),
      granted: e?.granted === true,
      grantedLevel: e?.grantedLevel as number | undefined,
      waived: e?.waived === true,
    }
  );
}

/** Read state.cinematic off an IDBObj, defaulting to a blank char. */
export function readChar(
  state: Record<string, unknown> | undefined,
): ICinChar {
  const raw = state?.cinematic as Partial<ICinChar> | undefined;
  if (!raw) return blankChar();
  const blank = blankChar();
  return {
    ...blank,
    ...raw,
    attrs: { ...blank.attrs, ...(raw.attrs ?? {}) },
    attrBonus: { ...(raw.attrBonus ?? {}) },
    skills: { ...(raw.skills ?? {}) },
    qualities: toEntries(raw.qualities),
    drawbacks: toEntries(raw.drawbacks),
    mask: { ...blank.mask, ...(raw.mask ?? {}) },
  };
}
