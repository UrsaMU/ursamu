/**
 * TDD security audit exploit tests for @ursamu/dnd-plugin.
 */
import { assert, assertEquals } from "@std/assert";
import { cmds, dbojs, type IDBObj, type IUrsamuSDK } from "@ursamu/mush";
import "../src/commands/sheet.ts";
import "../src/commands/money-xp-cmd.ts";
import "../src/commands/health.ts";
import { setChargenTrait, startChargen } from "../src/chargen/http.ts";
import { defaultSheet } from "../src/stats/dnd_sheet.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

function makePlayer(
  id: string,
  flags: string[] = ["player", "connected"],
): IDBObj {
  const sheet = defaultSheet();
  sheet.hp = { max: 20, current: 5, temp: 0 };
  sheet.gold = 10;
  sheet.money = { cp: 0, sp: 0, ep: 0, gp: 10, pp: 0 };
  return {
    id,
    name: "Mortal",
    flags: new Set(flags),
    location: "r1",
    contents: [],
    state: { dnd: sheet },
  };
}

function mockSdk(actor: IDBObj) {
  const msgs: string[] = [];
  const u = {
    me: actor,
    here: { id: "r1", broadcast: () => {} },
    db: {
      search: (q: { id?: string }) =>
        Promise.resolve(q.id === actor.id ? [actor] : []),
      modify: (_id: string, _op: string, patch: Record<string, unknown>) => {
        if (patch["data.dnd"] && actor.state) {
          actor.state.dnd = patch["data.dnd"];
        }
        return Promise.resolve();
      },
    },
    canEdit: () => Promise.resolve(true), // players canEdit themselves
    send: (m: string) => {
      msgs.push(m);
    },
    util: {
      target: (_me: IDBObj, _name: string) => Promise.resolve(actor),
      displayName: (o: { name?: string }) => o.name ?? "?",
      stripSubs: (s: string) => s,
    },
    cmd: { name: "", original: "", args: [] as string[], switches: [] },
  } as unknown as IUrsamuSDK;
  return { u, msgs };
}

Deno.test(
  "HIGH: non-staff cannot self-elevate stats via +sheet/set",
  OPTS,
  async () => {
    const cmd = cmds.find((c) => c.name === "+sheet");
    assert(cmd, "+sheet registered");
    const actor = makePlayer("sec-pc-1");
    const { u, msgs } = mockSdk(actor);
    u.cmd.args = ["set", "level=20"];
    await cmd.exec(u);
    const sheet = actor.state!.dnd as ReturnType<typeof defaultSheet>;
    assertEquals(sheet.level, 1);
    assert(msgs.some((m) => /denied|staff/i.test(m)));
  },
);

Deno.test(
  "HIGH: non-staff cannot mint gold via +money/add",
  OPTS,
  async () => {
    const cmd = cmds.find((c) => c.name === "+money");
    assert(cmd, "+money registered");
    const actor = makePlayer("sec-pc-2");
    const { u, msgs } = mockSdk(actor);
    u.cmd.args = ["add", "999999gp"];
    await cmd.exec(u);
    const sheet = actor.state!.dnd as ReturnType<typeof defaultSheet>;
    assertEquals(sheet.money.gp, 10);
    assert(msgs.some((m) => /denied|staff/i.test(m)));
  },
);

Deno.test(
  "HIGH: non-staff cannot self-heal or grant temp HP via +hp",
  OPTS,
  async () => {
    const cmd = cmds.find((c) => c.name === "+hp");
    assert(cmd, "+hp registered");
    const actor = makePlayer("sec-pc-3");
    const { u, msgs } = mockSdk(actor);
    u.cmd.args = ["heal", "15"];
    await cmd.exec(u);
    const sheet = actor.state!.dnd as ReturnType<typeof defaultSheet>;
    assertEquals(sheet.hp.current, 5);
    assert(msgs.some((m) => /denied|staff/i.test(m)));
  },
);

Deno.test(
  "MED: chargen/set rejects unknown skill, feat, and spell slugs",
  OPTS,
  async () => {
    const id = "sec-cg-1";
    await dbojs.create({
      id,
      name: "CgSec",
      flags: "player",
      data: {},
    } as never);
    try {
      await startChargen(id, { reset: true });
      const badSkill = await setChargenTrait(id, {
        trait: "skill",
        value: "evil_hack",
      });
      assertEquals(badSkill.status, 400);

      const badFeat = await setChargenTrait(id, {
        trait: "feat",
        value: "fake_godmode_feat",
      });
      assertEquals(badFeat.status, 400);

      const badSpell = await setChargenTrait(id, {
        trait: "spell",
        value: "nonexistent_nuke",
      });
      assertEquals(badSpell.status, 400);
    } finally {
      await dbojs.delete({ id });
    }
  },
);

Deno.test(
  "MED: saveCg persists when userId has # prefix but DB id is bare",
  OPTS,
  async () => {
    const id = "sec-cg-2";
    await dbojs.create({
      id,
      name: "CgHash",
      flags: "player",
      data: {},
    } as never);
    try {
      const startRes = await startChargen(`#${id}`, { reset: true });
      assertEquals(startRes.status, 200);
      const setRes = await setChargenTrait(`#${id}`, {
        trait: "class",
        value: "Wizard",
      });
      assertEquals(setRes.status, 200);
      const row = await dbojs.queryOne({ id }) as {
        data?: { dnd_cg?: { class?: string } };
      } | null;
      assertEquals(row?.data?.dnd_cg?.class, "Wizard");
    } finally {
      await dbojs.delete({ id });
    }
  },
);
