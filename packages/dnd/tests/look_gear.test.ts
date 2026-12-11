import { assertEquals, assertStringIncludes } from "@std/assert";
import type { IDBObj, IUrsamuSDK } from "@ursamu/mush";
import { execLook } from "@ursamu/mush";
import {
  initLookGearResolver,
  removeLookGearResolver,
} from "../src/integrations/look-gear.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

function item(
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
  };
}

Deno.test(
  "dnd gear resolver maps equipped armor/shield and weapon",
  OPTS,
  async () => {
    const room: IDBObj = {
      id: "r1",
      name: "Tavern",
      flags: new Set(["room"]),
      location: "0",
      state: { name: "Tavern" },
      contents: [],
    };
    const armor = item("i1", "Chain Mail", { equipped: true, type: "armor" });
    const shield = item("i2", "Shield", { equipped: true, type: "shield" });
    const sword = item("i3", "Longsword", { equipped: true, type: "weapon" });
    const pack = item("i4", "Backpack", { equipped: false, type: "general" });
    const hero: IDBObj = {
      id: "p1",
      name: "Aldric",
      flags: new Set(["player", "connected"]),
      location: "r1",
      state: { name: "Aldric", description: "Battle-worn." },
      contents: [armor, shield, sword, pack],
    };

    const sent: string[] = [];
    const u = {
      me: hero,
      here: room,
      clientType: "telnet",
      cmd: { name: "look", args: ["me"], switches: [] },
      send: (m: string) => {
        sent.push(m);
      },
      ui: { panel: (o: unknown) => o, layout: () => {} },
      canEdit: () => Promise.resolve(true),
      db: {
        search: () => Promise.resolve([armor, shield, sword, pack]),
      },
      attr: { get: () => Promise.resolve(null) },
      util: {
        displayName: (o: IDBObj) => String(o.state?.name || o.name),
        target: () => Promise.resolve(hero),
      },
    } as unknown as IUrsamuSDK;

    initLookGearResolver();
    try {
      await execLook(u);
    } finally {
      removeLookGearResolver();
    }

    assertEquals(sent.length, 1);
    assertStringIncludes(sent[0], "%crWorn: %cn%ch%cwChain Mail, Shield%cn");
    assertStringIncludes(sent[0], "%crWielded: %cn%ch%cwLongsword%cn");
    assertStringIncludes(sent[0], "%crCarrying: %cn%ch%cwBackpack%cn");
  },
);
