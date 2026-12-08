/**
 * End-to-end gear flow:
 * catalog create → equip → sheet view → drop/give hooks → sheet consistency.
 */
import { assert, assertEquals, assertExists } from "@std/assert";
import { dbojs } from "@ursamu/mush";
import type { IDBObj, IUrsamuSDK } from "@ursamu/mush";
import { formatSheet } from "../src/display.ts";
import {
  handleGearDrop,
  handleGearGet,
  handleGearGive,
  identifyGearObject,
  onObjectGet,
  onObjectMoved,
} from "../src/gear-hooks.ts";
import {
  createGearObject,
  equipGearFromCatalog,
  listInventoryGear,
  resolveSheetGear,
  setEquipped,
  type SheetGearView,
} from "../src/gear-object.ts";
import { blankChar, type ICinChar, readChar } from "../src/types.ts";
import { weaponDef } from "../src/data.ts";

// ─── Mock SDK world (inventory + attrs) ────────────────────────────────────

function makeWorld(playerId = "p1") {
  const store = new Map<string, Map<string, string>>();
  const objs = new Map<
    string,
    {
      id: string;
      name: string;
      location: string;
      flags: Set<string>;
      state: Record<string, unknown>;
    }
  >();
  let nextId = 1;

  const cinematic = blankChar();
  const player: IDBObj = {
    id: playerId,
    name: "Riley",
    flags: new Set(["player", "connected"]),
    location: "room1",
    contents: [],
    state: { cinematic },
  };
  objs.set(playerId, {
    id: playerId,
    name: "Riley",
    location: "room1",
    flags: new Set(["player", "connected"]),
    state: player.state,
  });

  const u = {
    me: player,
    db: {
      create: (d: { name?: string; location?: string }) => {
        const id = String(nextId++);
        store.set(id, new Map());
        const row = {
          id,
          name: d.name ?? "thing",
          location: d.location ?? "",
          flags: new Set<string>(),
          state: {},
        };
        objs.set(id, row);
        return Promise.resolve({ ...row, contents: [] });
      },
      search: (q: Record<string, unknown>) => {
        let list = [...objs.values()];
        if (q.location != null) {
          list = list.filter((o) => o.location === q.location);
        }
        if (q.id != null) {
          list = list.filter((o) => o.id === String(q.id));
        }
        return Promise.resolve(list.map((o) => ({ ...o, contents: [] })));
      },
      modify: (id: string, _op: string, data: Record<string, unknown>) => {
        const o = objs.get(id);
        if (!o) return Promise.resolve();
        if (data.location != null) o.location = String(data.location);
        if (data["state.cinematic"] != null) {
          o.state.cinematic = data["state.cinematic"];
          if (id === player.id) {
            player.state.cinematic = data["state.cinematic"];
          }
        }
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

  return { u, player, store, objs, cinematic };
}

// ─── dbojs seed helpers (for gear-hooks which talk to engine DB) ───────────

async function seedPlayer(
  id: string,
  cinematic: ICinChar,
): Promise<void> {
  const existing = await dbojs.queryOne({ id });
  if (existing) {
    await dbojs.modify(
      { id },
      "$set",
      {
        flags: "player",
        "data.cinematic": cinematic,
        "data.name": "Riley",
      } as never,
    );
    return;
  }
  await dbojs.create({
    id,
    flags: "player",
    location: "room1",
    data: {
      name: "Riley",
      cinematic,
    },
  } as never);
}

async function seedGearObject(opts: {
  id: string;
  location: string;
  kind: "weapon" | "armor";
  slug: string;
  name: string;
  equipped: boolean;
}): Promise<void> {
  const attrs = [
    { name: "KIND", value: opts.kind, type: "attribute", setter: "test" },
    { name: "SLUG", value: opts.slug, type: "attribute", setter: "test" },
    {
      name: "EQUIPPED",
      value: opts.equipped ? "1" : "0",
      type: "attribute",
      setter: "test",
    },
    { name: "DAMAGE", value: "4xStrength", type: "attribute", setter: "test" },
    { name: "TYPE", value: "Slash/stab", type: "attribute", setter: "test" },
    {
      name: "SKILL",
      value: "getting-medieval",
      type: "attribute",
      setter: "test",
    },
    { name: "RANGE", value: "Melee", type: "attribute", setter: "test" },
    { name: "HANDS", value: "1", type: "attribute", setter: "test" },
    { name: "BASH", value: "8", type: "attribute", setter: "test" },
    { name: "SLASH", value: "8", type: "attribute", setter: "test" },
    { name: "BULLET", value: "4", type: "attribute", setter: "test" },
    { name: "COVERAGE", value: "Torso", type: "attribute", setter: "test" },
  ];
  const existing = await dbojs.queryOne({ id: opts.id });
  if (existing) {
    await dbojs.modify(
      { id: opts.id },
      "$set",
      {
        location: opts.location,
        "data.name": opts.name,
        "data.attributes": attrs,
      } as never,
    );
    return;
  }
  await dbojs.create({
    id: opts.id,
    flags: "",
    location: opts.location,
    data: {
      name: opts.name,
      attributes: attrs,
    },
  } as never);
}

async function cleanupIds(ids: string[]): Promise<void> {
  for (const id of ids) {
    try {
      await dbojs.delete({ id });
    } catch {
      /* ignore */
    }
  }
}

// ─── Object creation from catalog ──────────────────────────────────────────

Deno.test("flow — createGearObject from catalog copies stats", async () => {
  const { u, store } = makeWorld();
  const cat = weaponDef("quarterstaff")!;
  const created = await createGearObject(u, {
    kind: "weapon",
    slug: "quarterstaff",
    locationId: "p1",
  });
  if ("error" in created) throw new Error(created.error);

  assertEquals(created.name, cat.name);
  assertEquals(created.slug, "quarterstaff");
  const a = store.get(created.id)!;
  assertEquals(a.get("kind"), "weapon");
  assertEquals(a.get("slug"), "quarterstaff");
  assertEquals(a.get("damage"), "3x(Strength+1)");
  assertEquals(a.get("type"), "Bash");
  assertEquals(a.get("hands"), "2");
  assertEquals(a.get("equipped"), "0");
  assertEquals(a.get("special"), "Two-handed");
});

Deno.test("flow — create armor from catalog", async () => {
  const { u, store } = makeWorld();
  const created = await createGearObject(u, {
    kind: "armor",
    slug: "bulletproof-vest",
    locationId: "p1",
  });
  if ("error" in created) throw new Error(created.error);
  assertEquals(store.get(created.id)!.get("bash"), "10");
  assertEquals(store.get(created.id)!.get("bullet"), "10");
  assertEquals(store.get(created.id)!.get("kind"), "armor");
});

Deno.test("flow — create unknown slug fails safely", async () => {
  const { u } = makeWorld();
  const bad = await createGearObject(u, {
    kind: "weapon",
    slug: "lightsaber",
    locationId: "p1",
  });
  assertEquals("error" in bad, true);
});

// ─── Equipping via objects ─────────────────────────────────────────────────

Deno.test("flow — equip creates object, sets equipped, mirrors sheet path", async () => {
  const { u, player, store } = makeWorld();
  const r = await equipGearFromCatalog(u, {
    kind: "weapon",
    slug: "sword",
    holderId: "p1",
  });
  if ("error" in r) throw new Error(r.error);

  assertEquals(r.created, true);
  assertEquals(store.get(r.id)!.get("equipped"), "1");
  assertEquals(store.get(r.id)!.get("slug"), "sword");

  // Simulate command sheet mirror
  const c = readChar(player.state);
  c.weapon = r.slug;
  player.state.cinematic = c;

  const inv = await listInventoryGear(u, "p1");
  assertEquals(inv.length, 1);
  assertEquals(inv[0].stats.equipped, true);

  const view = await resolveSheetGear(u, "p1", {
    weapon: c.weapon,
    armor: c.armor,
  });
  assertEquals(view.weapon?.source, "object");
  assertEquals(view.weapon?.slug, "sword");
  assertEquals(view.weapon?.name, "Sword");
});

Deno.test("flow — equip second weapon clears first equipped", async () => {
  const { u, store } = makeWorld();
  const a = await equipGearFromCatalog(u, {
    kind: "weapon",
    slug: "baton",
    holderId: "p1",
  });
  if ("error" in a) throw new Error(a.error);
  const b = await equipGearFromCatalog(u, {
    kind: "weapon",
    slug: "axe",
    holderId: "p1",
  });
  if ("error" in b) throw new Error(b.error);

  assertEquals(store.get(a.id)!.get("equipped"), "0");
  assertEquals(store.get(b.id)!.get("equipped"), "1");
  assertEquals(b.created, true);

  // Re-equip same axe → reuse
  const c = await equipGearFromCatalog(u, {
    kind: "weapon",
    slug: "axe",
    holderId: "p1",
  });
  if ("error" in c) throw new Error(c.error);
  assertEquals(c.created, false);
  assertEquals(c.id, b.id);
});

Deno.test("flow — weapon and armor equip independently", async () => {
  const { u, store } = makeWorld();
  const w = await equipGearFromCatalog(u, {
    kind: "weapon",
    slug: "knife",
    holderId: "p1",
  });
  const a = await equipGearFromCatalog(u, {
    kind: "armor",
    slug: "leather-jacket",
    holderId: "p1",
  });
  if ("error" in w || "error" in a) throw new Error("equip failed");
  assertEquals(store.get(w.id)!.get("equipped"), "1");
  assertEquals(store.get(a.id)!.get("equipped"), "1");
});

// ─── Sheet consistency ─────────────────────────────────────────────────────

Deno.test("flow — sheet prefers equipped object over sheet slug", async () => {
  const { u, player } = makeWorld();
  const c = blankChar();
  c.weapon = "baton"; // stale sheet
  c.armor = "leather-jacket";
  player.state.cinematic = c;

  await equipGearFromCatalog(u, {
    kind: "weapon",
    slug: "sword",
    holderId: "p1",
  });
  await equipGearFromCatalog(u, {
    kind: "armor",
    slug: "chain-mail",
    holderId: "p1",
  });

  const gear = await resolveSheetGear(u, "p1", {
    weapon: c.weapon,
    armor: c.armor,
  });
  assertEquals(gear.weapon?.slug, "sword");
  assertEquals(gear.weapon?.source, "object");
  assertEquals(gear.armor?.slug, "chain-mail");
  assertEquals(gear.armor?.source, "object");

  const text = formatSheet("Riley", c, gear);
  assert(text.includes("Sword"));
  assert(text.includes("Chain Mail"));
  assertEquals(text.includes("Baton"), false);
  assertEquals(text.includes("* sheet slug"), false);
});

Deno.test("flow — sheet falls back to slug when nothing equipped", async () => {
  const { u, player, store } = makeWorld();
  const created = await createGearObject(u, {
    kind: "weapon",
    slug: "axe",
    locationId: "p1",
  });
  if ("error" in created) throw new Error(created.error);
  // carried but not equipped
  assertEquals(store.get(created.id)!.get("equipped"), "0");

  const c = blankChar();
  c.weapon = "axe";
  player.state.cinematic = c;

  const gear = await resolveSheetGear(u, "p1", {
    weapon: c.weapon,
    armor: "",
  });
  // no equipped object → sheet catalog fallback
  assertEquals(gear.weapon?.source, "sheet");
  assertEquals(gear.weapon?.slug, "axe");
  assertEquals(gear.weapon?.name, "Axe");

  const text = formatSheet("Riley", c, gear);
  assert(text.includes("Axe *"));
});

Deno.test("flow — unequip object updates sheet preference", async () => {
  const { u, player, store } = makeWorld();
  const r = await equipGearFromCatalog(u, {
    kind: "weapon",
    slug: "pistol",
    holderId: "p1",
  });
  if ("error" in r) throw new Error(r.error);
  const c = blankChar();
  c.weapon = "pistol";
  player.state.cinematic = c;

  let gear: SheetGearView = await resolveSheetGear(u, "p1", c);
  assertEquals(gear.weapon?.source, "object");

  await setEquipped(u, r.id, false);
  assertEquals(store.get(r.id)!.get("equipped"), "0");

  gear = await resolveSheetGear(u, "p1", c);
  assertEquals(gear.weapon?.source, "sheet");
});

// ─── get / drop / give hooks (dbojs-backed) ─────────────────────────────────

Deno.test({
  name: "flow — drop clears equipped + sheet mirror",
  sanitizeResources: false,
  sanitizeOps: false,
  fn: async () => {
    const pid = "flow_drop_p1";
    const gid = "flow_drop_g1";
    await cleanupIds([pid, gid]);

    const c = blankChar();
    c.weapon = "sword";
    await seedPlayer(pid, c);
    await seedGearObject({
      id: gid,
      location: pid,
      kind: "weapon",
      slug: "sword",
      name: "Sword",
      equipped: true,
    });

    const idBefore = await identifyGearObject(gid);
    assertExists(idBefore);
    assertEquals(idBefore!.equipped, true);
    assertEquals(idBefore!.slug, "sword");

    await handleGearDrop({
      objectId: gid,
      from: pid,
      to: "room1",
      cause: "drop",
      actorId: pid,
    });

    const idAfter = await identifyGearObject(gid);
    assertEquals(idAfter?.equipped, false);

    const p = await dbojs.queryOne({ id: pid });
    assertExists(p);
    const sheet = readChar(
      (p.data ?? {}) as Record<string, unknown>,
    );
    assertEquals(sheet.weapon, "");

    await cleanupIds([pid, gid]);
  },
});

Deno.test({
  name: "flow — give clears giver sheet like drop",
  sanitizeResources: false,
  sanitizeOps: false,
  fn: async () => {
    const pid = "flow_give_p1";
    const p2 = "flow_give_p2";
    const gid = "flow_give_g1";
    await cleanupIds([pid, p2, gid]);

    const c = blankChar();
    c.armor = "chain-mail";
    await seedPlayer(pid, c);
    await seedPlayer(p2, blankChar());
    await seedGearObject({
      id: gid,
      location: pid,
      kind: "armor",
      slug: "chain-mail",
      name: "Chain Mail",
      equipped: true,
    });

    await handleGearGive({
      objectId: gid,
      from: pid,
      to: p2,
      cause: "give",
      actorId: pid,
    });

    const idAfter = await identifyGearObject(gid);
    assertEquals(idAfter?.equipped, false);

    const giver = await dbojs.queryOne({ id: pid });
    const sheet = readChar(
      (giver!.data ?? {}) as Record<string, unknown>,
    );
    assertEquals(sheet.armor, "");

    await cleanupIds([pid, p2, gid]);
  },
});

Deno.test({
  name: "flow — get strips equipped flag (no auto-wield)",
  sanitizeResources: false,
  sanitizeOps: false,
  fn: async () => {
    const pid = "flow_get_p1";
    const gid = "flow_get_g1";
    await cleanupIds([pid, gid]);

    await seedPlayer(pid, blankChar());
    // Gear on ground still marked equipped from previous owner
    await seedGearObject({
      id: gid,
      location: "room1",
      kind: "weapon",
      slug: "axe",
      name: "Axe",
      equipped: true,
    });

    await handleGearGet({
      objectId: gid,
      from: "room1",
      to: pid,
      cause: "get",
      actorId: pid,
    });

    const id = await identifyGearObject(gid);
    assertEquals(id?.equipped, false);

    await cleanupIds([pid, gid]);
  },
});

Deno.test({
  name: "flow — object:moved routes drop cause",
  sanitizeResources: false,
  sanitizeOps: false,
  fn: async () => {
    const pid = "flow_moved_p1";
    const gid = "flow_moved_g1";
    await cleanupIds([pid, gid]);

    const c = blankChar();
    c.weapon = "knife";
    await seedPlayer(pid, c);
    await seedGearObject({
      id: gid,
      location: pid,
      kind: "weapon",
      slug: "knife",
      name: "Knife",
      equipped: true,
    });

    await onObjectMoved({
      objectId: gid,
      from: pid,
      to: "room1",
      cause: "drop",
      actorId: pid,
    });

    assertEquals((await identifyGearObject(gid))?.equipped, false);
    const p = await dbojs.queryOne({ id: pid });
    assertEquals(
      readChar((p!.data ?? {}) as Record<string, unknown>).weapon,
      "",
    );

    await cleanupIds([pid, gid]);
  },
});

Deno.test({
  name: "flow — object:get gate allows gear without overriding deny",
  sanitizeResources: false,
  sanitizeOps: false,
  fn: async () => {
    const gid = "flow_gate_g1";
    await cleanupIds([gid]);
    await seedGearObject({
      id: gid,
      location: "room1",
      kind: "weapon",
      slug: "stake",
      name: "Stake",
      equipped: false,
    });

    const allow: Parameters<typeof onObjectGet>[0] = {
      actor: { id: "p1" },
      thing: { id: gid },
      allow: true,
      message: "",
    };
    await onObjectGet(allow);
    assertEquals(allow.allow, true);

    const deny: Parameters<typeof onObjectGet>[0] = {
      actor: { id: "p1" },
      thing: { id: gid },
      allow: false,
      message: "locked",
    };
    await onObjectGet(deny);
    assertEquals(deny.allow, false);

    await cleanupIds([gid]);
  },
});

Deno.test({
  name: "flow — drop does not clear unrelated sheet weapon",
  sanitizeResources: false,
  sanitizeOps: false,
  fn: async () => {
    const pid = "flow_keep_p1";
    const gid = "flow_keep_g1";
    await cleanupIds([pid, gid]);

    const c = blankChar();
    c.weapon = "sword"; // sheet still sword
    await seedPlayer(pid, c);
    // Drop a different unequipped carried axe — should not wipe sword
    await seedGearObject({
      id: gid,
      location: pid,
      kind: "weapon",
      slug: "axe",
      name: "Axe",
      equipped: false,
    });

    await handleGearDrop({
      objectId: gid,
      from: pid,
      to: "room1",
      cause: "drop",
    });

    const p = await dbojs.queryOne({ id: pid });
    assertEquals(
      readChar((p!.data ?? {}) as Record<string, unknown>).weapon,
      "sword",
    );

    await cleanupIds([pid, gid]);
  },
});
