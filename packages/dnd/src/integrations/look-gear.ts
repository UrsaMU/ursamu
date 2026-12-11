import type { GearResolver, IDBObj } from "@ursamu/mush";
import { registerGearResolver, unregisterGearResolver } from "@ursamu/mush";
import { gearByName, gearBySlug } from "../data/equipment.ts";

interface IDndItemState {
  equipped?: boolean;
  type?: string;
  slug?: string;
}

function resolveItemType(item: IDBObj, dnd: IDndItemState): string {
  if (dnd.type) return dnd.type.toLowerCase();
  if (dnd.slug) {
    const entry = gearBySlug(dnd.slug);
    if (entry) return entry.type;
  }
  const name = String(item.state?.name ?? item.name ?? "").trim();
  const byName = name ? gearByName(name) : undefined;
  return byName?.type ?? "";
}

/** Map state.dnd.equipped items into worn and wielded slots. */
export const dndGearResolver: GearResolver = (_u, _actor, _target, items) => {
  const hasDnd = items.some((i) => i.state?.dnd != null);
  if (!hasDnd) return null;

  const worn: IDBObj[] = [];
  const wielded: IDBObj[] = [];

  for (const item of items) {
    const dnd = item.state?.dnd as IDndItemState | undefined;
    if (!dnd?.equipped) continue;
    const kind = resolveItemType(item, dnd);
    if (kind === "weapon") {
      wielded.push(item);
    } else if (kind === "armor" || kind === "shield") {
      worn.push(item);
    }
  }

  return { worn, wielded };
};

export function initLookGearResolver(): void {
  registerGearResolver(dndGearResolver);
}

export function removeLookGearResolver(): void {
  unregisterGearResolver(dndGearResolver);
}
