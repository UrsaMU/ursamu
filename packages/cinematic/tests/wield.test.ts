/** +wield — top-level weapon equip command (replaces +gear/wield). */
import { assert, assertEquals } from "@std/assert";

import { cmds } from "@ursamu/mush";
import { mockU } from "./helpers/mockU.ts";
import "../commands.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

function execFor(name: string) {
  const cmd = cmds.find((c) => c.name === name);
  assert(cmd, `command ${name} not registered`);
  return cmd.exec;
}

Deno.test("+wield is registered as a top-level command", OPTS, () => {
  const cmd = cmds.find((c) => c.name === "+wield");
  assert(cmd, "+wield not registered");
  assert(cmd.pattern.test("+wield sword"));
  assert(!cmd.pattern.test("+gear/wield sword"));
  assert(cmd.help && cmd.help.includes("+wield <slug>"));
});

Deno.test("+wield equips a weapon and mirrors the sheet", OPTS, async () => {
  const u = mockU({ args: ["sword"] });
  await execFor("+wield")(u);
  assertEquals(u._sent.length, 1);
  assert(u._sent[0].includes("Wielding"));
  assert(u._sent[0].includes("Sword"));
  const set = u._dbCalls.find((c) => c[1] === "$set");
  assert(set, "expected a $set write");
  const char = (set![2] as Record<string, unknown>)["state.cinematic"] as {
    weapon?: string;
  };
  assertEquals(char.weapon, "sword");
});

Deno.test("+wield with no argument shows usage", OPTS, async () => {
  const u = mockU({ args: [] });
  await execFor("+wield")(u);
  assertEquals(u._sent.length, 1);
  assert(u._sent[0].includes("Usage: +wield"));
  assertEquals(u._dbCalls.length, 0);
});

Deno.test("+wield unknown weapon — rejected, no write", OPTS, async () => {
  const u = mockU({ args: ["lightsaber"] });
  await execFor("+wield")(u);
  assertEquals(u._sent.length, 1);
  assert(u._sent[0].includes("Unknown weapon"));
  assertEquals(u._dbCalls.length, 0);
});

Deno.test("+gear/wield still works as a legacy alias", OPTS, async () => {
  const u = mockU({ args: ["wield", "sword"] });
  await execFor("+gear")(u);
  assertEquals(u._sent.length, 1);
  assert(u._sent[0].includes("Wielding"));
});

Deno.test(
  "+wield mints an owned thing (attrs are settable)",
  OPTS,
  async () => {
    const u = mockU({ args: ["sword"] });
    await execFor("+wield")(u);
    const create = u._dbCalls.find((c) => c[0] === "create");
    assert(create, "expected the gear object to be created");
    const tpl = create![1] as {
      state?: { owner?: string };
      flags?: Set<string>;
    };
    // The engine rejects u.attr.set() unless the actor owns the thing —
    // without &owner the gear never gets its kind/slug/equipped attrs.
    assertEquals(tpl.state?.owner, u._me.id);
    assert(tpl.flags?.has("thing"), "gear should be a thing");
  },
);
