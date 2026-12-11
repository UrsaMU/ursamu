import { assertEquals, assertStringIncludes } from "@std/assert";
import { gameHooks } from "@ursamu/core";
import type { GearResolver, IDBObj, IUrsamuSDK } from "@ursamu/mush";
import {
  execLook,
  registerGearResolver,
  unregisterGearResolver,
} from "@ursamu/mush";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

function stripColors(s: string): string {
  return s.replace(/%c[a-zA-Z]/g, "");
}

function assertLineWidths(out: string): void {
  for (const line of out.split("\n")) {
    const vis = stripColors(line);
    if (vis.length > 78) {
      throw new Error(`Line exceeds 78 cols (${vis.length}): ${vis}`);
    }
  }
}

function makeObj(
  id: string,
  name: string,
  flags: string[],
  opts: {
    location?: string;
    desc?: string;
    worn?: boolean;
    wielded?: boolean;
    alias?: string;
    attrs?: Array<{ name: string; value: string }>;
    contents?: IDBObj[];
  } = {},
): IDBObj {
  return {
    id,
    name,
    flags: new Set(flags),
    location: opts.location ?? "room_1",
    state: {
      name,
      description: opts.desc,
      worn: opts.worn,
      wielded: opts.wielded,
      alias: opts.alias,
      attributes: opts.attrs ?? [],
    },
    contents: opts.contents ?? [],
  };
}

function makeSdk(
  actor: IDBObj,
  room: IDBObj,
  allObjs: IDBObj[],
  opts: {
    canEditIds?: string[];
    odesc?: string;
    clientType?: string;
  } = {},
) {
  const sent: string[] = [];
  const broadcasts: string[] = [];
  const layouts: unknown[] = [];
  const editSet = new Set(opts.canEditIds ?? []);
  (room as unknown as { broadcast: (m: string) => void }).broadcast = (m) => {
    broadcasts.push(m);
  };

  const byId = new Map<string, IDBObj>();
  byId.set(room.id, room);
  byId.set(actor.id, actor);
  for (const o of allObjs) byId.set(o.id, o);

  const u = {
    me: actor,
    here: room,
    clientType: opts.clientType ?? "telnet",
    cmd: { name: "look", args: [""], switches: [] },
    send: (m: string) => {
      sent.push(m);
    },
    ui: {
      panel: (o: unknown) => o,
      layout: (o: unknown) => {
        layouts.push(o);
      },
    },
    canEdit: (_a: IDBObj, t: IDBObj) =>
      Promise.resolve(t.id === actor.id || editSet.has(t.id)),
    db: {
      search: (q: { location?: string }) => {
        if (!q?.location) return Promise.resolve([]);
        return Promise.resolve(
          [...byId.values()].filter((o) => o.location === q.location),
        );
      },
    },
    attr: {
      get: (_id: string, name: string) => {
        if (name === "ODESC" && opts.odesc) {
          return Promise.resolve(opts.odesc);
        }
        return Promise.resolve(null);
      },
    },
    util: {
      displayName: (o: IDBObj) =>
        String(o.state?.name || o.name || "Unknown"),
      target: (_a: IDBObj, raw: string) => {
        const q = raw.trim().toLowerCase();
        if (q === "me") return Promise.resolve(actor);
        if (q === "here") return Promise.resolve(room);
        const star = q.startsWith("*") ? q.slice(1) : q;
        const pool = [...byId.values()].filter((o) =>
          o.location === room.id ||
          o.location === actor.id ||
          o.id === actor.id
        );
        const hit = pool.find((o) => {
          const n = String(o.state?.name || o.name || "").toLowerCase();
          const al = String(o.state?.alias || "").toLowerCase();
          return n === star || n.startsWith(star) || al === star;
        });
        return Promise.resolve(hit);
      },
    },
  } as unknown as IUrsamuSDK;

  return { u, sent, broadcasts, layouts };
}

Deno.test(
  "look at another player shows their desc, gear, and views only",
  OPTS,
  async () => {
    const room = makeObj("room_1", "Hall", ["room"]);
    const a = makeObj("p_a", "Alice", ["player", "connected"], {
      attrs: [{ name: "VIEW_SECRET", value: "Alice view" }],
    });
    const aItem = makeObj("i_a", "Alice Watch", ["thing"], {
      location: "p_a",
    });
    const b = makeObj("p_b", "Marcus Hale", ["player", "connected"], {
      desc: "Broad through the shoulders.",
      alias: "marc",
      attrs: [{ name: "VIEW_JACKET", value: "Worn leather." }],
    });
    const vest = makeObj("i_1", "Kevlar vest", ["thing"], {
      location: "p_b",
      worn: true,
    });
    const bag = makeObj("i_2", "Duffel bag", ["thing"], {
      location: "p_b",
      worn: true,
    });
    const insideBag = makeObj("i_in", "Hidden Shells", ["thing"], {
      location: "i_2",
    });
    const gun = makeObj("i_3", "Pump shotgun", ["thing"], {
      location: "p_b",
      wielded: true,
    });
    const torch = makeObj("i_4", "Flashlight", ["thing"], {
      location: "p_b",
    });

    const all = [a, b, aItem, vest, bag, insideBag, gun, torch];
    const { u, sent } = makeSdk(a, room, all);

    u.cmd.args = ["Marcus"];
    await execLook(u);
    const out = sent[0];
    assertStringIncludes(out, "%chMarcus Hale%cn");
    assertStringIncludes(out, "  Broad through the shoulders.");
    assertStringIncludes(out, "%crWorn: %cn%ch%cwKevlar vest, Duffel bag%cn");
    assertStringIncludes(out, "%crWielded: %cn%ch%cwPump shotgun%cn");
    assertStringIncludes(out, "%crCarrying: %cn%ch%cwFlashlight%cn");
    assertStringIncludes(out, "<<%cn %cr+views%cn %cwavailable%cn");
    assertEquals(out.includes("Alice Watch"), false);
    assertEquals(out.includes("Hidden Shells"), false);
    assertLineWidths(out);

    // Partial, alias, and *name resolve identically
    for (const q of ["Marc", "marc", "*Marcus Hale"]) {
      sent.length = 0;
      u.cmd.args = [q];
      await execLook(u);
      assertEquals(sent[0], out);
    }

    // look me matches someone else looking at you
    sent.length = 0;
    const { u: uB, sent: sentB } = makeSdk(b, room, all);
    uB.cmd.args = ["me"];
    await execLook(uB);
    assertEquals(sentB[0], out);
  },
);

Deno.test(
  "disconnected char, empty lines omitted, no double-listing, wrapping",
  OPTS,
  async () => {
    const room = makeObj("room_1", "Hall", ["room"]);
    const viewer = makeObj("p_v", "Viewer", ["player", "connected"]);
    const sleeper = makeObj("p_s", "Sleeper", ["player"], {
      desc: "Fast asleep.",
    });
    const items = [
      makeObj("c1", "Flashlight", ["thing"], { location: "p_s" }),
      makeObj("c2", "Bail bond paperwork", ["thing"], { location: "p_s" }),
      makeObj("c3", "Pack of Lucky Strikes", ["thing"], { location: "p_s" }),
      makeObj("c4", "Burner phone", ["thing"], { location: "p_s" }),
      makeObj("c5", "Roll of duct tape", ["thing"], { location: "p_s" }),
      makeObj("c6", "Coin", ["thing"], { location: "p_s" }),
      makeObj("c7", "Coin", ["thing"], { location: "p_s" }),
    ];

    const { u, sent } = makeSdk(viewer, room, [sleeper, ...items]);
    u.cmd.args = ["Sleeper"];
    await execLook(u);
    const out = sent[0];
    assertEquals(out.includes("Worn:"), false);
    assertEquals(out.includes("Wielded:"), false);
    assertStringIncludes(out, "Coin x2");
    assertStringIncludes(out, "\n            %ch%cw");
    assertLineWidths(out);
  },
);

Deno.test(
  "things, opaque containers, hidden chars/exits, and exits",
  OPTS,
  async () => {
    const room = makeObj("room_1", "Hall", ["room"]);
    const viewer = makeObj("p_v", "Viewer", ["player", "connected"]);
    const bag = makeObj("t_bag", "Duffel bag", ["thing"], {
      desc: "Black nylon.",
    });
    const c1 = makeObj("t_1", "Handcuffs", ["thing"], { location: "t_bag" });
    const c2 = makeObj("t_2", "Box of shells", ["thing"], {
      location: "t_bag",
    });
    const stowedPlayer = makeObj("p_in", "Stowaway", ["player"], {
      location: "t_bag",
    });
    const stowedExit = makeObj("e_in", "Hatch", ["exit"], {
      location: "t_bag",
    });

    const lockedBox = makeObj("t_box", "Locked Box", ["thing", "opaque"], {
      desc: "Steel.",
    });
    const secret = makeObj("t_sec", "Ruby", ["thing"], { location: "t_box" });
    const emptyThing = makeObj("t_emp", "Sign", ["thing"], {
      desc: "Chalkboard.",
      attrs: [{ name: "VIEW_BACK", value: "Blank." }],
    });
    const exit = makeObj("e_1", "Galerie Okafor", ["exit"], {
      desc: "Tall glass doors.",
    });

    const all = [
      bag,
      c1,
      c2,
      stowedPlayer,
      stowedExit,
      lockedBox,
      secret,
      emptyThing,
      exit,
    ];
    const { u, sent } = makeSdk(viewer, room, all);

    u.cmd.args = ["Duffel"];
    await execLook(u);
    assertStringIncludes(
      sent[0],
      "  %crContents: %cn%ch%cwHandcuffs, Box of shells%cn",
    );
    assertEquals(sent[0].includes("Stowaway"), false);
    assertEquals(sent[0].includes("Hatch"), false);

    sent.length = 0;
    u.cmd.args = ["Locked Box"];
    await execLook(u);
    assertEquals(sent[0].includes("Contents:"), false);

    // Owner sees inside opaque thing
    const { u: uOwn, sent: sentOwn } = makeSdk(viewer, room, all, {
      canEditIds: ["t_box"],
    });
    uOwn.cmd.args = ["Locked Box"];
    await execLook(uOwn);
    assertStringIncludes(sentOwn[0], "Contents:");
    assertStringIncludes(sentOwn[0], "Ruby");

    sent.length = 0;
    u.cmd.args = ["Sign"];
    await execLook(u);
    assertEquals(sent[0].includes("Contents:"), false);
    assertStringIncludes(sent[0], "+views");

    sent.length = 0;
    u.cmd.args = ["Galerie"];
    await execLook(u);
    assertStringIncludes(sent[0], "Tall glass doors.");
    assertEquals(sent[0].includes("Contents:"), false);
    assertEquals(sent[0].includes("+views"), false);
  },
);

Deno.test(
  "no description, dark targets, remote targets, ODESC, and hooks",
  OPTS,
  async () => {
    const room = makeObj("room_1", "Hall", ["room"]);
    const viewer = makeObj("p_v", "Viewer", ["player", "connected"]);
    const theo = makeObj("p_t", "Theo Lark", ["player", "connected"]);
    const shadow = makeObj("p_d", "Shadow", ["player", "connected", "dark"]);
    const away = makeObj("p_far", "Faraway", ["player", "connected"], {
      location: "room_2",
    });

    const { u, sent, broadcasts } = makeSdk(
      viewer,
      room,
      [theo, shadow, away],
      { odesc: "glances at Theo." },
    );

    let hookCalled = false;
    const onLook = (bag: { text: string }) => {
      hookCalled = true;
      assertStringIncludes(bag.text, "Theo Lark");
    };
    gameHooks.on("look:text" as never, onLook as never);

    u.cmd.args = ["Theo"];
    await execLook(u);
    gameHooks.off("look:text" as never, onLook as never);

    assertStringIncludes(sent[0], "  %ch%cxNo description set.%cn");
    assertEquals(hookCalled, true);
    assertEquals(broadcasts, ["Viewer glances at Theo."]);

    sent.length = 0;
    u.cmd.args = ["Shadow"];
    await execLook(u);
    assertEquals(sent[0], "I can't find that here.");

    sent.length = 0;
    u.cmd.args = ["Faraway"];
    await execLook(u);
    assertEquals(sent[0], "I can't find that here.");

    // Staff sees dark target
    const staff = makeObj("p_st", "Admin", ["player", "connected", "admin"]);
    const { u: uStaff, sent: sentStaff } = makeSdk(staff, room, [shadow]);
    uStaff.cmd.args = ["Shadow"];
    await execLook(uStaff);
    assertStringIncludes(sentStaff[0], "%chShadow%cn");
  },
);

Deno.test(
  "registerGearResolver overrides default and unregister restores it",
  OPTS,
  async () => {
    const room = makeObj("room_1", "Hall", ["room"]);
    const viewer = makeObj("p_v", "Viewer", ["player", "connected"]);
    const item = makeObj("i_x", "Relic", ["thing"], {
      location: "p_v",
      worn: true,
    });
    const { u, sent } = makeSdk(viewer, room, [item]);

    const custom: GearResolver = (_u, _a, _t, items) => ({
      worn: [],
      wielded: items,
    });
    registerGearResolver(custom);
    try {
      u.cmd.args = ["me"];
      await execLook(u);
      assertStringIncludes(sent[0], "%crWielded: %cn%ch%cwRelic%cn");
    } finally {
      unregisterGearResolver(custom);
    }

    sent.length = 0;
    u.cmd.args = ["me"];
    await execLook(u);
    assertStringIncludes(sent[0], "%crWorn: %cn%ch%cwRelic%cn");
  },
);

Deno.test(
  "room look unchanged without views, and shows views hint when set",
  OPTS,
  async () => {
    const room = makeObj("room_1", "Main Hall", ["room"], {
      desc: "Marble floors.",
    });
    const viewer = makeObj("p_v", "Viewer", ["player", "connected"]);
    const { u, sent } = makeSdk(viewer, room, []);

    await execLook(u);
    assertStringIncludes(sent[0], "Marble floors.");
    assertEquals(sent[0].includes("+views"), false);

    (room.state.attributes as Array<{ name: string; value: string }>).push({
      name: "VIEW_FLOOR",
      value: "Polished marble.",
    });
    sent.length = 0;
    await execLook(u);
    assertStringIncludes(sent[0], "+views");
    assertLineWidths(sent[0]);
  },
);
