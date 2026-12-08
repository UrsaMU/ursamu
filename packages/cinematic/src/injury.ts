/** Injury, consciousness, survival, healing, falls (Cinematic Unisystem RPG).
 * Pure math — commands live in commands/injury.ts. */
import { lifePoints } from "./rules.ts";
import type { ICinChar } from "./types.ts";

/** Total Hard to Kill levels (each +3 LP, +1 to Survival Tests). */
export function htkLevels(c: ICinChar): number {
  return c.qualities
    .filter((e) => e.slug === "hard-to-kill")
    .reduce((sum, e) => sum + (e.level || 1), 0);
}

/** Resistance (Pain) levels: eases wounds, aids consciousness. */
export function resistancePain(c: ICinChar): number {
  return c.qualities
    .filter((e) => e.slug === "resistance" && /^pain\b/i.test(e.note ?? ""))
    .reduce((sum, e) => sum + (e.level || 1), 0);
}

/** Effective Constitution level (base + template/powers bonus). */
export function conLevel(c: ICinChar): number {
  return c.attrs.constitution + (c.attrBonus.constitution ?? 0);
}

/** Max Life Points including Hard to Kill. */
export function maxLP(c: ICinChar): number {
  return lifePoints(c, htkLevels(c));
}

/** Life Points remaining — may go negative. */
export function remainingLP(c: ICinChar): number {
  return maxLP(c) - (c.damage ?? 0);
}

/** Wound penalty to combat rolls: -2 at <=10 LP, -4 below 5 LP,
 * eased one-for-one by Resistance (Pain). */
export function woundPenalty(c: ICinChar): number {
  const rem = remainingLP(c);
  const base = rem < 5 ? 4 : rem <= 10 ? 2 : 0;
  return Math.max(0, base - resistancePain(c));
}

/** Consciousness Test modifier: -1 per negative LP + Resistance (Pain). */
export function consciousnessMod(c: ICinChar): number {
  return Math.min(0, remainingLP(c)) + resistancePain(c);
}

/** Survival Test penalty: -1 per 10 LP below zero, toward zero, so -32
 * is -3. Zero when not dying (above -10). */
export function survivalPenalty(c: ICinChar): number {
  const rem = remainingLP(c);
  if (rem > -10) return 0;
  return Math.trunc(rem / 10);
}

/** Hard to Kill bonus to Survival Tests. */
export function survivalBonus(c: ICinChar): number {
  return htkLevels(c);
}

export type HealCare = "none" | "medical" | "supernatural";

/** LP recovered: 1/day unaided; 1 per Con level/day under care; 1 per Con
 * level/hour for fast supernatural healers. */
export function healAmount(c: ICinChar, units: number, care: HealCare): number {
  if (units < 1) return 0;
  const per = care === "none" ? 1 : conLevel(c);
  return Math.min(c.damage ?? 0, Math.max(0, units * per));
}

/** Falling damage: 3 Bash per yard over the first, reduced one yard per
 * Success Level of the Dex + Acrobatics break-fall, topped out at 50 yards
 * (150 LP). */
export function fallDamage(yards: number, sl: number): number {
  const eff = yards - Math.max(0, sl);
  if (eff <= 1) return 0;
  return 3 * Math.min(eff, 50);
}

export interface DamageResult {
  max: number;
  rem: number;
  penalty: number;
}

/** Apply `n` LP of damage (negative heals), clamped 0..max+50. Healing or
 * rising back above -10 LP clears the stabilized flag. */
export function applyDamage(c: ICinChar, n: number): DamageResult {
  const max = maxLP(c);
  c.damage = Math.min(max + 50, Math.max(0, (c.damage ?? 0) + n));
  if (remainingLP(c) > -10) c.stabilized = false;
  const rem = remainingLP(c);
  return { max, rem, penalty: woundPenalty(c) };
}

/** Follow-up prompts after damage: wound penalty, consciousness and
 * survival test cues. */
export function harmPrompts(c: ICinChar, r: DamageResult): string[] {
  const out: string[] = [];
  if (r.penalty > 0) {
    out.push(`Wound penalty -${r.penalty} to combat rolls.`);
  }
  if (c.stabilized) return out;
  if (r.rem <= -10) {
    out.push("Dying! Roll %cy+survival%cn (Death Before Drama can auto-pass).");
  } else if (r.rem <= 0) {
    out.push("Roll %cy+conscious%cn to stay on your feet.");
  }
  return out;
}
