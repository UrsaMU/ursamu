// core/isStaff.ts -- Shared staff-gate helper for wod20th commands.
// Semantics locked: admin | wizard | superuser only. No "staff" flag.
// Do not reuse engine isStaffFlags.
import type { IUrsamuSDK } from "@ursamu/ursamu";

export function isStaff(u: IUrsamuSDK): boolean {
  return u.me.flags.has("admin") ||
    u.me.flags.has("wizard") ||
    u.me.flags.has("superuser");
}

/** Alias kept for scar/renown call sites and wave_audit D-1 token. */
export function isStaffUser(u: IUrsamuSDK): boolean {
  return isStaff(u);
}
