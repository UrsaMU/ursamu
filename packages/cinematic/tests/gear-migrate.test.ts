/** Sheet-slug → object migration (dry-run + apply safety). */
import { assert, assertEquals } from "@std/assert";
import type { IDBObj, IUrsamuSDK } from "@ursamu/mush";
import { formatMigrateReport, migratePlayerGear } from "../src/gear-migrate.ts";
import { equipGearFromCatalog } from "../src/gear-object.ts";
import { type ICinChar, readChar } from "../src/types.ts";

function blankChar(): ICinChar {
  return readChar({ cinematic: null });
}

function makeHarness() {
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

  const player: IDBObj = {
    id: "p1",
    name: "Riley",
    flags: new Set(["player"]),
    location: "room1",
    contents: [],
    state: { cinematic: blankChar() },
  };
  objs.set("p1", {
    id: "p1",
    name: "Riley",
    location: "room1",
    flags: new Set(["player"]),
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
        if (q.location != null) {
          return Promise.resolve(
            [...objs.values()]
              .filter((o) => o.location === q.location)
              .map((o) => ({ ...o, contents: [] })),
          );
        }
        if (q.id != null) {
          const o = objs.get(String(q.id));
          return Promise.resolve(o ? [{ ...o, contents: [] }] : []);
        }
        if (q.flags) {
          return Promise.resolve(
            [...objs.values()]
              .filter((o) => o.flags.has("player"))
              .map((o) => ({ ...o, contents: [] })),
          );
        }
        return Promise.resolve([]);
      },
      modify: (id: string, _op: string, data: Record<string, unknown>) => {
        const o = objs.get(id);
        if (!o) return Promise.resolve();
        if (data.location != null) o.location = String(data.location);
        if (data["state.cinematic"]) {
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

  return { u, player, store, objs };
}

Deno.test("migrate dry-run plans create without writing", async () => {
  const { u, player } = makeHarness();
  const c = blankChar();
  c.weapon = "sword";
  c.armor = "chain-mail";
  player.state.cinematic = c;

  const r = await migratePlayerGear(u, player, {
    dryRun: true,
    force: false,
  });
  assertEquals(r.slots[0].action, "would-create-equip");
  assertEquals(r.slots[1].action, "would-create-equip");
  const inv = await u.db.search({ location: "p1" });
  assertEquals(inv.length, 0);
});

Deno.test("migrate apply creates and equips; second run skips", async () => {
  const { u, player, store } = makeHarness();
  const c = blankChar();
  c.weapon = "sword";
  player.state.cinematic = c;

  const first = await migratePlayerGear(u, player, {
    dryRun: false,
    force: false,
  });
  assertEquals(first.slots[0].action, "create-equip");
  assert(first.slots[0].objectId);
  assertEquals(store.get(first.slots[0].objectId!)?.get("equipped"), "1");

  const second = await migratePlayerGear(u, player, {
    dryRun: false,
    force: false,
  });
  assertEquals(second.slots[0].action, "skip-already");
});

Deno.test("migrate conflict without force", async () => {
  const { u, player } = makeHarness();
  const c = blankChar();
  c.weapon = "axe";
  player.state.cinematic = c;

  // Equip sword first
  await equipGearFromCatalog(u, {
    kind: "weapon",
    slug: "sword",
    holderId: "p1",
  });

  const r = await migratePlayerGear(u, player, {
    dryRun: false,
    force: false,
  });
  assertEquals(r.slots[0].action, "skip-conflict");

  const forced = await migratePlayerGear(u, player, {
    dryRun: false,
    force: true,
  });
  assertEquals(forced.slots[0].action, "create-equip");
  assertEquals(forced.slots[0].slug, "axe");
});

Deno.test("migrate unknown slug skipped", async () => {
  const { u, player } = makeHarness();
  const c = blankChar();
  c.weapon = "phaser";
  player.state.cinematic = c;
  const r = await migratePlayerGear(u, player, {
    dryRun: true,
    force: false,
  });
  assertEquals(r.slots[0].action, "skip-unknown");
});

Deno.test("formatMigrateReport mentions dry-run guidance", () => {
  const text = formatMigrateReport({
    dryRun: true,
    force: false,
    players: [],
    summary: { scanned: 0, changed: 2, skipped: 0, errors: 0 },
  });
  assert(text.includes("DRY-RUN"));
  assert(text.includes("migrate/apply"));
});
