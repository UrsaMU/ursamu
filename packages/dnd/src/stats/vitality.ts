/**
 * Vitality barrel — HP, death, rest.
 */
export {
  applyDamage,
  applyHeal,
  type DamageResult,
  deathOf,
  type DeathSaveResult,
  type DeathState,
  defaultDeath,
  formatDeathStatus,
  isDead,
  isDying,
  isIncapacitated,
  isUnconscious,
  rollDeathSave,
  stabilize,
} from "./death.ts";

export { longRest, type RestResult, shortRest } from "./rest.ts";
