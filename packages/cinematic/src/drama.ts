/** Drama Point spends and earning (Cinematic Unisystem RPG).
 * Pure helpers — the +drama command lives in commands/roll.ts. */
import type { ICinChar } from "./types.ts";

/**
 * Qualifying Drama Point events (Anita Blake supplement, Chapter 9).
 *
 * "Award one Drama Point for each qualifying event ... There are no
 * login rewards. Normal weekly cap: 3 Drama Points. Staff plot awards
 * may exceed that cap."
 */
export const DRAMA_EVENTS = [
  "staff-plot",
  "complication",
  "drawback",
  "rp",
  "sacrifice",
] as const;

export type DramaEvent = typeof DRAMA_EVENTS[number];

/** A direct staff plot award — may exceed the weekly cap. */
export const DRAMA_PLOT_AWARD = "plot";

/** Normal weekly cap on Drama Point awards. */
export const DRAMA_WEEKLY_CAP = 3;

/** Events that may exceed the weekly cap. */
export function dramaEventUncapped(ev: string): boolean {
  return ev === DRAMA_PLOT_AWARD;
}

/** Points awarded for a qualifying event. */
export function dramaEventValue(ev: string): number {
  return ev === DRAMA_PLOT_AWARD ? 1 : 1;
}

/** A rolling week key, used to reset the weekly cap. */
export function weekKey(now = new Date()): string {
  const d = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(
    ((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7,
  );
  return `${d.getUTCFullYear()}-W${week}`;
}

/**
 * Award Drama Points for a qualifying event, honouring the weekly cap.
 *
 * Returns the points actually granted and a note for the staff.
 */
export function awardDramaEvent(
  c: ICinChar,
  ev: string,
  now = new Date(),
): { granted: number; note: string } {
  const key = weekKey(now);
  const tracker = c.dramaWeek;
  const awarded = tracker?.key === key ? tracker.awarded : 0;
  const value = dramaEventValue(ev);
  const uncapped = dramaEventUncapped(ev);
  const room = uncapped ? value : Math.max(0, DRAMA_WEEKLY_CAP - awarded);
  const granted = Math.min(value, room);
  if (granted > 0) {
    applyAward(c, granted);
  }
  const total = awarded + granted;
  c.dramaWeek = { key, awarded: total };
  const note = granted < value
    ? ` (weekly cap of ${DRAMA_WEEKLY_CAP} reached)`
    : uncapped
    ? " (staff plot award — outside the weekly cap)"
    : "";
  return { granted, note };
}

/** Righteous Fury costs two Drama Points. */
export const FURY_COST = 2;

/** Plot Twist costs one Drama Point, once per session. */
export const TWIST_COST = 1;

export type GatedSpend = "feat" | "twist" | "fury";

/** XP price of one Drama Point: White Hats 1:1, Heroes 2:1.
 * Experienced Heroes pay the Hero rate. */
export function xpCostPerDP(c: ICinChar): number {
  return c.type === "whitehat" ? 1 : 2;
}

/** Grief blocks Heroic Feats, Plot Twists, and Righteous Fury — but not
 * recovery spends like I Think I'm Okay. */
export function dramaBlocked(c: ICinChar, kind: GatedSpend): string | null {
  void kind;
  if (!c.grief) return null;
  return "Grief-stricken: no Heroic Feats, Plot Twists, or Righteous" +
    " Fury until someone talks you down (+drama/console).";
}

/** Hero/Big Damn Hero quality level. */
export function heroLevel(c: ICinChar): number {
  return c.qualities
    .filter((e) => e.slug === "hero")
    .reduce((sum, e) => sum + (e.level || 1), 0);
}

/** Big Damn Hero: level 3. */
export function hasBigDamnHero(c: ICinChar): boolean {
  return heroLevel(c) >= 3;
}

export interface AwardSplit {
  toDebt: number;
  toPool: number;
}

/** Route a Drama Point award: resurrection installments are paid off
 * first, the rest lands in the pool. */
export function applyAward(c: ICinChar, n: number): AwardSplit {
  const toDebt = Math.min(c.dramaDebt ?? 0, n);
  c.dramaDebt = (c.dramaDebt ?? 0) - toDebt;
  c.dramaPoints += n - toDebt;
  return { toDebt, toPool: n - toDebt };
}
