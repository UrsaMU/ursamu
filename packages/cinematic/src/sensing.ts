/** Power Sensing and Masking (Anita Blake supplement, Chapter 8).
 *
 * Sensing reveals impressions, not character sheets. Masking hides or
 * distorts those impressions, not observable reality. Failure messages
 * never name a concealed trait.
 */
import { canonicalSlug } from "./data.ts";
import { successLevels, TARGET } from "./rules.ts";
import {
  bloodSenseBonus,
  bloodTrackingBonus,
  mindProtected,
  senseBonus,
} from "./vampire.ts";
import type { ICinChar } from "./types.ts";

/** Mask aspects a character can conceal (supplement Ch.8). */
export const ASPECTS = ["nature", "power", "master", "alpha"] as const;
export type MaskAspect = typeof ASPECTS[number];

/** How deeply the sensor came away. */
export type Reveal = "none" | "surface" | "partial" | "full";

/** Range bands (supplement Ch.8). */
export type RangeBand = "same-room" | "adjacent" | "floor" | "barrier";

/** How visible a power use is (supplement Ch.8). */
export type PowerUse = "passive" | "minor" | "obvious" | "major" | "extreme";

/**
 * Margin a sensor needs to see through a masked aspect, on top of
 * winning the Mask contest.
 */
export const ASPECT_MARGIN = 5;

/** Range penalties to the sensor's roll. */
export const RANGE_PENALTY: Record<RangeBand, number> = {
  "same-room": 0,
  "adjacent": -1,
  "floor": -2,
  "barrier": -2,
};

/** How a visible power use weakens the target's Mask. */
export const POWER_USE_PENALTY: Record<PowerUse, number> = {
  "passive": 0,
  "minor": -1,
  "obvious": -2,
  "major": -3,
  "extreme": -99,
};

interface SignatureDef {
  label: string;
  /** Mask aspect that conceals this signature. */
  aspect?: MaskAspect;
  /** Family description revealed at three Success Levels. */
  family?: string;
}

/** slug -> Power Signature definition (supplement Ch.8). */
const SIGNATURES: Record<string, SignatureDef> = {
  "vampire": { label: "Vampire", family: "vampiric" },
  "master-vampire": {
    label: "Master Vampire",
    aspect: "master",
    family: "vampiric",
  },
  "werewolf": { label: "Lycanthrope", family: "lycanthropic" },
  "alpha-i": { label: "Alpha", aspect: "alpha", family: "lycanthropic" },
  "alpha-ii": { label: "Alpha", aspect: "alpha", family: "lycanthropic" },
  "alpha-iii": { label: "Alpha", aspect: "alpha", family: "lycanthropic" },
  "animator": { label: "Animator", family: "necromantic" },
  "necromancer": { label: "Necromancer", family: "necromantic" },
  "sorcery": { label: "Sorcery", family: "magical" },
  "spirit-medium": { label: "Spirit", family: "spirit" },
  "telepathy": { label: "Telepathy", family: "psychic" },
  "animal-to-call": { label: "Animal to Call" },
  "human-servant-bond": { label: "Human Servant" },
  "animal-servant": { label: "Animal Servant" },
  "triumvirate": { label: "Triumvirate" },
  "pack-bond": { label: "Pack Bond" },
  "dream-walker": { label: "Spirit", family: "spirit" },
  "zombie": { label: "Zombie", family: "undead" },
  "possession": { label: "Possession" },
};

/** Psychic gifts that confer the "Psychic" signature (supplement Ch.6). */
const PSYCHIC_GIFTS = [
  "telekinesis",
  "empathy",
  "clairvoyance",
  "precognition",
  "psychometry",
];

/** A single perceived signature. */
export interface Signature {
  label: string;
  family?: string;
  aspect?: MaskAspect;
}

/** Derive a character's Power Signatures from purchases. */
export function powerSignatures(c: ICinChar): Signature[] {
  const out = new Map<string, Signature>();
  const add = (label: string, family?: string, aspect?: MaskAspect) => {
    if (!out.has(label)) out.set(label, { label, family, aspect });
  };
  for (const e of c.qualities) {
    const def = SIGNATURES[canonicalSlug(e.slug)];
    if (def) add(def.label, def.family, def.aspect);
    if (e.slug === "species" && e.note) add(e.note);
  }
  if (
    PSYCHIC_GIFTS.some((s) =>
      c.qualities.some((e) => canonicalSlug(e.slug) === s)
    )
  ) {
    add("Psychic", "psychic");
  }
  return [...out.values()];
}

/** Signature labels only (kept for callers that just want names). */
export function signatureLabels(c: ICinChar): string[] {
  return powerSignatures(c).map((s) => s.label);
}

export function maskLevel(c: ICinChar): number {
  const e = c.qualities.find((x) => canonicalSlug(x.slug) === "mask");
  return e?.level ?? 0;
}

/** Live temporary Mask from a spell such as Veil Aura (supplement Ch.8). */
export function temporaryMask(c: ICinChar): number {
  const t = c.mask?.temporary;
  if (!t || t.level <= 0) return 0;
  if (Date.now() > t.expires) return 0;
  return t.level;
}

/** The Mask level actually in force, including a temporary one. */
export function effectiveMaskLevel(c: ICinChar): number {
  return Math.max(maskLevel(c), temporaryMask(c));
}

/** Is the character masking at all? */
export function isMasking(c: ICinChar): boolean {
  return c.mask?.active === true || temporaryMask(c) > 0;
}

/** The fabricated signature False Mask projects, if any (supplement Ch.8). */
export function falseImpression(c: ICinChar): string {
  if (!hasPower(c, "false-mask") || maskLevel(c) < 2) return "";
  return (c.mask?.falseImpression ?? "").trim();
}

/**
 * +2 per level against mental intrusion (supplement Ch.8, Psychic Shield).
 * Applies to aura abilities that actually examine thoughts.
 */
export function psychicResistance(c: ICinChar): number {
  const e = c.qualities.find((x) => canonicalSlug(x.slug) === "psychic-shield");
  return (e?.level ?? 0) * 2;
}

/** +2 difficulty on passive attempts to notice supernatural power. */
export function suppressPresence(c: ICinChar): number {
  return hasPower(c, "suppress-presence") ? 2 : 0;
}

export function hasPower(c: ICinChar, slug: string): boolean {
  return c.qualities.some((e) => canonicalSlug(e.slug) === slug);
}

/** Aspects the target is currently concealing. */
export function maskedAspects(c: ICinChar): MaskAspect[] {
  return (c.mask?.aspects ?? []).filter((a): a is MaskAspect =>
    (ASPECTS as readonly string[]).includes(a)
  );
}

/** How visible the target's current power use is (supplement Ch.8). */
export function powerUse(c: ICinChar): PowerUse {
  const v = c.mask?.powerUse;
  if (v && v in POWER_USE_PENALTY) return v;
  return "passive";
}

/** +2 Mask against identifying a specific aspect (supplement Ch.8). */
export function aspectBonus(c: ICinChar, aspect: MaskAspect): number {
  if (aspect === "master" && hasPower(c, "veil-the-master")) return 2;
  if (aspect === "alpha" && hasPower(c, "quiet-beast")) return 2;
  return 0;
}

/** Contest verdict: sensor total vs masked target total.
 *  Ties go to the masked target (supplement Ch.8). */
export function maskVerdict(
  sensor: number,
  target: number,
): Reveal {
  if (sensor <= target) return "surface";
  if (sensor - target <= 2) return "partial";
  return "full";
}

export function d10(): number {
  return 1 + Math.floor(Math.random() * 10);
}

/** Approximate strength of a supernatural presence (supplement Ch.8). */
export function powerDescriptor(c: ICinChar): string {
  let score = c.attrs.willpower ?? 0;
  for (const e of c.qualities) {
    const slug = canonicalSlug(e.slug);
    if (
      [
        "vampire",
        "master-vampire",
        "werewolf",
        "alpha-i",
        "alpha-ii",
        "alpha-iii",
        "animator",
        "necromancer",
        "sorcery",
      ].includes(slug)
    ) {
      score += e.level * 3;
    }
  }
  if (score >= 24) return "overwhelming";
  if (score >= 19) return "formidable";
  if (score >= 15) return "strong";
  if (score >= 11) return "ordinary";
  if (score >= 7) return "weak";
  return "faint";
}

export interface SenseOptions {
  mode?: "passive" | "active";
  range?: RangeBand;
  /** Crowd isolation penalty. */
  crowd?: number;
  /** How visible the target's current power use is. */
  powerUse?: PowerUse;
  /** The sense used, for depth and intrusion. */
  senseDepth?: number;
  /** The sense examines thoughts — Psychic Shield applies. */
  intrusive?: boolean;
  /** The sense used, so Iron Mind can close the mind it cannot read. */
  senseSlug?: string;
  /** Target, for passive observation. */
  target?: ICinChar;
  /** The two characters are bonded — Mask does not apply. */
  bonded?: boolean;
}

export interface SenseResult {
  sl: number;
  masked: boolean;
  verdict: Reveal;
  signatures: string[];
  impression: string;
  message: string;
  /** The target noticed the scan. */
  detected: boolean;
  /** Sensor roll and target roll, for display. */
  sensorTotal: number;
  targetTotal: number;
}

/** Perception + Notice for a sensor, with template bonuses. */
function perceptionOf(c: ICinChar): number {
  return (c.attrs.perception ?? 0) + (c.attrBonus?.perception ?? 0);
}

function willpowerOf(c: ICinChar): number {
  return (c.attrs.willpower ?? 0) + (c.attrBonus?.willpower ?? 0);
}

/**
 * Active sensing: Perception + Notice + 1d10 against the masked target's
 * Willpower + Mask + 1d10. The masked target wins ties.
 */
export function resolveSense(
  sensor: ICinChar,
  target: ICinChar,
  sensorRoll: number,
  targetRoll: number,
  options: SenseOptions = {},
): SenseResult {
  const range = options.range ?? "same-room";
  const use = options.powerUse ?? powerUse(target);
  // supplement Ch.7: bonded partners recognise one another despite ordinary
  // Mask. An extraordinary ability must specifically override that.
  const bonded = options.bonded === true;
  const masked = !bonded && isMasking(target) && effectiveMaskLevel(target) > 0;
  const aspects = maskedAspects(target);
  const intrusive = options.intrusive === true;

  const rangePenalty = RANGE_PENALTY[range] + (options.crowd ?? 0);
  // The Vampire package hears and smells better than people, and far
  // better when blood is involved (base rules).
  const senses = senseBonus(sensor) +
    bloodTrackingBonus(sensor, target) - bloodSenseBonus(sensor);
  const sensorTotal = perceptionOf(sensor) + (sensor.skills.notice ?? 0) +
    senses + sensorRoll + rangePenalty;
  const usePenalty = POWER_USE_PENALTY[use];
  // Psychic Shield resists aura abilities that examine thoughts.
  const shield = intrusive ? psychicResistance(target) : 0;
  const targetTotal = willpowerOf(target) + effectiveMaskLevel(target) +
    usePenalty + shield + targetRoll;
  const sl = successLevels(sensorTotal);

  const base = {
    sl,
    masked,
    impression: target.mask?.impression ?? "",
    detected: false,
    sensorTotal,
    targetTotal,
  };

  if (!masked) {
    const sigs = powerSignatures(target);
    // Iron Mind: the deep band is where the personal information lives
    // (bonds, feelings, fears), so the read stops at the strength band.
    if (options.senseSlug === "insight" && mindProtected(target)) {
      const family = passiveFamily(target);
      return {
        ...base,
        verdict: "full",
        signatures: [],
        message: (family
          ? `A ${family} presence, and nothing more.`
          : "Something is there, and nothing more.") +
          " Their mind is closed to you.",
      };
    }
    return {
      ...base,
      verdict: "full",
      signatures: sigs.map((s) => s.label),
      message: unmaskedMessage(sigs, sl, base.impression),
    };
  }

  const verdict = maskVerdict(sensorTotal, targetTotal);
  const visible = aspects.length ? aspects : [];
  const bonusMaster = aspectBonus(target, "master");
  const bonusAlpha = aspectBonus(target, "alpha");

  if (verdict === "surface") {
    return {
      ...base,
      verdict,
      signatures: [],
      message: surfaceMessage(
        effectiveMaskLevel(target),
        base.impression,
        falseImpression(target),
      ),
    };
  }
  if (verdict === "partial") {
    return {
      ...base,
      verdict,
      signatures: [],
      message:
        "The harmless aura is inconsistent — it conceals greater power." +
        (base.impression ? ` Surface: ${base.impression}.` : ""),
    };
  }

  // Full: reveal, but each masked aspect gets its own re-check. Seeing
  // through a mask takes a stronger victory than winning the contest:
  // "a narrow victory may expose inconsistency; a stronger victory may
  // identify what is hidden" (supplement Ch.8).
  const sigs = powerSignatures(target);
  const shown: string[] = [];
  let natureHidden = false;
  // Iron Mind: "immune to all forms of Telepathy ... and all spells or
  // powers that seek to read or control his thoughts or emotions".
  // Insight reads nature AND feelings, so the deep read stops here.
  const closed = options.senseSlug === "insight" && mindProtected(target);
  for (const s of sigs) {
    if (s.aspect === "master") {
      if (visible.includes("master")) {
        if (sensorTotal - (targetTotal + bonusMaster) < ASPECT_MARGIN) continue;
      }
    }
    if (s.aspect === "alpha") {
      if (visible.includes("alpha")) {
        if (sensorTotal - (targetTotal + bonusAlpha) < ASPECT_MARGIN) continue;
      }
    }
    shown.push(s.label);
  }
  if (visible.includes("nature")) natureHidden = true;
  const strength = visible.includes("power") || natureHidden
    ? ""
    : ` Roughly ${powerDescriptor(target)}.`;
  if (closed) {
    const family = passiveFamily(target);
    return {
      ...base,
      verdict,
      signatures: [],
      message: (family
        ? `A ${family} presence, and nothing more.`
        : "Something is there, and nothing more.") +
        " Their mind is closed to you.",
    };
  }
  return {
    ...base,
    verdict,
    signatures: shown,
    message:
      (natureHidden
        ? "Signature: something supernatural."
        : `Signature: ${shown.join("; ")}.`) +
      strength +
      (base.impression ? ` Surface: ${base.impression}.` : ""),
  };
}

/**
 * Passive sensing: nearby, powerful, obvious, unmasked phenomena.
 *
 * The supplement says an unmasked being "may usually be recognized
 * without a roll" and the base rules say the Basic sense has "rarely
 * a Perception roll required". So there is no die here: the
 * passive formula is a static score, doubled Perception or Perception
 * plus Notice, used only where a check is needed.
 */
export function resolvePassive(
  sensor: ICinChar,
  options: SenseOptions = {},
): { score: number; noticed: boolean; message: string } {
  const per = perceptionOf(sensor);
  const score = Math.max(per * 2, per + (sensor.skills.notice ?? 0)) -
    (options.crowd ?? 0);
  const target = options.target;
  if (!target) {
    return { score, noticed: false, message: passiveMessage(0) };
  }
  // Suppress Presence adds difficulty to passive attempts to notice.
  const effective = score - suppressPresence(target);
  const masked = isMasking(target) && effectiveMaskLevel(target) > 0;
  if (masked) {
    // A keen enough observer senses that something is there, but not
    // what: "casual observers may sense something unusual without
    // recognizing its nature" (Mask 1).
    const keen = effective >= TARGET;
    return {
      score: effective,
      noticed: keen,
      message: keen
        ? "Something is here, though you cannot say what."
        : passiveMessage(0),
    };
  }
  const family = passiveFamily(target);
  if (!family) {
    return { score: effective, noticed: false, message: passiveMessage(0) };
  }
  return {
    score: effective,
    noticed: true,
    message: `You sense a ${family} presence nearby.`,
  };
}

/**
 * The broad nature a passive observer can tell, if anything.
 *
 * The Basic sense tells "a being's basic nature - demon, vampire,
 * magician, etc." and nothing more.
 */
export function passiveFamily(target: ICinChar): string {
  for (const s of powerSignatures(target)) {
    if (s.family) return s.family;
  }
  return "";
}

/**
 * Can the target notice the scan?
 *
 * "Focused examination may be noticed. The target may make Perception +
 * Notice against the sensor's relevant total" (supplement Ch.8). Intrusive
 * abilities and deep Mask penetration always alert the target.
 */
export function detectScan(
  sensorTotal: number,
  target: ICinChar,
  targetRoll: number,
): boolean {
  const t = perceptionOf(target) + (target.skills["notice"] ?? 0) + targetRoll;
  return t >= sensorTotal;
}

/** A scan is intrusive when the sense is, or the Mask was penetrated. */
export function isIntrusive(intrusiveSense: boolean, verdict: Reveal): boolean {
  return intrusiveSense || verdict === "full";
}

/** Unmasked reveal, graded by Success Level (supplement Ch.8). */
function unmaskedMessage(
  sigs: Signature[],
  sl: number,
  impression: string,
): string {
  if (!sigs.length) {
    return sl >= 1
      ? "Something supernatural is present, but its nature is unclear."
      : "No supernatural presence — this reads as an ordinary mortal.";
  }
  const families = [...new Set(sigs.map((s) => s.family).filter(Boolean))];
  if (sl >= 5) {
    return `Signature: ${sigs.map((s) => s.label).join("; ")}.`;
  }
  if (sl >= 4) {
    return `A strong ${families[0] ?? "supernatural"} presence.` +
      (impression ? ` Surface: ${impression}.` : "");
  }
  if (sl >= 3) {
    return `A ${families[0] ?? "supernatural"} presence.`;
  }
  if (sl >= 2) {
    return "A supernatural presence — the broad nature is clear.";
  }
  return "Something supernatural is present.";
}

/** What a Mask level permits an observer to perceive. */
function surfaceMessage(
  level: number,
  impression: string,
  falseSig: string,
): string {
  const base = falseSig
    ? `You read ${falseSig}.`
    : level >= 3
    ? "Nothing beyond an ordinary, unremarkable presence."
    : level === 2
    ? "An ordinary mortal, or barely supernatural."
    : level === 1
    ? "Something is here, but you cannot say what."
    : "Nothing beyond the apparent mortal aura.";
  return impression ? `${base} Surface: ${impression}.` : base;
}

function passiveMessage(sl: number): string {
  if (sl >= 4) return "The scene blazes with supernatural presence.";
  if (sl >= 3) return "A strong supernatural presence colours the scene.";
  if (sl >= 2) return "Something supernatural is close at hand.";
  if (sl >= 1) return "You sense something out of the ordinary nearby.";
  return "You read the room's ambience: nothing supernatural stands out.";
}
