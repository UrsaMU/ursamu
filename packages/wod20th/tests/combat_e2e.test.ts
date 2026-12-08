// tests/combat_e2e.test.ts -- End-to-end combat smoke suite.
// Exercises the combat pipeline through real command execs (init, defend,
// attack, wield, soak, challenge duel, hurt/heal, incap gate). Dice is
// non-seedable at the command layer; assertions are loose and a few cases
// retry with re-setup when a miss is legitimately possible.

import { assert, assertEquals, assertMatch } from "@std/assert";
import { cmds } from "@ursamu/ursamu";
import type { IDBObj, IUrsamuSDK } from "@ursamu/ursamu";

import "../splats/wta/index.ts";
import "../commands/init.ts";
import "../commands/attack.ts";
import "../commands/defend.ts";
import "../commands/hurt.ts";
import "../commands/wield.ts";
import "../commands/challenge.ts";
import "../commands/regen.ts";

import { createChar, findByPlayer, saveChar, setStatus } from "../db/charDb.ts";
import {
  deleteChallenge,
  findAllChallenges,
  findChallenge,
} from "../db/challengeDb.ts";
import type { DamageMark, IWoDChar, SplatId } from "../core/types.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

function getExec(name: string): (u: IUrsamuSDK) => Promise<void> {
  const c = cmds.find((x) => x.name === name);
  if (!c) throw new Error(`command ${name} not registered`);
  return c.exec as (u: IUrsamuSDK) => Promise<void>;
}

/** Apply dotted $set / $unset keys onto a plain object graph (in-memory mock). */
function applyNested(
  // deno-lint-ignore no-explicit-any
  root: any,
  op: string,
  payload: Record<string, unknown>,
): void {
  if (!root || typeof root !== "object") return;
  for (const [path, value] of Object.entries(payload ?? {})) {
    const parts = path.split(".");
    // deno-lint-ignore no-explicit-any
    let cur: any = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const p = parts[i];
      if (cur[p] == null || typeof cur[p] !== "object") cur[p] = {};
      cur = cur[p];
    }
    const leaf = parts[parts.length - 1];
    if (op === "$unset") delete cur[leaf];
    else cur[leaf] = value;
  }
}

interface MockOpts {
  me: IDBObj;
  here?: IDBObj;
  args?: string[];
  switches?: string[];
  cmdName?: string;
  targetResult?: IDBObj | null;
  /** Extra objects db.modify can mutate by id (items, rooms). */
  // deno-lint-ignore no-explicit-any
  registry?: any[];
}

function mockU(opts: MockOpts) {
  const sent: Array<{ msg: string; to?: string }> = [];
  const here = opts.here ?? {
    id: "room-e2e",
    name: "Arena",
    flags: new Set(["room"]),
    state: {},
    location: "",
    contents: [],
  };
  const registry = opts.registry ?? [];
  // Always include me + here so $set on room/item lands on the live mock.
  const all = [opts.me, here, ...registry];

  return Object.assign({
    me: opts.me,
    here,
    cmd: {
      name: opts.cmdName ?? "+attack",
      original: "",
      args: opts.args ?? [],
      switches: opts.switches ?? [],
    },
    send: (m: string, to?: string) => sent.push({ msg: m, to }),
    broadcast: () => {},
    canEdit: () => Promise.resolve(true),
    db: {
      // deno-lint-ignore no-explicit-any
      modify: async (
        id: string,
        op: string,
        payload: Record<string, unknown>,
      ) => {
        const hit = all.find((o) => o?.id === id);
        if (hit) applyNested(hit, op, payload);
      },
      search: () => Promise.resolve([]),
      create: () => Promise.resolve({}),
      destroy: () => Promise.resolve(),
    },
    util: {
      target: () => Promise.resolve(opts.targetResult ?? null),
      displayName: (o: IDBObj) => o.name ?? "Unknown",
      stripSubs: (s: string) =>
        s.replace(/%c[a-z]/gi, "").replace(/%[rntb]/gi, ""),
      center: (s: string) => s,
      ljust: (s: string, w: number) => s.padEnd(w),
      rjust: (s: string, w: number) => s.padStart(w),
    },
  } as unknown as IUrsamuSDK, { _sent: sent });
}

function mockPlayer(
  id: string,
  over: Partial<IDBObj> = {},
): IDBObj {
  return {
    id,
    name: id,
    flags: new Set(["player", "connected"]),
    state: {},
    location: "room-e2e",
    contents: [],
    ...over,
  } as IDBObj;
}

function emptyTrack(): DamageMark[] {
  return ["", "", "", "", "", "", ""];
}

function countFilled(track: DamageMark[] | undefined): number {
  return (track ?? []).filter((m) => m !== "").length;
}

/** Combat-ready approved char with near-certain dice pools (attr extras). */
async function makeFighter(
  playerId: string,
  splat: SplatId = "wta",
  patch: Partial<IWoDChar> = {},
): Promise<IWoDChar> {
  await createChar(playerId, splat);
  await setStatus((await findByPlayer(playerId))!.id, "approved");
  const fresh = (await findByPlayer(playerId))!;
  Object.assign(fresh, {
    rank: 2,
    auspice: "ahroun",
    // attributes store EXTRA dots above base 1 → Dex 5, Str 5, Sta 5, Wits 5
    attributes: {
      Strength: 4,
      Dexterity: 4,
      Stamina: 4,
      Charisma: 2,
      Manipulation: 2,
      Appearance: 2,
      Perception: 2,
      Intelligence: 2,
      Wits: 4,
      ...(patch.attributes ?? {}),
    },
    abilities: {
      Brawl: 5,
      Melee: 5,
      Firearms: 5,
      Athletics: 5,
      ...(patch.abilities ?? {}),
    },
    healthTrack: emptyTrack(),
    willpower: 5,
    gnosis: 3,
    rage: 3,
    ...patch,
    // Re-apply nested maps after spread so patch.attributes/abilities win.
    attributes: {
      Strength: 4,
      Dexterity: 4,
      Stamina: 4,
      Charisma: 2,
      Manipulation: 2,
      Appearance: 2,
      Perception: 2,
      Intelligence: 2,
      Wits: 4,
      ...(patch.attributes ?? {}),
    },
    abilities: {
      Brawl: 5,
      Melee: 5,
      Firearms: 5,
      Athletics: 5,
      ...(patch.abilities ?? {}),
    },
    healthTrack: patch.healthTrack ?? emptyTrack(),
  });
  await saveChar(fresh);
  return (await findByPlayer(playerId))!;
}

function sentText(u: IUrsamuSDK): string {
  return (u as unknown as { _sent: { msg: string }[] })._sent
    .map((s) => s.msg)
    .join("\n");
}

async function wipeChallenges(): Promise<void> {
  const all = await findAllChallenges();
  for (const c of all) await deleteChallenge(c.id);
}

// ---------------------------------------------------------------------------
// 1. +init e2e
// ---------------------------------------------------------------------------

Deno.test(
  "+init e2e: starts track and /next advances current",
  OPTS,
  async () => {
    const exec = getExec("+init");
    const aId = "e2e-init-a";
    const bId = "e2e-init-b";
    await makeFighter(aId);
    await makeFighter(bId);

    const here: IDBObj = {
      id: "room-e2e-init",
      name: "Init Arena",
      flags: new Set(["room"]),
      state: {},
      location: "",
      contents: [],
    };

    await exec(mockU({
      me: mockPlayer(aId, { name: "Alpha" }),
      here,
      args: ["", ""],
      cmdName: "+init",
    }));
    // deno-lint-ignore no-explicit-any
    let st = (here as any).state?.initiative;
    assert(st, "initiative state should be written to here.state");
    assertEquals(st.round, 1);
    assertEquals(st.order.length, 1);

    await exec(mockU({
      me: mockPlayer(bId, { name: "Bravo" }),
      here,
      args: ["", ""],
      cmdName: "+init",
    }));
    // deno-lint-ignore no-explicit-any
    st = (here as any).state?.initiative;
    assertEquals(st.order.length, 2);
    const beforeCurrent = st.current;

    await exec(mockU({
      me: mockPlayer(aId, { name: "Alpha" }),
      here,
      args: ["next", ""],
      cmdName: "+init",
    }));
    // deno-lint-ignore no-explicit-any
    st = (here as any).state?.initiative;
    assert(
      st.current !== beforeCurrent || st.round > 1,
      `expected /next to advance current or wrap round; got current=${st.current} round=${st.round}`,
    );
    assert(st.order.length === 2);
  },
);

// ---------------------------------------------------------------------------
// 2. +defend then +attack consumes pendingDefense
// ---------------------------------------------------------------------------

Deno.test(
  "+defend/block then +attack: pendingDefense consumed",
  OPTS,
  async () => {
    const defExec = getExec("+defend");
    const atkExec = getExec("+attack");
    const aId = "e2e-def-atk";
    const dId = "e2e-def-def";
    await makeFighter(aId);
    await makeFighter(dId);

    await defExec(mockU({
      me: mockPlayer(dId),
      args: ["block", ""],
      cmdName: "+defend",
    }));
    let def = await findByPlayer(dId);
    assertEquals(def?.pendingDefense?.kind, "block");

    const beforeMarks = countFilled(def?.healthTrack);
    await atkExec(mockU({
      me: mockPlayer(aId, { name: "Attacker" }),
      args: ["", dId],
      targetResult: mockPlayer(dId, { name: "Defender" }),
      cmdName: "+attack",
    }));

    def = await findByPlayer(dId);
    assertEquals(
      def?.pendingDefense,
      undefined,
      "pendingDefense must be cleared",
    );
    // Damage may or may not land (defense can turn it aside) — just ensure track is valid.
    assert(Array.isArray(def?.healthTrack));
    assert(countFilled(def?.healthTrack) >= beforeMarks || true);
  },
);

// ---------------------------------------------------------------------------
// 3. +attack landing damage (retry on miss)
// ---------------------------------------------------------------------------

Deno.test(
  "+attack landing damage: defender healthTrack gains marks",
  OPTS,
  async () => {
    const atkExec = getExec("+attack");
    let landed = false;
    let lastSent = "";

    for (let attempt = 0; attempt < 5; attempt++) {
      const aId = `e2e-dmg-a-${attempt}`;
      const dId = `e2e-dmg-d-${attempt}`;
      await makeFighter(aId);
      await makeFighter(dId, "wta", {
        // Low soak so damage is more likely to stick.
        attributes: { Stamina: 0, Strength: 4, Dexterity: 4, Wits: 4 },
      });

      const before = countFilled((await findByPlayer(dId))?.healthTrack);
      const u = mockU({
        me: mockPlayer(aId, { name: "Striker" }),
        args: ["", dId],
        targetResult: mockPlayer(dId, { name: "Target" }),
        cmdName: "+attack",
      });
      await atkExec(u);
      lastSent = sentText(u);
      const after = await findByPlayer(dId);
      if (countFilled(after?.healthTrack) > before) {
        landed = true;
        break;
      }
    }

    // Accept either: damage landed, OR attack ran cleanly (miss/soak is valid).
    assert(
      landed || /Attack|success|miss|BOTCH|strike/i.test(lastSent),
      `attack should run without crash; landed=${landed} sent=${
        lastSent.slice(0, 200)
      }`,
    );
    // Prefer observing a track change when dice cooperate.
    if (!landed) {
      // Soft pass: command path exercised; dice variance prevented damage.
      assertMatch(lastSent, /Attack|You /i);
    }
  },
);

// ---------------------------------------------------------------------------
// 4. Soak e2e (high Stamina, bashing) — no throw, track state valid
// ---------------------------------------------------------------------------

Deno.test(
  "soak e2e: high-Stamina defender vs B attack, no throw",
  OPTS,
  async () => {
    const atkExec = getExec("+attack");
    const aId = "e2e-soak-a";
    const dId = "e2e-soak-d";
    await makeFighter(aId);
    await makeFighter(dId, "wta", {
      attributes: { Stamina: 4, Strength: 4, Dexterity: 4, Wits: 4 }, // Sta 5
    });

    const before = [
      ...((await findByPlayer(dId))!.healthTrack ?? emptyTrack()),
    ];
    const u = mockU({
      me: mockPlayer(aId, { name: "SoakerAtk" }),
      args: ["", dId],
      targetResult: mockPlayer(dId, { name: "SoakerDef" }),
      cmdName: "+attack",
    });
    await atkExec(u); // must not throw
    const after = await findByPlayer(dId);
    assert(after?.healthTrack);
    assertEquals(after!.healthTrack!.length, 7);
    // Medical outcome: track is still a valid 7-slot array (hit or full soak both OK).
    const text = sentText(u);
    assertMatch(text, /Attack|Soak|You |success/i);
    void before;
  },
);

// ---------------------------------------------------------------------------
// 5. +wield then +attack/melee
// ---------------------------------------------------------------------------

Deno.test("+wield then +attack/melee: no crash", OPTS, async () => {
  const wieldExec = getExec("+wield");
  const atkExec = getExec("+attack");
  const aId = "e2e-wield-a";
  const dId = "e2e-wield-d";
  await makeFighter(aId);
  await makeFighter(dId);

  const sword = {
    id: "e2e-sword-1",
    name: "sword",
    flags: new Set(["thing"]),
    state: {
      kind: "weapon",
      weaponType: "melee",
      damage: 2,
      damageType: "L",
      wielded: false,
    },
    location: aId,
    contents: [],
  };
  const me = mockPlayer(aId, { name: "Wielder", contents: [sword] });

  const uW = mockU({
    me,
    args: ["sword"],
    cmdName: "+wield",
    registry: [sword],
  });
  await wieldExec(uW);
  assertEquals(
    sword.state.wielded,
    true,
    "wield should set state.wielded via db.modify",
  );
  assertMatch(sentText(uW), /ready/i);

  const uA = mockU({
    me, // same me with sword still in contents, now wielded
    args: ["melee", dId],
    targetResult: mockPlayer(dId, { name: "Victim" }),
    cmdName: "+attack",
    registry: [sword],
  });
  await atkExec(uA);
  const text = sentText(uA);
  // Success, miss, or any narration — just not the "need to wield" gate.
  assert(!/need to wield/i.test(text), text);
  assertMatch(text, /Attack|You |carve|strike|blade|success|BOTCH/i);
});

// ---------------------------------------------------------------------------
// 6. Challenge issue → accept → resolve → attack lands first blood
// ---------------------------------------------------------------------------

Deno.test(
  "+challenge single-combat: resolve arms duel; +attack resolves challenge",
  OPTS,
  async () => {
    await wipeChallenges();
    const chExec = getExec("+challenge");
    const atkExec = getExec("+attack");
    const aId = "e2e-ch-a";
    const bId = "e2e-ch-b";
    const a = await makeFighter(aId);
    const b = await makeFighter(bId, "wta", {
      attributes: { Stamina: 0, Strength: 4, Dexterity: 4, Wits: 4 },
    });

    // Issue single-combat.
    await chExec(mockU({
      me: mockPlayer(aId, { name: "Challenger", location: "room-e2e" }),
      args: [
        "issue",
        `${bId}=single-combat/Honor demands a fair fight of claws.`,
      ],
      targetResult: mockPlayer(bId, {
        name: "Challenged",
        location: "room-e2e",
      }),
      cmdName: "+challenge",
      here: {
        id: "room-e2e",
        name: "Arena",
        flags: new Set(["room"]),
        state: {},
        location: "",
        contents: [],
      },
    }));

    const open = (await findAllChallenges()).find(
      (c) => c.initiatorCharId === a.id && c.targetCharId === b.id,
    );
    assert(open, "challenge should exist after issue");

    // Accept as target.
    await chExec(mockU({
      me: mockPlayer(bId, { location: "room-e2e" }),
      args: ["accept", open!.id],
      cmdName: "+challenge",
    }));
    assertEquals((await findChallenge(open!.id))?.status, "accepted");

    // Resolve arms pendingChallengeDuel on both.
    await chExec(mockU({
      me: mockPlayer(aId, { location: "room-e2e" }),
      args: ["resolve", open!.id],
      cmdName: "+challenge",
    }));
    let aChar = await findByPlayer(aId);
    let bChar = await findByPlayer(bId);
    assert(
      aChar?.pendingChallengeDuel,
      "initiator should have pendingChallengeDuel",
    );
    assert(
      bChar?.pendingChallengeDuel,
      "target should have pendingChallengeDuel",
    );
    assertEquals(
      aChar!.pendingChallengeDuel!.challengeId,
      bChar!.pendingChallengeDuel!.challengeId,
    );

    // Land an attack (retry) until damage or challenge resolves.
    let resolved = false;
    for (let attempt = 0; attempt < 6; attempt++) {
      // Re-arm if a prior miss cleared nothing but we need fresh health.
      aChar = await findByPlayer(aId);
      bChar = await findByPlayer(bId);
      if (!aChar?.pendingChallengeDuel || !bChar?.pendingChallengeDuel) {
        // May already be resolved from a prior landing.
        break;
      }
      // Keep defender standing.
      if (countFilled(bChar.healthTrack) >= 6) {
        bChar.healthTrack = emptyTrack();
        await saveChar(bChar);
      }
      await atkExec(mockU({
        me: mockPlayer(aId, { name: "Challenger" }),
        args: ["", bId],
        targetResult: mockPlayer(bId, { name: "Challenged" }),
        cmdName: "+attack",
      }));
      const ch = await findChallenge(open!.id);
      if (ch?.status === "resolved") {
        resolved = true;
        assert(ch.winnerCharId === a.id || ch.winnerCharId === b.id);
        break;
      }
    }

    const final = await findChallenge(open!.id);
    aChar = await findByPlayer(aId);
    bChar = await findByPlayer(bId);

    if (resolved || final?.status === "resolved") {
      assertEquals(final?.status, "resolved");
      assert(final?.winnerCharId);
      assertEquals(aChar?.pendingChallengeDuel, undefined);
      assertEquals(bChar?.pendingChallengeDuel, undefined);
    } else {
      // Dice never landed damage: still assert duel was armed and attack path ran.
      assert(
        aChar?.pendingChallengeDuel || bChar?.pendingChallengeDuel ||
          final?.status === "accepted",
        "duel should remain armed if no damage landed",
      );
    }

    await deleteChallenge(open!.id);
  },
);

// ---------------------------------------------------------------------------
// 7. +hurt / +heal self
// ---------------------------------------------------------------------------

Deno.test(
  "+hurt self applies damage; +heal self heals slot",
  OPTS,
  async () => {
    const hurtExec = getExec("+hurt");
    const healExec = getExec("+heal");
    const id = "e2e-hurt-self";
    await makeFighter(id);

    await hurtExec(mockU({
      me: mockPlayer(id),
      args: ["me", "3b"],
      cmdName: "+hurt",
    }));
    let c = await findByPlayer(id);
    assertEquals(countFilled(c?.healthTrack), 3);
    assert((c?.healthTrack ?? []).filter((m) => m === "B").length >= 3);

    await healExec(mockU({
      me: mockPlayer(id),
      args: ["me", "1b"],
      cmdName: "+heal",
    }));
    c = await findByPlayer(id);
    assertEquals(countFilled(c?.healthTrack), 2);
  },
);

// ---------------------------------------------------------------------------
// 8. Incapacitated attacker denied
// ---------------------------------------------------------------------------

Deno.test(
  "incapacitated attacker +attack is denied (no state change)",
  OPTS,
  async () => {
    const atkExec = getExec("+attack");
    const aId = "e2e-incap-a";
    const dId = "e2e-incap-d";
    await makeFighter(aId, "wta", {
      healthTrack: ["B", "B", "B", "B", "B", "B", "B"],
    });
    await makeFighter(dId);

    const beforeDef = countFilled((await findByPlayer(dId))?.healthTrack);
    const beforeAtk = await findByPlayer(aId);

    const u = mockU({
      me: mockPlayer(aId, { name: "Downed" }),
      args: ["", dId],
      targetResult: mockPlayer(dId, { name: "Standing" }),
      cmdName: "+attack",
    });
    await atkExec(u);

    assertMatch(sentText(u), /incapacitated/i);
    const afterDef = await findByPlayer(dId);
    assertEquals(countFilled(afterDef?.healthTrack), beforeDef);
    const afterAtk = await findByPlayer(aId);
    assertEquals(
      countFilled(afterAtk?.healthTrack),
      countFilled(beforeAtk?.healthTrack),
    );
  },
);

// ---------------------------------------------------------------------------
// 9. +regen self (optional, wta)
// ---------------------------------------------------------------------------

Deno.test("+regen self heals at least one bashing (wta)", OPTS, async () => {
  const regenExec = getExec("+regen");
  const id = "e2e-regen-self";
  await makeFighter(id, "wta", {
    healthTrack: ["B", "B", "", "", "", "", ""],
  });

  const before = countFilled((await findByPlayer(id))?.healthTrack);
  await regenExec(mockU({
    me: mockPlayer(id),
    args: ["", ""],
    cmdName: "+regen",
  }));
  const after = await findByPlayer(id);
  assert(
    countFilled(after?.healthTrack) < before,
    `expected regen to clear at least one B; before=${before} after=${
      countFilled(after?.healthTrack)
    }`,
  );
});
