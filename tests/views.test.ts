import { assertEquals, assertStringIncludes } from "@std/assert";
import type { IDBObj, IUrsamuSDK } from "@ursamu/mush";
import {
  execView,
  execViewsList,
  hasViews,
  loadDefaultCommands,
  viewsAvailableLine,
} from "@ursamu/mush";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

function stripColors(s: string): string {
  return s.replace(/%c[a-zA-Z]/g, "");
}

function assertLineWidths(output: string): void {
  for (const line of output.split("\n")) {
    const vis = stripColors(line);
    if (vis.length > 78) {
      throw new Error(`Line exceeds 78 cols (${vis.length}): ${vis}`);
    }
  }
}

interface MockOpts {
  actorFlags?: string[];
  roomFlags?: string[];
  canEditRoom?: boolean;
  clientType?: string;
  targets?: IDBObj[];
}

function makeSdk(opts: MockOpts = {}) {
  const store = new Map<string, IDBObj>();
  const room: IDBObj = {
    id: "room_1",
    name: "Portland Art Museum: Main Hall",
    flags: new Set(opts.roomFlags ?? ["room"]),
    location: "0",
    state: { name: "Portland Art Museum: Main Hall", attributes: [] },
    contents: [],
  };
  const actor: IDBObj = {
    id: "player_1",
    name: "Theo Vance",
    flags: new Set(opts.actorFlags ?? ["player", "connected"]),
    location: "room_1",
    state: { name: "Theo Vance", attributes: [] },
    contents: [],
  };
  store.set(room.id, room);
  store.set(actor.id, actor);
  for (const t of opts.targets ?? []) {
    store.set(t.id, t);
  }

  const sent: string[] = [];
  const layouts: unknown[] = [];

  const u = {
    me: actor,
    here: room,
    clientType: opts.clientType ?? "telnet",
    cmd: { name: "+views", args: [""], switches: [] },
    send: (msg: string) => {
      sent.push(msg);
    },
    ui: {
      panel: (o: unknown) => o,
      layout: (o: unknown) => {
        layouts.push(o);
      },
    },
    canEdit: (_a: IDBObj, t: IDBObj) => {
      if (t.id === actor.id) return Promise.resolve(true);
      if (t.id === room.id) return Promise.resolve(opts.canEditRoom ?? false);
      return Promise.resolve(false);
    },
    attr: {
      get: (id: string, name: string) => {
        const obj = store.get(id);
        const attrs =
          (obj?.state.attributes as Array<{ name: string; value: string }>) ??
            [];
        const hit = attrs.find(
          (a) => a.name.toUpperCase() === name.toUpperCase(),
        );
        return Promise.resolve(hit?.value ?? null);
      },
      set: (id: string, name: string, value: string) => {
        const obj = store.get(id);
        if (!obj) return Promise.resolve();
        const attrs =
          (obj.state.attributes as Array<{ name: string; value: string }>) ??
            [];
        const key = name.toUpperCase();
        const idx = attrs.findIndex((a) => a.name.toUpperCase() === key);
        const entry = { name: key, value, setter: actor.id };
        if (idx >= 0) attrs[idx] = entry;
        else attrs.push(entry);
        obj.state.attributes = attrs;
        return Promise.resolve();
      },
      clear: (id: string, name: string) => {
        const obj = store.get(id);
        if (!obj) return Promise.resolve(false);
        const attrs =
          (obj.state.attributes as Array<{ name: string; value: string }>) ??
            [];
        const key = name.toUpperCase();
        const next = attrs.filter((a) => a.name.toUpperCase() !== key);
        if (next.length === attrs.length) return Promise.resolve(false);
        obj.state.attributes = next;
        return Promise.resolve(true);
      },
    },
    db: {
      modify: (id: string, _op: string, patch: Record<string, unknown>) => {
        const obj = store.get(id);
        if (obj && patch["data.viewNames"]) {
          obj.state.viewNames = patch["data.viewNames"];
        }
        return Promise.resolve();
      },
    },
    util: {
      displayName: (o: IDBObj) =>
        String(o.state?.name || o.name || "Unknown"),
      target: (_a: IDBObj, raw: string) => {
        const q = raw.trim().toLowerCase();
        for (const obj of store.values()) {
          const n = String(obj.state?.name || obj.name || "").toLowerCase();
          if (n === q || n.startsWith(q)) return Promise.resolve(obj);
        }
        return Promise.resolve(undefined);
      },
    },
  } as unknown as IUrsamuSDK;

  return { u, actor, room, sent, layouts, store };
}

Deno.test(
  "+views with no views says There are no views here.",
  OPTS,
  async () => {
  await loadDefaultCommands();
  const { u, sent } = makeSdk();
  await execViewsList(u);
  assertEquals(sent, ["There are no views here."]);
});

Deno.test(
  "set, list, read and clear a room view as owner",
  OPTS,
  async () => {
  const { u, sent } = makeSdk({ canEditRoom: true });

  u.cmd = {
    name: "+view",
    args: ["set", "here/Rothko Room=Four dark canvases.%r%rBench."],
    switches: ["set"],
  };
  await execView(u);
  assertEquals(sent[0], "%cgView set:%cn Rothko Room");

  sent.length = 0;
  u.cmd = { name: "+views", args: [""], switches: [] };
  await execViewsList(u);
  assertStringIncludes(sent[0], "Views: Portland Art Museum: Main Hall");
  assertStringIncludes(sent[0], "%ch%cwRothko Room%cn");
  assertStringIncludes(sent[0], "Type '+view <name>' to read one.");
  assertLineWidths(sent[0]);

  sent.length = 0;
  u.cmd = { name: "+view", args: ["", "rothko"], switches: [] };
  await execView(u);
  assertStringIncludes(sent[0], "%chRothko Room%cn");
  assertStringIncludes(sent[0], "  Four dark canvases.\n\n  Bench.");
  assertLineWidths(sent[0]);

  sent.length = 0;
  u.cmd = {
    name: "+view",
    args: ["clear", "here/Rothko Room"],
    switches: [],
  };
  await execView(u);
  assertEquals(sent[0], "%cgView removed:%cn Rothko Room");

  sent.length = 0;
  u.cmd = { name: "+views", args: [""], switches: [] };
  await execViewsList(u);
  assertEquals(sent[0], "There are no views here.");
});

Deno.test(
  "non-owner gets permission error for here; me works",
  OPTS,
  async () => {
  const { u, sent } = makeSdk({ canEditRoom: false });

  u.cmd = { name: "+view", args: ["set", "here/Wall=Paint."], switches: [] };
  await execView(u);
  assertEquals(sent[0], "You can't set views here.");

  sent.length = 0;
  u.cmd = { name: "+view", args: ["set", "me/Tattoo=Ink."], switches: [] };
  await execView(u);
  assertEquals(sent[0], "%cgView set:%cn Tattoo");
});

Deno.test("prefix matching and exact match beats prefix", OPTS, async () => {
  const { u, sent } = makeSdk({ canEditRoom: true });

  u.cmd = {
    name: "+view",
    args: ["set", "here/Red Painting=First red."],
    switches: [],
  };
  await execView(u);
  u.cmd = {
    name: "+view",
    args: ["set", "here/Red=Exact red."],
    switches: [],
  };
  await execView(u);

  sent.length = 0;
  u.cmd = { name: "+view", args: ["", "red"], switches: [] };
  await execView(u);
  assertStringIncludes(sent[0], "  Exact red.");

  sent.length = 0;
  u.cmd = { name: "+view", args: ["", "red p"], switches: [] };
  await execView(u);
  assertStringIncludes(sent[0], "  First red.");
});

Deno.test("character views and unknown view errors", OPTS, async () => {
  const delphine: IDBObj = {
    id: "player_2",
    name: "Delphine Okafor",
    flags: new Set(["player", "connected"]),
    location: "room_1",
    state: {
      name: "Delphine Okafor",
      attributes: [
        { name: "VIEW_TATTOO", value: "Black script.", setter: "player_2" },
      ],
    },
    contents: [],
  };
  const { u, sent } = makeSdk({ targets: [delphine] });

  u.cmd = { name: "+views", args: ["Delphine"], switches: [] };
  await execViewsList(u);
  assertStringIncludes(sent[0], "Views: Delphine Okafor");
  assertStringIncludes(sent[0], "Type '+view Delphine/<name>' to read one.");
  assertLineWidths(sent[0]);

  sent.length = 0;
  u.cmd = { name: "+view", args: ["", "Delphine/tat"], switches: [] };
  await execView(u);
  assertStringIncludes(sent[0], "Delphine Okafor: Tattoo");
  assertLineWidths(sent[0]);

  sent.length = 0;
  u.cmd = { name: "+view", args: ["", "window"], switches: [] };
  await execView(u);
  assertEquals(
    sent[0],
    "There's no view called 'window' here. Type '+views' to see them.",
  );

  sent.length = 0;
  u.cmd = { name: "+view", args: ["", "Delphine/scar"], switches: [] };
  await execView(u);
  assertEquals(
    sent[0],
    "Delphine has no view called 'scar'. Type '+views Delphine' to see them.",
  );
});

Deno.test(
  "capitalization preserved and hand-set VIEW_ fallback",
  OPTS,
  async () => {
  const { u, room, sent } = makeSdk({ canEditRoom: true });

  u.cmd = {
    name: "+view",
    args: ["set", "here/Prince's Alcove=Velvet rope."],
    switches: [],
  };
  await execView(u);

  const attrs = room.state.attributes as Array<
    { name: string; value: string }
  >;
  attrs.push({ name: "VIEW_TATTOO", value: "Hand-set.", setter: "p1" });

  sent.length = 0;
  u.cmd = { name: "+views", args: [""], switches: [] };
  await execViewsList(u);
  assertStringIncludes(sent[0], "Prince's Alcove");
  assertStringIncludes(sent[0], "Tattoo");
  assertLineWidths(sent[0]);
});

Deno.test(
  "%r paragraphs, preview collapse, truncation, length limit",
  OPTS,
  async () => {
  const { u, sent } = makeSdk({ canEditRoom: true });
  const longName = "Very Long View Name Over 25c";
  const longText = "Word ".repeat(20) + "%rNext paragraph here.";

  u.cmd = {
    name: "+view",
    args: ["set", `here/${longName}=${longText}`],
    switches: [],
  };
  await execView(u);

  sent.length = 0;
  u.cmd = { name: "+views", args: [""], switches: [] };
  await execViewsList(u);
  assertStringIncludes(sent[0], "Very Long View Name Ov...");
  assertStringIncludes(sent[0], "...");
  assertLineWidths(sent[0]);

  sent.length = 0;
  u.cmd = { name: "+view", args: ["", "Very"], switches: [] };
  await execView(u);
  assertStringIncludes(sent[0], "\n\n  Next paragraph here.");
  assertLineWidths(sent[0]);

  sent.length = 0;
  const tooLong = "a".repeat(2001);
  u.cmd = { name: "+view", args: ["set", `me/Big=${tooLong}`], switches: [] };
  await execView(u);
  assertEquals(
    sent[0],
    "Views can be up to 2000 characters (yours is 2001).",
  );

  sent.length = 0;
  const exactMax = "a".repeat(2000);
  u.cmd = {
    name: "+view",
    args: ["set", `me/Big=${exactMax}`],
    switches: [],
  };
  await execView(u);
  assertEquals(sent[0], "%cgView set:%cn Big");
});

Deno.test("dark targets behave as absent for non-staff", OPTS, async () => {
  const darkChar: IDBObj = {
    id: "player_dark",
    name: "Shadow",
    flags: new Set(["player", "connected", "dark"]),
    location: "room_1",
    state: {
      name: "Shadow",
      attributes: [{ name: "VIEW_CLOAK", value: "Dark wool.", setter: "x" }],
    },
    contents: [],
  };
  const { u, sent } = makeSdk({
    targets: [darkChar],
    roomFlags: ["room", "dark"],
  });

  u.cmd = { name: "+views", args: ["Shadow"], switches: [] };
  await execViewsList(u);
  assertEquals(sent[0], "I can't find that here.");

  sent.length = 0;
  u.cmd = { name: "+views", args: [""], switches: [] };
  await execViewsList(u);
  assertEquals(sent[0], "I can't find that here.");
});

Deno.test("hasViews and viewsAvailableLine helpers", OPTS, () => {
  const empty: IDBObj = {
    id: "o1",
    flags: new Set(["player"]),
    state: { attributes: [{ name: "DESC", value: "Hi" }] },
    contents: [],
  };
  const withView: IDBObj = {
    id: "o2",
    flags: new Set(["player"]),
    state: { attributes: [{ name: "VIEW_EYES", value: "Blue" }] },
    contents: [],
  };
  assertEquals(hasViews(empty), false);
  assertEquals(hasViews(withView), true);
  assertEquals(stripColors(viewsAvailableLine(78)).length <= 78, true);
  assertStringIncludes(
    stripColors(viewsAvailableLine(78)),
    "<< +views available >>",
  );
});

Deno.test("web UI layout output", OPTS, async () => {
  const { u, layouts } = makeSdk({ canEditRoom: true, clientType: "web" });
  u.cmd = {
    name: "+view",
    args: ["set", "here/Window=Rainy street."],
    switches: [],
  };
  await execView(u);

  u.cmd = { name: "+views", args: [""], switches: [] };
  await execViewsList(u);
  assertEquals(layouts.length, 1);

  u.cmd = { name: "+view", args: ["", "Window"], switches: [] };
  await execView(u);
  assertEquals(layouts.length, 2);
});
