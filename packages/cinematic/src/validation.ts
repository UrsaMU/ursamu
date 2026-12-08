/** Chargen validation for Cinematic Unisystem. */
import {
  ATTR_HUMAN_MAX,
  ATTR_SOFT_CAP,
  attrSpent,
  DRAWBACK_CAP,
  drawbackSpent,
  qualitySpent,
  SKILL_MAX,
  skillSpent,
} from "./rules.ts";
import {
  canonicalSlug,
  charType,
  skillDef,
  templateDef,
  traitDef,
} from "./data.ts";
import { SERVANT_MARK_START_MAX } from "./bonds.ts";
import {
  ATTR_LABELS,
  type AttrKey,
  ATTRS,
  type ICinChar,
  type IPrereq,
} from "./types.ts";

export function checkApproved(c: ICinChar): boolean {
  return c.status === "approved";
}

/** Extra skill points for Older Set characters (main text).
 * (The appendix recap says 15; the chargen chapter says 10 —
 * the chapter rules.) */
export const OLDER_SKILL_BONUS = 10;

export function isSupernatural(c: { template: string }): boolean {
  const t = (c.template ?? "").trim().toLowerCase();
  return t !== "" && t !== "mortal" && t !== "human";
}

/** Skill budget for the character's type, with Older Set. */
export function skillBudget(
  c: Pick<ICinChar, "type" | "older">,
): number {
  const t = charType(c.type);
  if (!t) return 0;
  return t.skillPoints + (c.older ? OLDER_SKILL_BONUS : 0);
}

export function validateStat(
  name: string,
  value: number,
  c?: { template: string },
): true | string {
  const key = name.toLowerCase() as AttrKey;
  if (!ATTRS.includes(key)) return `Unknown attribute: ${name}`;
  if (!Number.isInteger(value) || value < 1) {
    return "Attribute level must be an integer >= 1";
  }
  // Level 6 is the human maximum; supernatural beings go higher.
  if (value > ATTR_HUMAN_MAX && !(c && isSupernatural(c))) {
    return `Human maximum is ${ATTR_HUMAN_MAX} (supernatural only above)`;
  }
  return true;
}

export function validateSkill(
  slug: string,
  value: number,
): true | string {
  if (!skillDef(slug)) return `Unknown skill: ${slug}`;
  if (!Number.isInteger(value) || value < 0) {
    return "Skill level must be an integer >= 0";
  }
  if (value > SKILL_MAX) return `Skill maximum is ${SKILL_MAX}`;
  return true;
}

export function validateQuality(
  slug: string,
  kind: "quality" | "drawback",
): true | string {
  const q = traitDef(slug);
  if (!q) return `Unknown trait: ${slug}`;
  const k = "kind" in q ? q.kind : "quality";
  if (k !== "either" && k !== kind) {
    return `${q.name} is not a ${kind}`;
  }
  return true;
}

/** Structural prereqs block; approval notes only warn. */
export function checkPrereqs(
  c: ICinChar,
  slug: string,
): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  for (const e of c.qualities) {
    const p = traitDef(e.slug);
    if (!p) continue;
    // A staff-conferred trait carries no prereq obligation.
    if (e.granted || e.waived) continue;
    if ("prereq" in p && p.prereq) {
      const miss = prereqMissing(c, p.prereq);
      const name = p.name;
      if (slug && e.slug !== slug) continue;
      for (const m of miss) errors.push(`${name} needs ${m}`);
    }
    const note = "approval" in p ? p.approval : undefined;
    if (note && (!slug || e.slug === slug)) {
      warnings.push(`${p.name}: ${note}`);
    }
  }
  return { errors, warnings };
}

/** Does the character hold `slug`, directly or through a package? */
export function ownsTrait(c: ICinChar, slug: string): boolean {
  if (c.qualities.some((e) => canonicalSlug(e.slug) === slug)) return true;
  return c.qualities.some((e) => {
    const p = traitDef(e.slug);
    if (!p || !("includes" in p)) return false;
    return !!p.includes?.includes(slug);
  });
}

/**
 * Prereqs the character does not meet.
 *
 * `extra` lists slugs a pending package would grant, so a total-price
 * power (supplement Ch.4 Alpha II) satisfies its own included prereqs.
 */
export function prereqMissing(
  c: ICinChar,
  p?: IPrereq,
  extra: string[] = [],
): string[] {
  if (!p) return [];
  const out: string[] = [];
  const has = (s: string, lvl = 1) => {
    if (extra.includes(s)) return true;
    if (
      c.qualities.some((e) => canonicalSlug(e.slug) === s && e.level >= lvl)
    ) {
      return true;
    }
    // A prereq may name a Drawback: the base's Age rule asks for an
    // Adversary or a Secret.
    if (
      c.drawbacks.some((e) => canonicalSlug(e.slug) === s && e.level >= lvl)
    ) {
      return true;
    }
    // A total-price package satisfies its own included prereqs.
    return ownsTrait(c, s);
  };
  if (p.any) {
    if (!p.any.some((alt) => prereqMissing(c, alt, extra).length === 0)) {
      out.push(
        p.any.map((a) => a.q ?? a.qLevel?.[0] ?? "?").join(" or "),
      );
    }
  }
  if (p.q && !has(p.q)) out.push(`the ${p.q} quality`);
  if (p.qLevel && !has(p.qLevel[0], p.qLevel[1])) {
    out.push(`${p.qLevel[0]} ${p.qLevel[1]}+`);
  }
  if (p.qCount) {
    const [slug, n] = p.qCount;
    const count = c.qualities.filter((e) =>
      canonicalSlug(e.slug) === slug
    ).length;
    if (count < n) out.push(`${n} ${slug} powers`);
  }
  if (p.age) {
    const age = c.qualities.find((e) => e.slug === "age");
    if (!age || age.level < p.age) out.push(`age ${p.age}+`);
  }
  if (p.attr && (c.attrs[p.attr[0]] ?? 0) < p.attr[1]) {
    out.push(`${p.attr[0]} ${p.attr[1]}+`);
  }
  if (p.skill && (c.skills[p.skill[0]] ?? 0) < p.skill[1]) {
    out.push(`${p.skill[0]} ${p.skill[1]}+`);
  }
  if (p.tier && c.type !== p.tier) out.push(`tier ${p.tier}`);
  return out;
}

/**
 * Quality point budget.
 *
 * supplement Ch.1: "Point pools are separate; the listed Drawback allowance is a
 * maximum." Drawbacks no longer grant extra Quality points. Sheets built
 * under the older rule keep working through the legacyPools flag.
 */
export function qualityBudget(c: ICinChar): number {
  const t = charType(c.type);
  if (!t) return 0;
  if (c.legacyPools) return t.qualityPoints + drawbackSpent(c);
  return t.qualityPoints;
}

/**
 * Purchase gates the supplement sets on specific powers.
 *
 * supplement Ch.6: "Sorcery 4-5 requires Veteran status or substantial Drawback
 * expenditure, together with approval." supplement Ch.7: "Starting characters
 * are capped at Mark II; Marks III-IV require play and approval."
 */
export const SORCERY_HERO_MAX = 3;
export const SORCERY_DRAWBACK_COST = 5;

export function purchaseGate(
  c: ICinChar,
  slug: string,
  level: number,
): true | string {
  if (slug === "sorcery" && level > SORCERY_HERO_MAX) {
    if (c.type !== "experienced" && drawbackSpent(c) < SORCERY_DRAWBACK_COST) {
      return `Sorcery ${level} requires Veteran status or ` +
        `${SORCERY_DRAWBACK_COST} points of Drawbacks, plus staff approval`;
    }
    return true;
  }
  if (slug === "human-servant-bond" && level > SERVANT_MARK_START_MAX) {
    if (c.status !== "approved") {
      return `Mark ${level} requires play and staff approval — ` +
        `starting characters are capped at Mark II`;
    }
  }
  return true;
}

/** Pool check — spent vs budget for the character's type. */
export function validatePool(c: ICinChar): true | string {
  const t = charType(c.type);
  if (!t) return "No character type set — use +chargen/type first";
  const aS = attrSpent(c);
  const qS = qualitySpent(c);
  const dS = drawbackSpent(c);
  const sS = skillSpent(c);
  if (aS > t.attrPoints) {
    return `Attribute points over budget: ${aS}/${t.attrPoints}`;
  }
  const qBudget = qualityBudget(c);
  if (qS > qBudget) {
    return `Qualities over budget: ${qS}/${qBudget}`;
  }
  const sBudget = t.skillPoints + (c.older ? OLDER_SKILL_BONUS : 0);
  if (sS > sBudget) {
    return `Skill points over budget: ${sS}/${sBudget}`;
  }
  if (dS > DRAWBACK_CAP) {
    return `Drawbacks over cap: ${dS}/${DRAWBACK_CAP}`;
  }
  return true;
}

/**
 * Items that need staff sign-off before a character is playable.
 *
 * supplement Ch.1: starting purchased Attributes above 5 require approval, and
 * Veteran characters require approval. supplement Ch.10: approval should
 * distinguish a valid point total from a complete, playable concept.
 */
export function staffReviewItems(c: ICinChar): string[] {
  const out: string[] = [];
  for (const a of ATTRS) {
    const v = c.attrs[a] ?? 0;
    if (v > ATTR_SOFT_CAP) {
      out.push(`${ATTR_LABELS[a]} ${v} requires staff approval`);
    }
  }
  if (c.type === "experienced") {
    out.push("Veteran tier requires staff approval");
  }
  for (const w of checkPrereqs(c, "").warnings) out.push(w);
  return out;
}

/**
 * Drawbacks that duplicate a weakness already in the template package.
 *
 * supplement Ch.1: "Template weaknesses are already part of the package; do not
 * claim extra Drawback points for the same weakness." supplement Ch.10 rejects
 * duplicate credit for template weaknesses.
 */
export function duplicateWeaknesses(c: ICinChar): string[] {
  const t = c.template ? templateDef(c.template) : undefined;
  if (!t?.weaknesses) return [];
  const keys = t.weaknesses.split(",")
    .map((k) => k.trim().toLowerCase())
    .filter(Boolean);
  if (!keys.length) return [];
  const out: string[] = [];
  for (const d of c.drawbacks) {
    const def = traitDef(d.slug);
    const label = (def?.name ?? d.slug).toLowerCase();
    const note = (d.note ?? "").toLowerCase();
    for (const k of keys) {
      if (label === k || note === k || note.includes(k)) {
        out.push(
          `${def?.name ?? d.slug} duplicates the ${t.name} weakness "${k}"`,
        );
        break;
      }
    }
  }
  return out;
}

/**
 * Advisory warnings from the character review (supplement Ch.10).
 *
 * "Warn about weak combat or Notice, inconsistent concept and Status, or
 * an Animator with Occultism below 2." These never block a submit — staff
 * decide.
 */
export function chargenWarnings(c: ICinChar): string[] {
  const out: string[] = [];
  const combat = ["kung-fu", "getting-medieval", "gun-fu"].reduce(
    (sum, s) => sum + (c.skills[s] ?? 0),
    0,
  );
  if (combat === 0 && (c.skills["notice"] ?? 0) === 0) {
    out.push("Weak combat and no Notice — this character may not play.");
  }
  const concept = (c.concept ?? "").toLowerCase();
  for (const e of c.qualities) {
    if (e.slug !== "status") continue;
    const org = (e.note ?? "").trim().toLowerCase();
    if (!org) continue;
    if (concept && !concept.includes(org)) {
      out.push(`Concept and Status disagree — Status is "${e.note}".`);
    }
  }
  const animator = c.template?.toLowerCase() === "animator" ||
    c.qualities.some((e) => canonicalSlug(e.slug) === "animator");
  if (animator && (c.skills["occultism"] ?? 0) < 2) {
    out.push("Animator with Occultism below 2.");
  }
  return out;
}

/** Required fields before /submit is accepted. */
export function checkRequired(c: ICinChar): string[] {
  const missing: string[] = [];
  const t = charType(c.type);
  if (!t) {
    missing.push("character type (+chargen/type)");
    return missing;
  }
  for (const a of ATTRS) {
    if ((c.attrs[a] ?? 0) < 1) {
      missing.push(`attribute ${a} (minimum 1)`);
    }
  }
  // Human limit is re-checked here: a template can be removed after an
  // over-limit Attribute was set (supplement Ch.10 rejects human-limit
  // violations).
  if (!isSupernatural(c)) {
    for (const a of ATTRS) {
      if ((c.attrs[a] ?? 0) > ATTR_HUMAN_MAX) {
        missing.push(`attribute ${a} over the human maximum`);
      }
    }
  }
  if (Object.keys(c.skills).length === 0) {
    missing.push("at least one skill");
  }
  const pool = validatePool(c);
  if (pool !== true) missing.push(pool);
  return missing;
}
