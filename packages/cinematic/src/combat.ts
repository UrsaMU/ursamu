/** Combat depth math: initiative, multi-actions, gangs, range, breaking,
 * autofire (Cinematic Unisystem RPG). Pure helpers — commands
 * live in commands/combat.ts. */
import type { ICinChar } from "./types.ts";

/** Initiative: d10 + Dex (+5 Fast Reaction Time with dice). */
export function hasFastReactionT(c: ICinChar): boolean {
  return c.qualities.some((e) => e.slug === "fast-reaction-time");
}

export function initiativeBonus(c: ICinChar): number {
  return c.attrs.dexterity + (hasFastReactionT(c) ? 5 : 0);
}

/** Extra actions by Dexterity: 1 free attack + 1 free defense,
 * plus table extras from Dex 5 up. Returns total actions allowed. */
export function maxActions(dex: number): number {
  if (dex < 5) return 2;
  const extra = dex < 11
    ? Math.ceil((dex - 4) / 2)
    : 4 + Math.floor((dex - 11) / 2);
  return 2 + extra;
}

/** Multiple actions: one roll, each extra action -2 cumulative.
 * Stops early only when the Director says a defense landed. */
export function multiSteps(total: number, actions: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < Math.max(0, actions); i++) out.push(total - 2 * i);
  return out;
}

/** Multiple shots: same roll, cumulative -1 per extra shot. */
export function volleySteps(total: number, shots: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < Math.max(0, shots); i++) out.push(total - i);
  return out;
}

/** Gang-up: +1 per attacker, max +4; solo attackers get nothing. */
export function gangBonus(attackers: number): number {
  if (attackers < 2) return 0;
  return Math.min(attackers, 4);
}

export type RangeBand = "short" | "medium" | "long";

/** Range penalties: Short 0, Medium -1, Long -3. */
export function rangePenalty(band: string): number | null {
  const b = band.toLowerCase() as RangeBand;
  if (b === "short") return 0;
  if (b === "medium") return -1;
  if (b === "long") return -3;
  return null;
}

export interface DoorSpec {
  slug: string;
  name: string;
  /** Cumulative Success Levels to break through. */
  need: number;
  /** Success Levels ignored on any single roll. */
  ignore: number;
}

/** Breaking Stuff chart for doors. */
export const DOORS: DoorSpec[] = [
  { slug: "interior", name: "Interior Door", need: 3, ignore: 0 },
  { slug: "wood", name: "Reinforced Wooden Door", need: 4, ignore: 1 },
  { slug: "metal", name: "Metal Door", need: 6, ignore: 2 },
  { slug: "vault", name: "Reinforced Metal Door", need: 8, ignore: 5 },
];

export interface WallSpec {
  slug: string;
  name: string;
  av: number;
  capacity: number;
}

/** Breaking Stuff chart for walls: Armor Value + damage capacity.
 * Damage type multipliers do not apply to inanimate objects. */
export const WALLS: WallSpec[] = [
  { slug: "interior-wall", name: "Interior Wall", av: 4, capacity: 20 },
  { slug: "brick", name: "Brick Wall", av: 6, capacity: 40 },
  { slug: "concrete", name: "Concrete Wall", av: 10, capacity: 80 },
];

/** A door-busting Str (doubled) roll: effective SL after the ignored
 * ones, and whether this single roll breaks through alone. */
export function doorResult(sl: number, door: DoorSpec): {
  effective: number;
  breached: boolean;
} {
  const effective = Math.max(0, sl - door.ignore);
  return { effective, breached: effective >= door.need };
}

/** Autofire: one roll, each SL lands one bullet up to rounds fired;
 * armor applies per bullet, totals add, then Bullet x2 — SLs add no
 * damage. */
export function autofire(
  sl: number,
  rounds: number,
  base: number,
  armor: number,
): {
  hits: number;
  total: number;
} {
  const hits = Math.min(Math.max(0, sl), Math.max(0, rounds));
  const per = Math.max(0, base - Math.max(0, armor));
  return { hits, total: hits * per * 2 };
}

/** Best attack skill across the three combat skills. */
export function bestCombatSkill(c: ICinChar): { slug: string; level: number } {
  const opts = ["kung-fu", "getting-medieval", "gun-fu"];
  let best = opts[0];
  let bestVal = -1;
  for (const o of opts) {
    const v = c.skills[o] ?? 0;
    if (v > bestVal) {
      bestVal = v;
      best = o;
    }
  }
  return { slug: best, level: Math.max(0, bestVal) };
}
