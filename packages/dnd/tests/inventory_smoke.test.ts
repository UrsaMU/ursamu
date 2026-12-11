/**
 * Inventory stacking + classification smoke.
 */
import { assert, assertEquals } from "@std/assert";
import {
  dndOf,
  itemKind,
  showDndInventory,
  uniqueById,
} from "../src/commands/inventory-show.ts";
import type { IDBObj, IUrsamuSDK } from "@ursamu/mush";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

function thing(
  id: string,
  name: string,
  dnd: Record<string, unknown>,
): IDBObj {
  return {
    id,
    name,
    flags: new Set(["thing"]),
    location: "p1",
    state: { name, dnd },
    contents: [],
  } as unknown as IDBObj;
}

Deno.test("uniqueById drops duplicate ids", OPTS, () => {
  const a = thing("1", "Dagger", { type: "weapon" });
  const out = uniqueById([a, a, { ...a }]);
  assertEquals(out.length, 1);
});

Deno.test("itemKind uses catalog when type missing", OPTS, () => {
  const bare = thing("2", "Longsword", {});
  assertEquals(itemKind(bare), "weapon");
  const armor = thing("3", "Leather Armor", {});
  assertEquals(itemKind(armor), "armor");
});

Deno.test("two daggers are distinct objects by id", OPTS, () => {
  const a = thing("102", "Dagger", {
    type: "weapon",
    damage: "1d4",
    damageType: "piercing",
  });
  const b = thing("103", "Dagger", {
    type: "weapon",
    damage: "1d4",
    damageType: "piercing",
    equipped: true,
  });
  const all = uniqueById([a, b]);
  assertEquals(all.length, 2);
  assert(dndOf(b).equipped);
});

Deno.test("inventory lists each duplicate item with name(#dbref)", OPTS, async () => {
  const d1 = thing("102", "Dagger", { type: "weapon", damage: "1d4" });
  const d2 = thing("103", "Dagger", {
    type: "weapon",
    damage: "1d4",
    equipped: true,
  });
  const a1 = thing("104", "Leather Armor", {
    type: "armor",
    ac: 11,
    armorType: "light",
  });
  const p1 = thing("105", "Healing Potion", { type: "consumable" });
  const p2 = thing("106", "Healing Potion", { type: "consumable" });
  const msgs: string[] = [];
  const u = {
    me: {
      id: "p1",
      name: "Hero",
      flags: new Set(["player"]),
      state: { dnd: { class: "Fighter" } },
      contents: [d1, d2, a1, p1, p2],
    },
    db: {
      search: () => Promise.resolve([d1, d2, a1, p1, p2]),
    },
    send: (m: string) => {
      msgs.push(m);
    },
    util: {
      displayName: (o: { name?: string }) => o.name ?? "?",
      ljust: (s: string, w: number) => s.padEnd(w),
    },
  } as unknown as IUrsamuSDK;
  await showDndInventory(u);
  const out = msgs.join("\n");
  assert(out.includes("Dagger(#102)"));
  assert(out.includes("Dagger(#103)"));
  assert(out.includes("Leather Armor(#104)"));
  assert(out.includes("Healing Potion(#105)"));
  assert(out.includes("Healing Potion(#106)"));
});
