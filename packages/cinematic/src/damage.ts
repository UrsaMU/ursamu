/** Damage resolution in rule order (Damage—Go Figure):
 * base -> + Success Levels -> - armor -> x type multiplier -> Life Points. */
import { armorDef, weaponDef } from "./data.ts";
import type { IArmor, IWeapon } from "./types.ts";

export type DmgType = "Bash" | "Slash/stab" | "Bullet" | "Fire";

/** Type multipliers vs a normal human. Bash x1, Slash/stab x2, Bullet x2,
 * Fire x1 (but burns, scars, and heals halved). */
export const TYPE_MULT: Record<DmgType, number> = {
  "Bash": 1,
  "Slash/stab": 2,
  "Bullet": 2,
  "Fire": 1,
};

export function baseDamage(w: IWeapon, strength: number): number {
  if (w.dmg.fixed != null) return w.dmg.fixed;
  return w.dmg.mult! * (strength + (w.dmg.plus ?? 0));
}

export interface DamageInput {
  weapon: IWeapon | string;
  strength: number;
  successLevels: number;
  armor?: IArmor | string | null;
  /** Special-case multipliers (Bites, Through the Heart) replace the
   * ordinary Slash/stab multiplier when provided. */
  typeMultiplier?: number;
  /**
   * Divisor applied to Bullet damage — vampires take one-fifth (base
   * rules). Rounded down, minimum one point, applied after
   * Success Levels and armor, and the damage type multiplier is not
   * applied on top.
   */
  bulletDivisor?: number;
  /**
   * Divisor applied to a named damage type, from the Reduced Damage
   * quality: level 1 halves it, level 2 divides by five, level 3 by ten.
   */
  damageType?: string;
  reducedDamageDivisor?: number;
  /** Damage multiplier when a vulnerability is exploited. */
  vulnerabilityMultiplier?: number;
}

export interface DamageBreakdown {
  base: number;
  afterSl: number;
  afterArmor: number;
  multiplier: number;
  final: number;
  type: DmgType;
}

export function resolveDamage(input: DamageInput): DamageBreakdown {
  const w = typeof input.weapon === "string"
    ? weaponDef(input.weapon)
    : input.weapon;
  if (!w) {
    return {
      base: 0,
      afterSl: 0,
      afterArmor: 0,
      multiplier: 1,
      final: 0,
      type: "Bash",
    };
  }
  const a = input.armor == null
    ? null
    : typeof input.armor === "string"
    ? armorDef(input.armor)
    : input.armor;

  const base = baseDamage(w, input.strength);
  const afterSl = base + input.successLevels;
  const key = w.type === "Bash"
    ? "bash"
    : w.type === "Bullet"
    ? "bullet"
    : "slash";
  const av = a ? a.protection[key] : 0;
  const afterArmor = Math.max(0, afterSl - av);
  const multiplier = input.typeMultiplier ?? TYPE_MULT[w.type];
  const vuln = input.vulnerabilityMultiplier ?? 1;

  // "Bullet damage is divided by five (after armor reductions and
  // Success Level bonuses; rounded down)" and "Damage type modifiers
  // are not applied" (base rules, Reduced Damage).
  const div = input.bulletDivisor ?? 1;
  const resisted = div > 1 && w.type === "Bullet";
  const reduced = input.reducedDamageDivisor ?? 1;
  const reducedHere = reduced > 1 && input.damageType === w.type;
  const final = resisted || reducedHere
    ? Math.max(1, Math.floor(afterArmor / (resisted ? div : reduced))) * vuln
    : afterArmor * multiplier * vuln;
  return {
    base,
    afterSl,
    afterArmor,
    multiplier: resisted ? 1 : multiplier,
    final,
    type: w.type,
  };
}
