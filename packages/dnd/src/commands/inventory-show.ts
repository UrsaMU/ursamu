/**
 * D&D inventory display (web layout + telnet) and inventory:show hook.
 */
import {
  divider,
  footer,
  gameHooks,
  header,
  type IDBObj,
  type IUrsamuSDK,
} from "@ursamu/mush";
import { gearByName, gearToDndState } from "../data/equipment.ts";

// deno-lint-ignore no-explicit-any
type Any = any;

export function dndOf(item: IDBObj): Any {
  return (item.state as Any)?.dnd ?? {};
}

/** Prefer state.dnd.type; fall back to equipment catalog by name. */
export function itemKind(item: IDBObj): string {
  const t = String(dndOf(item).type || "").toLowerCase();
  if (
    t === "weapon" || t === "armor" || t === "shield" ||
    t === "general"
  ) {
    return t;
  }
  const g = gearByName(String(item.name || ""));
  if (g) return g.type === "shield" ? "shield" : g.type;
  return "general";
}

/** Fill missing dnd blob from catalog so equip/combat work. */
export async function healItemDnd(
  u: IUrsamuSDK,
  item: IDBObj,
): Promise<void> {
  const d = dndOf(item);
  if (
    d.type === "weapon" || d.type === "armor" ||
    d.type === "shield" || d.type === "general"
  ) {
    return;
  }
  const g = gearByName(String(item.name || ""));
  if (!g) return;
  const next = gearToDndState(g, d.valueGp);
  if (d.equipped) next.equipped = true;
  await u.db.modify(item.id, "$set", { "data.dnd": next });
  if (item.state) (item.state as Any).dnd = next;
}

export function uniqueById(items: IDBObj[]): IDBObj[] {
  const seen = new Set<string>();
  const out: IDBObj[] = [];
  for (const it of items) {
    const id = String(it.id ?? "");
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(it);
  }
  return out;
}

export async function carried(u: IUrsamuSDK): Promise<IDBObj[]> {
  let raw: IDBObj[] = [];
  try {
    raw = await u.db.search({ location: u.me.id });
  } catch {
    raw = (u.me.contents || []) as IDBObj[];
  }
  if (!raw.length && u.me.contents?.length) {
    raw = u.me.contents as IDBObj[];
  }
  return uniqueById(
    raw.filter((o) =>
      o.flags?.has?.("thing") &&
      !o.flags?.has?.("exit") &&
      !o.flags?.has?.("player") &&
      !o.flags?.has?.("room")
    ),
  );
}

export function weaponDesc(d: Any): string {
  const damage = d.damage || "1d6";
  const damageType = d.damageType || "slashing";
  const props = Array.isArray(d.properties) ? d.properties.join(", ") : "";
  return `${damage} ${damageType}` +
    (props ? ` (${props})` : "");
}

export function armorDesc(d: Any): string {
  return `AC ${d.ac || 10} (${d.armorType || "light"})`;
}

function prefersWeb(u: IUrsamuSDK): boolean {
  return u.clientType === "web" &&
    typeof (u as Any).ui?.layout === "function";
}

function itemDbref(it: IDBObj): string {
  return String(it.id).replace(/^#/, "");
}

function itemLabel(it: IDBObj): string {
  return `${String(it.name || "Item")}(#${itemDbref(it)})`;
}

function itemDesc(
  it: IDBObj,
  kind: "weapon" | "armor" | "general",
): string {
  const d = dndOf(it);
  if (kind === "weapon") return weaponDesc(d);
  if (kind === "armor") return armorDesc(d);
  return String(d.subtype || "gear");
}

function sendWebInventory(
  u: IUrsamuSDK,
  name: string,
  weapons: IDBObj[],
  armors: IDBObj[],
  general: IDBObj[],
): void {
  const components: unknown[] = [
    { type: "header", title: `${name}'s Inventory` },
    {
      type: "text",
      content: "Tap a row to wield/wear or unequip.",
    },
  ];

  if (weapons.length) {
    components.push({
      type: "entity-list",
      title: "Weapons",
      items: weapons.map((it) => {
        const on = Boolean(dndOf(it).equipped);
        const id = itemDbref(it);
        return {
          id,
          label: itemLabel(it),
          meta: on ? "wielded" : "tap · wield",
          sublabel: itemDesc(it, "weapon"),
          usable: on ? true : undefined,
          action: {
            cmd: on ? `+unwield #${id}` : `+wield #${id}`,
          },
        };
      }),
    });
  } else {
    components.push({
      type: "text",
      content: "Weapons: (none)",
    });
  }

  if (armors.length) {
    components.push({
      type: "entity-list",
      title: "Armor & shields",
      items: armors.map((it) => {
        const on = Boolean(dndOf(it).equipped);
        const id = itemDbref(it);
        return {
          id,
          label: itemLabel(it),
          meta: on ? "worn" : "tap · wear",
          sublabel: itemDesc(it, "armor"),
          usable: on ? true : undefined,
          action: {
            cmd: on ? `+remove #${id}` : `+wear #${id}`,
          },
        };
      }),
    });
  } else {
    components.push({
      type: "text",
      content: "Armor & shields: (none)",
    });
  }

  if (general.length) {
    components.push({
      type: "entity-list",
      title: "Other items",
      items: general.map((it) => {
        const id = itemDbref(it);
        return {
          id,
          label: itemLabel(it),
          sublabel: itemDesc(it, "general"),
          action: { cmd: `look #${id}` },
        };
      }),
    });
  }

  const n = weapons.length + armors.length + general.length;
  components.push({
    type: "text",
    content: `${n} item${n === 1 ? "" : "s"}.`,
  });

  (u as Any).ui.layout({
    components,
    meta: { type: "dnd-inventory", system: "dnd" },
  });
}

function sendTelnetInventory(
  u: IUrsamuSDK,
  name: string,
  weapons: IDBObj[],
  armors: IDBObj[],
  general: IDBObj[],
): void {
  const lines: string[] = [
    header(`${name.toUpperCase()}'S INVENTORY`),
  ];
  lines.push(divider("W E A P O N S"));
  if (!weapons.length) lines.push("  (none)");
  else {
    for (const it of weapons) {
      const on = Boolean(dndOf(it).equipped);
      const id = itemDbref(it);
      const eq = on ? " %cg[Wielded]%cn" : "";
      lines.push(
        `  ${u.util.ljust(itemLabel(it), 26)} ` +
          `${u.util.ljust(itemDesc(it, "weapon"), 26)}${eq}`,
      );
      lines.push(
        on ? `      %cx+unwield #${id}%cn` : `      %cx+wield #${id}%cn`,
      );
    }
  }
  lines.push(divider("A R M O R   &   S H I E L D S"));
  if (!armors.length) lines.push("  (none)");
  else {
    for (const it of armors) {
      const on = Boolean(dndOf(it).equipped);
      const id = itemDbref(it);
      const eq = on ? " %cg[Equipped]%cn" : "";
      lines.push(
        `  ${u.util.ljust(itemLabel(it), 26)} ` +
          `${u.util.ljust(itemDesc(it, "armor"), 26)}${eq}`,
      );
      lines.push(
        on ? `      %cx+remove #${id}%cn` : `      %cx+wear #${id}%cn`,
      );
    }
  }
  lines.push(divider("O T H E R   I T E M S"));
  if (!general.length) lines.push("  (none)");
  else {
    for (const it of general) {
      lines.push(`  * ${itemLabel(it)}`);
    }
  }
  lines.push(footer());
  u.send(lines.join("\n"));
}

export async function showDndInventory(
  u: IUrsamuSDK,
): Promise<void> {
  if (!(u.me.state as Any)?.dnd) return;
  const items = await carried(u);
  // Repair legacy buys missing state.dnd.type
  for (const it of items) {
    await healItemDnd(u, it);
  }
  const name = u.util.displayName(u.me, u.me);
  const weapons = items.filter((i) => itemKind(i) === "weapon");
  const armors = items.filter((i) => {
    const t = itemKind(i);
    return t === "armor" || t === "shield";
  });
  const general = items.filter((i) => {
    const t = itemKind(i);
    return t !== "weapon" && t !== "armor" && t !== "shield";
  });
  if (prefersWeb(u)) {
    sendWebInventory(u, name, weapons, armors, general);
  } else {
    sendTelnetInventory(u, name, weapons, armors, general);
  }
}

export function prefersWebInv(u: IUrsamuSDK): boolean {
  return prefersWeb(u);
}

async function onInventoryShow(
  ctx: { u: IUrsamuSDK; handled: boolean },
): Promise<void> {
  if (!(ctx.u.me.state as Any)?.dnd) return;
  await showDndInventory(ctx.u);
  ctx.handled = true;
}

export function initInventoryHook(): void {
  // deno-lint-ignore no-explicit-any
  (gameHooks as any).on?.("inventory:show", onInventoryShow);
}

export function removeInventoryHook(): void {
  // deno-lint-ignore no-explicit-any
  (gameHooks as any).off?.("inventory:show", onInventoryShow);
}
