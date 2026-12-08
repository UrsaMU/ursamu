/** Supernatural gifts: templates conferred on approval or by staff grant.
 * Purchase buys the quality with points; the gift records conferral
 * (Anita Blake supplement: restricted traits need staff approval). */
import { templateDef, templateForQuality, traitDef } from "./data.ts";
import { qualitySpent, traitCost } from "./rules.ts";
import { qualityBudget } from "./validation.ts";
import { applyTemplate, clearTemplate, setTemplate } from "./template.ts";
import type { ICinChar } from "./types.ts";

export interface IGift {
  /** Template display name, or "" for package-less qualities. */
  template: string;
  quality: string;
  conferredBy: string;
  /** Epoch ms of conferral. */
  at: number;
  /** A Director's gift: the points were waived, not spent. */
  free?: boolean;
}

/** Supplement-restricted purchases: staff conferral only. */
export const RESTRICTED = ["master-vampire", "psychic-feeding"];

export function isRestricted(slug: string): boolean {
  return RESTRICTED.includes(slug.toLowerCase());
}

/** Template qualities conferrable as gifts (package-less revenant too). */
export function giftTemplate(slug: string): string | null {
  const s = slug.toLowerCase();
  if (s === "revenant") return "";
  const name = templateForQuality(s);
  return name ?? null;
}

export function isGiftable(slug: string): boolean {
  return giftTemplate(slug) !== null || isRestricted(slug);
}

/**
 * Confer a gift: ensure the entry, apply the package, record.
 *
 * A conferred trait still costs its points (ABU Ch.1 keeps the pools
 * separate) — the grant waives the prerequisites, not the price. Pass
 * `free` to make it a Director's gift that costs nothing.
 */
export function conferGift(
  c: ICinChar,
  slug: string,
  by: string,
  free = false,
): string | null {
  const s = slug.toLowerCase();
  if (!isGiftable(s)) return `Not conferrable as a gift: ${slug}`;
  let entry = c.qualities.find((e) => e.slug === s);
  if (!entry) {
    const cost = traitCost(s, 1);
    if (!free && cost > 0) {
      const room = qualityBudget(c) - qualitySpent(c);
      if (cost > room) {
        const def = traitDef(s);
        return `${def?.name ?? s} costs ${cost} Quality point(s) and ` +
          `only ${Math.max(0, room)} remain.`;
      }
    }
    entry = free
      ? { slug: s, level: 1, note: "", granted: true }
      : { slug: s, level: 1, note: "", waived: true };
    c.qualities.push(entry);
  }
  const template = giftTemplate(s);
  if (template) {
    const err = setTemplate(c, template);
    if (err) return err;
  } else {
    applyTemplate(c);
  }
  if (!c.gifts.some((g) => g.quality === s)) {
    c.gifts.push({
      template: template ?? "",
      quality: s,
      conferredBy: by,
      at: Date.now(),
      free,
    });
  }
  return null;
}

/** Revoke a gift: drop the entry and record, clear a mapped template. */
export function revokeGift(c: ICinChar, slug: string): boolean {
  const s = slug.toLowerCase();
  const idx = c.qualities.findIndex((e) => e.slug === s);
  if (idx < 0) return false;
  c.qualities.splice(idx, 1);
  const template = giftTemplate(s);
  if (template && c.template === template) clearTemplate(c);
  else applyTemplate(c);
  c.gifts = (c.gifts ?? []).filter((g) => g.quality !== s);
  return true;
}

/** Confer gifts for owned template/restricted qualities lacking records.
 * Used at staff approval. Returns conferred quality slugs. */
export function conferAll(c: ICinChar, by: string): string[] {
  const done: string[] = [];
  for (const e of c.qualities) {
    if (!isGiftable(e.slug)) continue;
    if ((c.gifts ?? []).some((g) => g.quality === e.slug)) continue;
    const err = conferGift(c, e.slug, by);
    if (!err) done.push(e.slug);
  }
  return done;
}

/** Template qualities owned without a gift record (conferred at approval). */
export function pendingGifts(c: ICinChar): string[] {
  return c.qualities
    .filter((e) =>
      isGiftable(e.slug) &&
      !(c.gifts ?? []).some((g) => g.quality === e.slug)
    )
    .map((e) => e.slug);
}

/** Staff-check note: packaged weaknesses must not earn drawback credit. */
export function weaknessNote(c: ICinChar): string | null {
  const t = c.template ? templateDef(c.template) : undefined;
  if (!t?.weaknesses || !c.drawbacks.length) return null;
  return `Verify drawbacks don't duplicate packaged weaknesses (${t.name}: ${t.weaknesses}).`;
}
