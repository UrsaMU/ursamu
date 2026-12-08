/** gear-object helpers — catalog mint pairs, equip, effective reads. */
import { assertEquals, assertExists } from "@std/assert";
import {
  armorObjectPairs,
  createGearObject,
  equippedValue,
  formatDamageFormula,
  formatProtectionPack,
  parseDamageFormula,
  parseEquipped,
  parseProtectionPack,
  readArmorStats,
  readEffectiveStats,
  readGearStats,
  readWeaponStats,
  setEquipped,
  toIArmor,
  toIWeapon,
  weaponObjectPairs,
} from "../src/gear-object.ts";
import { armorDef, weaponDef } from "../src/data.ts";
import { baseDamage } from "../src/damage.ts";
import type { IUrsamuSDK } from "@ursamu/mush";

Deno.test("formatDamageFormula — fixed / mult / plus", () => {
  assertEquals(formatDamageFormula({ fixed: 12 }), "12");
  assertEquals(formatDamageFormula({ mult: 4, plus: 0 }), "4xStrength");
  assertEquals(
    formatDamageFormula({ mult: 3, plus: 1 }),
    "3x(Strength+1)",
  );
});

Deno.test("parseDamageFormula — round-trip catalog forms", () => {
  assertEquals(parseDamageFormula("12"), { fixed: 12 });
  assertEquals(parseDamageFormula("4xStrength"), { mult: 4, plus: 0 });
  assertEquals(parseDamageFormula("3x(Strength+1)"), {
    mult: 3,
    plus: 1,
  });
  assertEquals(parseDamageFormula("3 x (Strength+1)"), {
    mult: 3,
    plus: 1,
  });
  assertEquals(parseDamageFormula("nope"), null);
});

Deno.test("protection pack parse/format", () => {
  const pack = formatProtectionPack({ bash: 8, slash: 8, bullet: 4 });
  assertEquals(pack, "bash=8;slash=8;bullet=4");
  assertEquals(parseProtectionPack(pack), {
    bash: 8,
    slash: 8,
    bullet: 4,
  });
});

Deno.test("parseEquipped / equippedValue", () => {
  assertEquals(parseEquipped(undefined), false);
  assertEquals(parseEquipped("0"), false);
  assertEquals(parseEquipped("1"), true);
  assertEquals(parseEquipped("yes"), true);
  assertEquals(equippedValue(true), "1");
  assertEquals(equippedValue(false), "0");
});

Deno.test("weaponObjectPairs — quarterstaff catalog", () => {
  const w = weaponDef("quarterstaff")!;
  const pairs = Object.fromEntries(weaponObjectPairs(w));
  assertEquals(pairs.kind, "weapon");
  assertEquals(pairs.slug, "quarterstaff");
  assertEquals(pairs.damage, "3x(Strength+1)");
  assertEquals(pairs.dmg, "3x(Strength+1)");
  assertEquals(pairs.dmg_mult, "3");
  assertEquals(pairs.dmg_plus, "1");
  assertEquals(pairs.type, "Bash");
  assertEquals(pairs.skill, "getting-medieval");
  assertEquals(pairs.range, "Melee");
  assertEquals(pairs.hands, "2");
  assertEquals(pairs.equipped, "0");
  assertEquals(pairs.special, "Two-handed");
});

Deno.test("armorObjectPairs — chain-mail catalog", () => {
  const a = armorDef("chain-mail")!;
  const pairs = Object.fromEntries(armorObjectPairs(a));
  assertEquals(pairs.kind, "armor");
  assertEquals(pairs.slug, "chain-mail");
  assertEquals(pairs.bash, "8");
  assertEquals(pairs.slash, "8");
  assertEquals(pairs.bullet, "4");
  assertEquals(pairs.protection, "bash=8;slash=8;bullet=4");
  assertEquals(pairs.coverage, "Torso");
  assertEquals(pairs.equipped, "0");
});

Deno.test("readWeaponStats — structured + formula + catalog fallback", () => {
  const fromPairs = Object.fromEntries(
    weaponObjectPairs(weaponDef("axe")!),
  );
  const s = readWeaponStats(fromPairs);
  assertExists(s);
  assertEquals(s!.slug, "axe");
  assertEquals(s!.type, "Slash/stab");
  assertEquals(s!.hands, 1);
  assertEquals(baseDamage(toIWeapon(s!), 4), 20);

  // legacy mint: only &dmg &type &skill &range &hands, no slug
  const legacy = {
    kind: "weapon",
    dmg: "4xStrength",
    type: "Slash/stab",
    skill: "getting-medieval",
    range: "Melee",
    hands: "1",
  };
  const leg = readWeaponStats(legacy, { useCatalogFallback: false });
  assertExists(leg);
  assertEquals(leg!.dmg, { mult: 4, plus: 0 });

  // slug-only → full catalog fill
  const thin = readWeaponStats({ kind: "weapon", slug: "pistol" });
  assertExists(thin);
  assertEquals(thin!.dmg.fixed, 12);
  assertEquals(thin!.skill, "gun-fu");
});

Deno.test("readArmorStats — split wins over pack; catalog fallback", () => {
  const fromPairs = Object.fromEntries(
    armorObjectPairs(armorDef("bulletproof-vest")!),
  );
  const s = readArmorStats(fromPairs);
  assertExists(s);
  assertEquals(s!.protection.bullet, 10);
  assertEquals(toIArmor(s!).coverage, "Torso");

  // pack only
  const packOnly = readArmorStats({
    kind: "armor",
    slug: "custom",
    protection: "bash=1;slash=2;bullet=3",
    coverage: "Head",
  }, { useCatalogFallback: false });
  assertExists(packOnly);
  assertEquals(packOnly!.protection, { bash: 1, slash: 2, bullet: 3 });

  // slug only
  const thin = readArmorStats({ kind: "armor", slug: "plate-armor" });
  assertExists(thin);
  assertEquals(thin!.protection.bash, 12);
});

Deno.test("readGearStats — discriminates kind", () => {
  const w = readGearStats(
    Object.fromEntries(weaponObjectPairs(weaponDef("knife")!)),
  );
  assertEquals(w?.kind, "weapon");
  const a = readGearStats(
    Object.fromEntries(armorObjectPairs(armorDef("leather-jacket")!)),
  );
  assertEquals(a?.kind, "armor");
  assertEquals(readGearStats({}), null);
});

function mockAttrSdk() {
  const store = new Map<string, Map<string, string>>();
  let nextId = 1;
  const u = {
    db: {
      create: (d: { name?: string; location?: string }) => {
        const id = String(nextId++);
        store.set(id, new Map());
        return Promise.resolve({
          id,
          name: d.name ?? "thing",
          location: d.location ?? "",
          flags: new Set(),
          contents: [],
          state: {},
        });
      },
    },
    attr: {
      get: (id: string, name: string) => {
        const v = store.get(id)?.get(name.toLowerCase()) ?? null;
        return Promise.resolve(v);
      },
      set: (id: string, name: string, value: string) => {
        let m = store.get(id);
        if (!m) {
          m = new Map();
          store.set(id, m);
        }
        m.set(name.toLowerCase(), value);
        return Promise.resolve();
      },
      clear: () => Promise.resolve(true),
    },
  } as unknown as IUrsamuSDK;
  return { u, store };
}

Deno.test("createGearObject + setEquipped + readEffectiveStats", async () => {
  const { u, store } = mockAttrSdk();
  const created = await createGearObject(u, {
    kind: "weapon",
    slug: "sword",
    locationId: "player1",
  });
  if ("error" in created) throw new Error(created.error);
  assertEquals(created.name, "Sword");
  assertEquals(created.slug, "sword");
  assertEquals(store.get(created.id)?.get("kind"), "weapon");
  assertEquals(store.get(created.id)?.get("damage"), "4xStrength");
  assertEquals(store.get(created.id)?.get("equipped"), "0");

  await setEquipped(u, created.id, true);
  assertEquals(store.get(created.id)?.get("equipped"), "1");

  const stats = await readEffectiveStats(u, created.id);
  assertExists(stats);
  assertEquals(stats!.kind, "weapon");
  if (stats!.kind === "weapon") {
    assertEquals(stats.equipped, true);
    assertEquals(stats.type, "Slash/stab");
    assertEquals(baseDamage(toIWeapon(stats), 3), 12);
  }

  const armor = await createGearObject(u, {
    kind: "armor",
    slug: "chain-mail",
    locationId: "player1",
  });
  if ("error" in armor) throw new Error(armor.error);
  const aStats = await readEffectiveStats(u, armor.id);
  assertEquals(aStats?.kind, "armor");
  if (aStats?.kind === "armor") {
    assertEquals(aStats.protection.bullet, 4);
  }

  const miss = await createGearObject(u, {
    kind: "weapon",
    slug: "phaser",
    locationId: "player1",
  });
  assertEquals("error" in miss, true);
});

Deno.test("equipGearFromCatalog — create once, reuse, clear prior equip", async () => {
  const { equipGearFromCatalog, listInventoryGear } = await import(
    "../src/gear-object.ts"
  );
  const store = new Map<string, Map<string, string>>();
  const objs = new Map<
    string,
    { id: string; name: string; location: string }
  >();
  let nextId = 1;
  const u = {
    db: {
      create: (d: { name?: string; location?: string }) => {
        const id = String(nextId++);
        store.set(id, new Map());
        const row = {
          id,
          name: d.name ?? "thing",
          location: d.location ?? "",
        };
        objs.set(id, row);
        return Promise.resolve({
          ...row,
          flags: new Set(),
          contents: [],
          state: {},
        });
      },
      search: (q: Record<string, unknown>) => {
        if (q.location != null) {
          return Promise.resolve(
            [...objs.values()]
              .filter((o) => o.location === q.location)
              .map((o) => ({
                ...o,
                flags: new Set(),
                contents: [],
                state: {},
              })),
          );
        }
        if (q.id != null) {
          const o = objs.get(String(q.id));
          return Promise.resolve(
            o ? [{ ...o, flags: new Set(), contents: [], state: {} }] : [],
          );
        }
        return Promise.resolve([]);
      },
      modify: (id: string, _op: string, data: { location?: string }) => {
        const o = objs.get(id);
        if (o && data.location != null) o.location = data.location;
        return Promise.resolve();
      },
    },
    attr: {
      get: (id: string, name: string) =>
        Promise.resolve(store.get(id)?.get(name.toLowerCase()) ?? null),
      set: (id: string, name: string, value: string) => {
        let m = store.get(id);
        if (!m) {
          m = new Map();
          store.set(id, m);
        }
        m.set(name.toLowerCase(), value);
        return Promise.resolve();
      },
      clear: () => Promise.resolve(true),
    },
  } as unknown as IUrsamuSDK;

  const first = await equipGearFromCatalog(u, {
    kind: "weapon",
    slug: "sword",
    holderId: "p1",
  });
  if ("error" in first) throw new Error(first.error);
  assertEquals(first.created, true);
  assertEquals(store.get(first.id)?.get("equipped"), "1");

  const second = await equipGearFromCatalog(u, {
    kind: "weapon",
    slug: "sword",
    holderId: "p1",
  });
  if ("error" in second) throw new Error(second.error);
  assertEquals(second.created, false);
  assertEquals(second.id, first.id);

  const axe = await equipGearFromCatalog(u, {
    kind: "weapon",
    slug: "axe",
    holderId: "p1",
  });
  if ("error" in axe) throw new Error(axe.error);
  assertEquals(store.get(first.id)?.get("equipped"), "0");
  assertEquals(store.get(axe.id)?.get("equipped"), "1");

  const inv = await listInventoryGear(u, "p1");
  assertEquals(inv.length, 2);

  const { resolveSheetGear } = await import("../src/gear-object.ts");
  const view = await resolveSheetGear(u, "p1", {
    weapon: "baton",
    armor: "leather-jacket",
  });
  // Equipped axe object wins over sheet baton slug
  assertEquals(view.weapon?.slug, "axe");
  assertEquals(view.weapon?.source, "object");
  // No equipped armor → sheet fallback
  assertEquals(view.armor?.slug, "leather-jacket");
  assertEquals(view.armor?.source, "sheet");
});
