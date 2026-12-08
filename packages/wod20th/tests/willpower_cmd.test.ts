// tests/willpower_cmd.test.ts -- +willpower pool command exec paths.
import { assert, assertEquals, assertMatch } from "@std/assert";
import { cmds } from "@ursamu/ursamu";
import type { IDBObj, IUrsamuSDK } from "@ursamu/ursamu";

import "../splats/mortal/index.ts";
import "../commands/pool.ts";

import { createChar, findByPlayer, saveChar, setStatus } from "../db/charDb.ts";
import type { IWoDChar } from "../core/types.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

function getExec(name: string): (u: IUrsamuSDK) => Promise<void> {
  const c = cmds.find((x) => x.name === name);
  if (!c) throw new Error(`command ${name} not registered`);
  return c.exec as (u: IUrsamuSDK) => Promise<void>;
}

function mockU(opts: {
  playerId: string;
  name?: string;
  args?: string[];
  staff?: boolean;
  target?: IDBObj | null;
}) {
  const sent: string[] = [];
  const flags = new Set(["player", "connected"]);
  if (opts.staff) {
    flags.add("admin");
  }
  const me: IDBObj = {
    id: opts.playerId,
    name: opts.name ?? opts.playerId,
    flags,
    state: {},
    location: "room-1",
    contents: [],
  };
  return Object.assign({
    me,
    here: {
      id: "room-1",
      name: "Room",
      flags: new Set(["room"]),
      state: {},
      location: "",
      contents: [],
    },
    cmd: {
      name: "+willpower",
      original: "",
      args: opts.args ?? ["willpower", "", ""],
      switches: [],
    },
    send: (m: string) => sent.push(m),
    broadcast: () => {},
    canEdit: async () => true,
    db: {
      modify: async () => {},
      search: async () => [],
      create: async () => ({}),
      destroy: async () => {},
    },
    util: {
      target: async () => opts.target ?? null,
      displayName: (o: IDBObj) => o.name ?? "Unknown",
      stripSubs: (s: string) =>
        s.replace(/%c[a-z]/gi, "").replace(/%[rntb]/gi, ""),
      center: (s: string) => s,
      ljust: (s: string, w: number) => s.padEnd(w),
      rjust: (s: string, w: number) => s.padStart(w),
    },
  } as unknown as IUrsamuSDK, { _sent: sent });
}

function sentText(u: IUrsamuSDK): string {
  return (u as unknown as { _sent: string[] })._sent.join("\n");
}

async function makeChar(
  playerId: string,
  patch: Partial<IWoDChar> = {},
): Promise<IWoDChar> {
  await createChar(playerId, "mortal");
  await setStatus((await findByPlayer(playerId))!.id, "approved");
  const fresh = (await findByPlayer(playerId))!;
  Object.assign(fresh, patch);
  await saveChar(fresh);
  return (await findByPlayer(playerId))!;
}

Deno.test(
  "default current equals permanent willpower on fresh char",
  OPTS,
  async () => {
    const id = "wp-fresh-1";
    const char = await makeChar(id);
    assertEquals(char.willpower, 3);
    assert(
      char.willpowerCurrent === undefined || char.willpowerCurrent === 3,
      `willpowerCurrent should be unset or 3, got ${char.willpowerCurrent}`,
    );

    const exec = getExec("+willpower");
    const u = mockU({ playerId: id, args: ["willpower", "", ""] });
    await exec(u);
    assertMatch(sentText(u), /Willpower:\s*3\/3/);
  },
);

Deno.test(
  "+willpower/spend 1 drains one; clamps message on overspend",
  OPTS,
  async () => {
    const id = "wp-spend-1";
    await makeChar(id, { willpower: 5, willpowerCurrent: 5 });
    const exec = getExec("+willpower");

    const u1 = mockU({ playerId: id, args: ["willpower", "spend", "1"] });
    await exec(u1);
    assertMatch(sentText(u1), /Spent 1 Willpower/i);
    let fresh = await findByPlayer(id);
    assertEquals(fresh?.willpowerCurrent, 4);

    // Drain to 0
    for (let i = 0; i < 4; i++) {
      await exec(mockU({ playerId: id, args: ["willpower", "spend", "1"] }));
    }
    fresh = await findByPlayer(id);
    assertEquals(fresh?.willpowerCurrent, 0);

    const uOver = mockU({ playerId: id, args: ["willpower", "spend", "1"] });
    await exec(uOver);
    assertMatch(sentText(uOver), /Insufficient Willpower/i);
    fresh = await findByPlayer(id);
    assertEquals(fresh?.willpowerCurrent, 0);
  },
);

Deno.test(
  "+willpower/regain 1 restores one; clamps at permanent",
  OPTS,
  async () => {
    const id = "wp-regain-1";
    await makeChar(id, { willpower: 5, willpowerCurrent: 3 });
    const exec = getExec("+willpower");

    const u1 = mockU({ playerId: id, args: ["willpower", "regain", "1"] });
    await exec(u1);
    let fresh = await findByPlayer(id);
    assertEquals(fresh?.willpowerCurrent, 4);

    await makeChar(id, { willpower: 5, willpowerCurrent: 5 });
    const uFull = mockU({ playerId: id, args: ["willpower", "regain", "1"] });
    await exec(uFull);
    assertMatch(sentText(uFull), /already full/i);
    fresh = await findByPlayer(id);
    assertEquals(fresh?.willpowerCurrent, 5);
  },
);

Deno.test(
  "staff +willpower/set sets permanent and logs statLog",
  OPTS,
  async () => {
    const staffId = "wp-staff-1";
    const targetId = "wp-target-1";
    await makeChar(targetId, { willpower: 3 });
    const targetObj: IDBObj = {
      id: targetId,
      name: "WpTarget",
      flags: new Set(["player", "connected"]),
      state: {},
      location: "room-1",
      contents: [],
    };

    const exec = getExec("+willpower");
    const u = mockU({
      playerId: staffId,
      staff: true,
      target: targetObj,
      args: ["willpower", "set", "7 WpTarget"],
    });
    await exec(u);

    const fresh = await findByPlayer(targetId);
    assertEquals(fresh?.willpower, 7);
    const log = fresh?.statLog ?? [];
    assert(
      log.some((e) => e.trait === "willpower" && e.new === 7),
      `expected willpower statLog entry, got ${JSON.stringify(log)}`,
    );
    assertMatch(sentText(u), /Stat set/i);
  },
);

Deno.test("non-staff +willpower/set denied", OPTS, async () => {
  const id = "wp-nonstaff-1";
  const targetId = "wp-nonstaff-tgt";
  await makeChar(targetId, { willpower: 3 });
  const targetObj: IDBObj = {
    id: targetId,
    name: "WpVictim",
    flags: new Set(["player", "connected"]),
    state: {},
    location: "room-1",
    contents: [],
  };

  const exec = getExec("+willpower");
  const u = mockU({
    playerId: id,
    staff: false,
    target: targetObj,
    args: ["willpower", "set", "9 WpVictim"],
  });
  await exec(u);
  assertMatch(sentText(u), /Permission denied/i);
  const fresh = await findByPlayer(targetId);
  assertEquals(fresh?.willpower, 3);
});
