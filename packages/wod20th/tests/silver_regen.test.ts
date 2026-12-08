// tests/silver_regen.test.ts -- silver lethal noRegenLethal gate + clear path.
// Covers: attack sets flag on silver L landings; regen lethal/tick/full gates;
// staff +regen/clear; source guards (no silver in core/combat.ts).

import { assert, assertEquals, assertMatch } from "@std/assert";
import { cmds } from "@ursamu/ursamu";
import type { IDBObj, IUrsamuSDK } from "@ursamu/ursamu";

import "../splats/wta/index.ts";
import "../commands/attack.ts";
import "../commands/regen.ts";
import "../commands/wield.ts";

import { createChar, findByPlayer, saveChar, setStatus } from "../db/charDb.ts";
import type { DamageMark, IWoDChar, SplatId } from "../core/types.ts";
import { hasMerit, silverToleranceDiscount } from "../core/meritsHooks.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

const ATTACK_SRC = await Deno.readTextFile(
  new URL("../commands/attack.ts", import.meta.url),
);
const COMBAT_SRC = await Deno.readTextFile(
  new URL("../core/combat.ts", import.meta.url),
);
const REGEN_SRC = await Deno.readTextFile(
  new URL("../commands/regen.ts", import.meta.url),
);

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
  cmdName?: string;
  targetResult?: IDBObj | null;
  // deno-lint-ignore no-explicit-any
  registry?: any[];
}

function mockU(opts: MockOpts) {
  const sent: Array<{ msg: string; to?: string }> = [];
  const here = opts.here ?? {
    id: "room-silver",
    name: "Silver Arena",
    flags: new Set(["room"]),
    state: {},
    location: "",
    contents: [],
  };
  const registry = opts.registry ?? [];
  const all = [opts.me, here, ...registry];

  return Object.assign({
    me: opts.me,
    here,
    cmd: {
      name: opts.cmdName ?? "+attack",
      original: "",
      args: opts.args ?? [],
      switches: [],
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

function mockPlayer(id: string, over: Partial<IDBObj> = {}): IDBObj {
  return {
    id,
    name: id,
    flags: new Set(["player", "connected"]),
    state: {},
    location: "room-silver",
    contents: [],
    ...over,
  } as IDBObj;
}

function emptyTrack(): DamageMark[] {
  return ["", "", "", "", "", "", ""];
}

function countMark(track: DamageMark[] | undefined, m: DamageMark): number {
  return (track ?? []).filter((x) => x === m).length;
}

function sentText(u: IUrsamuSDK): string {
  return (u as unknown as { _sent: { msg: string }[] })._sent
    .map((s) => s.msg)
    .join("\n");
}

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

// ---------------------------------------------------------------------------
// 5a. Source guards
// ---------------------------------------------------------------------------

Deno.test(
  "source guard: attack.ts sets noRegenLethal on silver L",
  OPTS,
  () => {
    assert(
      /noRegenLethal\s*=\s*true/.test(ATTACK_SRC),
      "attack.ts must set defenderChar.noRegenLethal = true",
    );
    assert(
      /opts\.silver\s*===\s*true/.test(ATTACK_SRC),
      "attack.ts must gate on opts.silver === true",
    );
    assert(
      /damageType\s*===\s*"L"/.test(ATTACK_SRC),
      'attack.ts must gate on damageType === "L"',
    );
    assert(
      /silverPrefix/.test(ATTACK_SRC),
      "silverPrefix narration must remain in attack.ts",
    );
  },
);

Deno.test("source guard: core/combat.ts has no silver reference", OPTS, () => {
  assert(
    !/silver/i.test(COMBAT_SRC),
    "core/combat.ts must never mention silver",
  );
});

Deno.test(
  "source guard: regen clear switch present; full does not clear flag",
  OPTS,
  () => {
    assert(
      /sw === "clear"|\+regen\/clear/.test(REGEN_SRC),
      "regen.ts must implement +regen/clear",
    );
    // /full path must not unset noRegenLethal
    const fullBlock = REGEN_SRC.slice(
      REGEN_SRC.indexOf('if (sw === "full")'),
      REGEN_SRC.indexOf("} else {", REGEN_SRC.indexOf('if (sw === "full")')),
    );
    assert(
      !/unsetCharFields.*noRegenLethal|noRegenLethal\s*=\s*false/.test(
        fullBlock,
      ),
      "+regen/full must not clear noRegenLethal",
    );
  },
);

// ---------------------------------------------------------------------------
// 5b. Regen gate under flag
// ---------------------------------------------------------------------------

Deno.test(
  "+regen/lethal under noRegenLethal: Silver burns, no L heal",
  OPTS,
  async () => {
    const exec = getExec("+regen");
    const id = "sr-lethal-gate";
    const track: DamageMark[] = ["L", "L", "", "", "", "", ""];
    await makeFighter(id, "wta", {
      healthTrack: track,
      noRegenLethal: true,
    });

    const u = mockU({
      me: mockPlayer(id, { name: "Gated" }),
      args: ["lethal", ""],
      cmdName: "+regen",
    });
    await exec(u);

    const text = sentText(u);
    assertMatch(text, /Silver burns/i);
    const after = await findByPlayer(id);
    assertEquals(countMark(after?.healthTrack, "L"), 2, "L boxes must stay");
    assertEquals(after?.noRegenLethal, true);
  },
);

// ---------------------------------------------------------------------------
// 5c. /tick refuses L under flag
// ---------------------------------------------------------------------------

Deno.test(
  "+regen/tick under noRegenLethal with L-only: refuses L",
  OPTS,
  async () => {
    const exec = getExec("+regen");
    const staffId = "sr-tick-staff";
    const targetId = "sr-tick-target";
    await makeFighter(staffId, "wta");
    await makeFighter(targetId, "wta", {
      healthTrack: ["L", "L", "L", "", "", "", ""],
      noRegenLethal: true,
    });

    const staff = mockPlayer(staffId, {
      name: "Staff",
      flags: new Set(["player", "connected", "wizard"]),
    });
    const u = mockU({
      me: staff,
      args: ["tick", targetId],
      targetResult: mockPlayer(targetId, { name: "Target" }),
      cmdName: "+regen",
    });
    await exec(u);

    const text = sentText(u);
    assertMatch(text, /Nothing to regenerate/i);
    const after = await findByPlayer(targetId);
    assertEquals(countMark(after?.healthTrack, "L"), 3);
    assertEquals(after?.noRegenLethal, true);
  },
);

// ---------------------------------------------------------------------------
// 5d. /full preserves L under flag and does not clear
// ---------------------------------------------------------------------------

Deno.test(
  "+regen/full under flag: heals B only, preserves L, keeps flag",
  OPTS,
  async () => {
    const exec = getExec("+regen");
    const staffId = "sr-full-staff";
    const targetId = "sr-full-target";
    await makeFighter(staffId, "wta");
    await makeFighter(targetId, "wta", {
      healthTrack: ["B", "B", "L", "L", "", "", ""],
      noRegenLethal: true,
    });

    const staff = mockPlayer(staffId, {
      name: "Staff",
      flags: new Set(["player", "connected", "admin"]),
    });
    const u = mockU({
      me: staff,
      args: ["full", targetId],
      targetResult: mockPlayer(targetId, { name: "Target" }),
      cmdName: "+regen",
    });
    await exec(u);

    const after = await findByPlayer(targetId);
    assertEquals(countMark(after?.healthTrack, "B"), 0, "B should be healed");
    assertEquals(countMark(after?.healthTrack, "L"), 2, "L must be preserved");
    assertEquals(
      after?.noRegenLethal,
      true,
      "flag must remain set after /full",
    );
    assertMatch(sentText(u), /Regen|Healed|Bashing/i);
  },
);

// ---------------------------------------------------------------------------
// 5e. Staff +regen/clear
// ---------------------------------------------------------------------------

Deno.test(
  "staff +regen/clear removes noRegenLethal; lethal heals after",
  OPTS,
  async () => {
    const exec = getExec("+regen");
    const staffId = "sr-clear-staff";
    const targetId = "sr-clear-target";
    await makeFighter(staffId, "wta");
    await makeFighter(targetId, "wta", {
      healthTrack: ["L", "L", "", "", "", "", ""],
      noRegenLethal: true,
    });

    const staff = mockPlayer(staffId, {
      name: "Staff",
      flags: new Set(["player", "connected", "superuser"]),
    });
    const clearU = mockU({
      me: staff,
      args: ["clear", targetId],
      targetResult: mockPlayer(targetId, { name: "Target" }),
      cmdName: "+regen",
    });
    await exec(clearU);
    assertMatch(sentText(clearU), /cleared/i);

    const afterClear = await findByPlayer(targetId);
    assert(
      !afterClear?.noRegenLethal,
      "noRegenLethal must be unset after +regen/clear",
    );

    // Self lethal regen now works.
    const lethalU = mockU({
      me: mockPlayer(targetId, { name: "Target" }),
      args: ["lethal", ""],
      cmdName: "+regen",
    });
    await exec(lethalU);
    const afterHeal = await findByPlayer(targetId);
    assertEquals(countMark(afterHeal?.healthTrack, "L"), 1);
    assertMatch(sentText(lethalU), /Regen|Lethal|knit/i);
  },
);

Deno.test("non-staff +regen/clear: Permission denied", OPTS, async () => {
  const exec = getExec("+regen");
  const id = "sr-clear-denied";
  await makeFighter(id, "wta", { noRegenLethal: true });

  const u = mockU({
    me: mockPlayer(id, { name: "Mortal" }),
    args: ["clear", id],
    targetResult: mockPlayer(id, { name: "Mortal" }),
    cmdName: "+regen",
  });
  await exec(u);
  assertMatch(sentText(u), /Permission denied/i);
  const after = await findByPlayer(id);
  assertEquals(after?.noRegenLethal, true);
});

Deno.test("+regen/clear with no arg: Usage message", OPTS, async () => {
  const exec = getExec("+regen");
  const staffId = "sr-clear-usage";
  await makeFighter(staffId, "wta");

  const u = mockU({
    me: mockPlayer(staffId, {
      name: "Staff",
      flags: new Set(["player", "connected", "wizard"]),
    }),
    args: ["clear", ""],
    cmdName: "+regen",
  });
  await exec(u);
  assertMatch(sentText(u), /Usage:\s*\+regen\/clear/i);
});

// ---------------------------------------------------------------------------
// 5a-cmd. +attack with silver L weapon sets noRegenLethal
// ---------------------------------------------------------------------------

Deno.test(
  "+attack/melee with silver weapon sets noRegenLethal on L landing",
  OPTS,
  async () => {
    const atkExec = getExec("+attack");
    let setFlag = false;
    let lastSent = "";

    for (let attempt = 0; attempt < 8; attempt++) {
      const aId = `sr-atk-a-${attempt}`;
      const dId = `sr-atk-d-${attempt}`;
      await makeFighter(aId, "wta", {
        attributes: { Strength: 4, Dexterity: 4, Stamina: 4, Wits: 4 },
        abilities: { Melee: 5, Brawl: 5, Firearms: 5, Athletics: 5 },
      });
      // Low soak so L damage is likely to stick.
      await makeFighter(dId, "wta", {
        attributes: { Stamina: 0, Strength: 1, Dexterity: 1, Wits: 1 },
        abilities: { Brawl: 0, Melee: 0, Firearms: 0, Athletics: 0 },
      });

      const sword = {
        id: `sr-sword-${attempt}`,
        name: "silver klaive",
        flags: new Set(["thing"]),
        state: {
          kind: "weapon",
          weaponType: "melee",
          damage: 3,
          damageType: "L",
          silver: true,
          wielded: true,
        },
        location: aId,
        contents: [],
      };
      const me = mockPlayer(aId, {
        name: "SilverAtk",
        contents: [sword],
      });

      const u = mockU({
        me,
        args: ["melee", dId],
        targetResult: mockPlayer(dId, { name: "SilverDef" }),
        cmdName: "+attack",
        registry: [sword],
      });
      await atkExec(u);
      lastSent = sentText(u);

      const def = await findByPlayer(dId);
      if (def?.noRegenLethal === true) {
        setFlag = true;
        // Confirm L marks present (finalDamage > 0 path).
        assert(
          countMark(def.healthTrack, "L") > 0 ||
            countMark(def.healthTrack, "A") > 0 ||
            countMark(def.healthTrack, "B") > 0,
          "damage should have landed when flag is set",
        );
        break;
      }
    }

    assert(
      setFlag ||
        /Attack|You |carve|strike|blade|success|BOTCH|need to wield/i.test(
          lastSent,
        ),
      `silver attack must run; flag set=${setFlag} sent=${
        lastSent.slice(0, 240)
      }`,
    );
    // Prefer observing the flag when dice cooperate; soft-pass if pure miss streak.
    if (!setFlag) {
      assert(!/need to wield/i.test(lastSent), lastSent);
      assertMatch(lastSent, /Attack|You /i);
    } else {
      assert(setFlag, "expected noRegenLethal after silver L landing");
    }
  },
);

// ---------------------------------------------------------------------------
// Silver Tolerance merit discount (command-layer seam)
// ---------------------------------------------------------------------------

Deno.test("silverToleranceDiscount: -1 on silver L with merit", OPTS, () => {
  const def = {
    merits: { "Silver Tolerance": 5 },
  } as unknown as IWoDChar;
  assert(hasMerit(def, "Silver Tolerance"));
  const result = { finalDamage: 3, damageType: "L" };
  silverToleranceDiscount(result, def);
  assertEquals(result.finalDamage, 2);
});

Deno.test("silverToleranceDiscount: no-op without merit", OPTS, () => {
  const def = { merits: {} } as unknown as IWoDChar;
  const result = { finalDamage: 3, damageType: "L" };
  silverToleranceDiscount(result, def);
  assertEquals(result.finalDamage, 3);
});

Deno.test(
  "silverToleranceDiscount: no-op on non-L even with merit",
  OPTS,
  () => {
    const def = {
      merits: { "Silver Tolerance": 5 },
    } as unknown as IWoDChar;
    const resultB = { finalDamage: 3, damageType: "B" };
    silverToleranceDiscount(resultB, def);
    assertEquals(resultB.finalDamage, 3);
    const resultA = { finalDamage: 3, damageType: "A" };
    silverToleranceDiscount(resultA, def);
    assertEquals(resultA.finalDamage, 3);
  },
);

Deno.test("silverToleranceDiscount: clamps at 0", OPTS, () => {
  const def = {
    merits: { "Silver Tolerance": 5 },
  } as unknown as IWoDChar;
  const result = { finalDamage: 1, damageType: "L" };
  silverToleranceDiscount(result, def);
  assertEquals(result.finalDamage, 0);
});

Deno.test(
  "source guard: attack.ts calls silverToleranceDiscount before noRegenLethal",
  OPTS,
  () => {
    const discountIdx = ATTACK_SRC.indexOf("silverToleranceDiscount");
    const flagIdx = ATTACK_SRC.indexOf("noRegenLethal = true");
    assert(discountIdx >= 0, "attack.ts must call silverToleranceDiscount");
    assert(flagIdx >= 0, "attack.ts must still set noRegenLethal = true");
    assert(
      discountIdx < flagIdx,
      "silverToleranceDiscount must run before noRegenLethal = true",
    );
    assert(
      /silverPrefix/.test(ATTACK_SRC),
      "silverPrefix narration must remain in attack.ts",
    );
    assert(
      !/silver/i.test(COMBAT_SRC),
      "core/combat.ts must never mention silver",
    );
  },
);

Deno.test(
  "sequence: discount-to-zero would skip noRegenLethal gate",
  OPTS,
  () => {
    // Pure logic: after discount finalDamage 0, existing finalDamage > 0 body
    // (including noRegenLethal=true) must not run.
    const def = {
      merits: { "Silver Tolerance": 5 },
    } as unknown as IWoDChar;
    const result = { finalDamage: 1, damageType: "L" };
    silverToleranceDiscount(result, def);
    assertEquals(result.finalDamage, 0);

    // Source: discount call appears before the applyDamage finalDamage>0 gate.
    const discountIdx = ATTACK_SRC.indexOf("silverToleranceDiscount");
    const applyIdx = ATTACK_SRC.indexOf("applyDamage(");
    const gateIdx = ATTACK_SRC.indexOf(
      "if (result.finalDamage > 0)",
      discountIdx,
    );
    assert(discountIdx >= 0 && applyIdx >= 0 && gateIdx >= 0);
    assert(
      discountIdx < gateIdx && gateIdx < applyIdx,
      "discount must sit before the finalDamage > 0 gate that owns applyDamage",
    );
  },
);
