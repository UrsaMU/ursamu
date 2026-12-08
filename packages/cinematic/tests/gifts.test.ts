/** Supernatural gifts: purchase, conferral on approval, staff grants. */
import { assert, assertEquals } from "@std/assert";
import { cmds } from "@ursamu/mush";
import {
  conferAll,
  conferGift,
  isGiftable,
  isRestricted,
  pendingGifts,
  revokeGift,
  weaknessNote,
} from "../src/gifts.ts";
import { type ICinChar, readChar } from "../src/types.ts";
import { qualitySpent } from "../src/rules.ts";
import { mockPlayer, mockU } from "./helpers/mockU.ts";
import "../commands.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

function blank(): ICinChar {
  const c = readChar({ cinematic: null });
  c.type = "hero";
  c.attrs = {
    strength: 3,
    dexterity: 3,
    constitution: 3,
    intelligence: 3,
    perception: 3,
    willpower: 3,
  };
  return c;
}

function execFor(name: string) {
  const cmd = cmds.find((c) => c.name === name);
  assert(cmd, `command ${name} not registered`);
  return cmd.exec;
}

// --- engine ---

Deno.test("isGiftable / isRestricted — supernatural only", OPTS, () => {
  assert(isGiftable("vampire"));
  assert(isGiftable("werewolf"));
  assert(isGiftable("revenant"));
  assert(isGiftable("animator"));
  assert(isGiftable("master-vampire"));
  assert(isGiftable("psychic-feeding"));
  assert(!isGiftable("athlete"));
  assert(isRestricted("master-vampire"));
  assert(isRestricted("psychic-feeding"));
  assert(!isRestricted("vampire"));
});

Deno.test("conferGift — package, record, idempotent", OPTS, () => {
  const c = blank();
  assertEquals(conferGift(c, "vampire", "staff"), null);
  assertEquals(c.template, "Vampire");
  const entry = c.qualities.find((e) => e.slug === "vampire");
  // A conferred trait is paid for; the grant waives the prerequisites.
  assertEquals(entry?.granted, undefined);
  assertEquals(entry?.waived, true);
  assertEquals(c.gifts.length, 1);
  assertEquals(c.gifts[0].conferredBy, "staff");
  assertEquals(conferGift(c, "vampire", "staff"), null);
  assertEquals(c.gifts.length, 1);
  assertEquals(
    conferGift(c, "athlete", "staff"),
    "Not conferrable as a gift: athlete",
  );
});

Deno.test("conferGift — charges the points (ABU Ch.1)", OPTS, () => {
  const c = blank();
  // The Vampire template is 12 Quality points.
  assertEquals(conferGift(c, "vampire", "staff"), null);
  assertEquals(qualitySpent(c), 12);
  // A character who cannot pay is refused.
  const poor = blank();
  poor.qualities.push({ slug: "invisible", level: 1, note: "" });
  const err = conferGift(poor, "vampire", "staff");
  assert(err !== null);
  assert(err.includes("12 Quality point"));
  assertEquals(qualitySpent(poor), 20);
});

Deno.test("conferGift — a Director's gift costs nothing", OPTS, () => {
  const c = blank();
  assertEquals(conferGift(c, "vampire", "staff", true), null);
  const entry = c.qualities.find((e) => e.slug === "vampire");
  assertEquals(entry?.granted, true);
  assertEquals(qualitySpent(c), 0);
  assertEquals(c.gifts[0].free, true);
});

Deno.test("conferGift — keeps paid entries paid", OPTS, () => {
  const c = blank();
  c.qualities = [{ slug: "vampire", level: 1, note: "" }];
  assertEquals(conferGift(c, "vampire", "staff"), null);
  assertEquals(
    c.qualities.find((e) => e.slug === "vampire")?.granted,
    undefined,
  );
});

Deno.test("revokeGift — drops entry, record, template", OPTS, () => {
  const c = blank();
  conferGift(c, "vampire", "staff");
  assert(revokeGift(c, "vampire"));
  assertEquals(c.qualities.length, 0);
  assertEquals(c.gifts.length, 0);
  assertEquals(c.template, "");
  assert(!revokeGift(c, "vampire"));
});

Deno.test("conferAll + pendingGifts — approve path", OPTS, () => {
  const c = blank();
  c.qualities = [{ slug: "vampire", level: 1, note: "" }];
  assertEquals(pendingGifts(c), ["vampire"]);
  assertEquals(conferAll(c, "boss"), ["vampire"]);
  assertEquals(pendingGifts(c), []);
  assertEquals(c.gifts[0].conferredBy, "boss");
});

Deno.test("weaknessNote — flags packaged-weakness overlap", OPTS, () => {
  const c = blank();
  conferGift(c, "vampire", "staff");
  assertEquals(weaknessNote(c), null);
  c.drawbacks = [{ slug: "addiction", level: 1, note: "" }];
  const note = weaknessNote(c);
  assert(note?.includes("packaged weaknesses"));
  assert(note?.includes("Vampire"));
});

// --- command flows ---

Deno.test("+gift — empty and listing", OPTS, async () => {
  const u = mockU({ args: [] });
  u._me.state.cinematic = blank();
  await execFor("+gift")(u);
  assert(u._sent[0].includes("No conferred gifts"));
  const v = mockU({ args: [] });
  const c = blank();
  conferGift(c, "vampire", "boss");
  v._me.state.cinematic = c;
  await execFor("+gift")(v);
  assert(v._sent[0].includes("vampire"));
  assert(v._sent[0].includes("boss"));
});

Deno.test(
  "+gift/grant — staff only, works on locked sheets",
  OPTS,
  async () => {
    const locked = mockPlayer({
      id: "r1",
      name: "Riley",
      state: { cinematic: { ...blank(), status: "approved" } },
    });
    const u = mockU({ args: ["grant", "Riley=vampire"], targetResult: locked });
    u._me.flags.add("admin");
    u._me.state.cinematic = blank();
    await execFor("+gift")(u);
    const written = u._dbCalls[0][2] as Record<string, unknown>;
    const saved = written["state.cinematic"] as ICinChar;
    assertEquals(saved.template, "Vampire");
    assertEquals(saved.gifts.length, 1);
    assertEquals(saved.status, "approved");
    const denied = mockU({
      args: ["grant", "Riley=vampire"],
      targetResult: locked,
    });
    denied._me.state.cinematic = blank();
    await execFor("+gift")(denied);
    assert(denied._sent[0].includes("Permission denied"));
  },
);

Deno.test("+gift/grant — refuses non-gifts and bad input", OPTS, async () => {
  const tgt = mockPlayer({ id: "r1", name: "Riley", state: {} });
  const u = mockU({ args: ["grant", "Riley=athlete"], targetResult: tgt });
  u._me.flags.add("admin");
  u._me.state.cinematic = blank();
  await execFor("+gift")(u);
  assert(u._sent[0].includes("not conferrable"));
  const v = mockU({ args: ["grant", "Riley"], targetResult: tgt });
  v._me.flags.add("admin");
  v._me.state.cinematic = blank();
  await execFor("+gift")(v);
  assert(v._sent[0].includes("Usage"));
});

Deno.test("+gift/revoke — missing and success", OPTS, async () => {
  const bare = mockPlayer({
    id: "r1",
    name: "Riley",
    state: { cinematic: blank() },
  });
  const u = mockU({ args: ["revoke", "Riley=vampire"], targetResult: bare });
  u._me.flags.add("admin");
  u._me.state.cinematic = blank();
  await execFor("+gift")(u);
  assert(u._sent[0].includes("does not hold"));
  const gifted = mockPlayer({
    id: "r2",
    name: "Sam",
    state: { cinematic: blank() },
  });
  const gc = readChar(gifted.state as Record<string, unknown>);
  conferGift(gc, "vampire", "boss");
  gifted.state = { cinematic: gc };
  const v = mockU({ args: ["revoke", "Sam=vampire"], targetResult: gifted });
  v._me.flags.add("admin");
  v._me.state.cinematic = blank();
  await execFor("+gift")(v);
  const written = v._dbCalls[0][2] as Record<string, unknown>;
  const saved = written["state.cinematic"] as ICinChar;
  assertEquals(saved.gifts.length, 0);
  assert(u._sent[0].includes("does not hold"));
});

Deno.test("+chargen/approve — confers staged gifts", OPTS, async () => {
  const c = blank();
  c.type = "hero";
  c.status = "submitted";
  c.qualities = [{ slug: "vampire", level: 1, note: "" }];
  // Approval re-validates the sheet (supplement Ch.10), so it must be viable.
  c.attrs = {
    strength: 3,
    dexterity: 3,
    constitution: 3,
    intelligence: 3,
    perception: 3,
    willpower: 3,
  };
  c.skills["kung-fu"] = 2;
  const tgt = mockPlayer({ id: "r1", name: "Riley", state: { cinematic: c } });
  const u = mockU({ args: ["approve", "Riley"], targetResult: tgt });
  u._me.name = "Boss";
  u._me.flags.add("admin");
  u._me.state.cinematic = blank();
  await execFor("+chargen")(u);
  const written = u._dbCalls[0][2] as Record<string, unknown>;
  const saved = written["state.cinematic"] as ICinChar;
  assertEquals(saved.status, "approved");
  assertEquals(saved.gifts.map((g) => g.quality), ["vampire"]);
  assert(u._sent[0].includes("Gifts conferred: vampire"));
});

Deno.test(
  "+chargen/approve — refuses an invalid sheet (supplement Ch.10)",
  OPTS,
  async () => {
    const c = blank();
    c.type = "hero";
    c.status = "submitted";
    // No attributes, no skills: staff must not be able to approve this.
    const tgt = mockPlayer({
      id: "r1",
      name: "Riley",
      state: { cinematic: c },
    });
    const u = mockU({ args: ["approve", "Riley"], targetResult: tgt });
    u._me.name = "Boss";
    u._me.flags.add("admin");
    u._me.state.cinematic = blank();
    await execFor("+chargen")(u);
    assertEquals(u._dbCalls.length, 0);
    assert(u._sent[0].includes("Cannot approve"));
  },
);

Deno.test(
  "+chargen/approve — sign-off required for attribute over 5",
  OPTS,
  async () => {
    const c = blank();
    // Veteran pool: 25 attribute points covers a Strength 6 (8 points).
    c.type = "experienced";
    c.status = "submitted";
    c.attrs = {
      strength: 6,
      dexterity: 3,
      constitution: 3,
      intelligence: 3,
      perception: 3,
      willpower: 3,
    };
    c.skills["kung-fu"] = 2;
    const tgt = mockPlayer({
      id: "r1",
      name: "Riley",
      state: { cinematic: c },
    });
    const u = mockU({ args: ["approve", "Riley"], targetResult: tgt });
    u._me.name = "Boss";
    u._me.flags.add("admin");
    u._me.state.cinematic = blank();
    await execFor("+chargen")(u);
    assertEquals(u._dbCalls.length, 0);
    assert(u._sent[0].includes("Staff review required"));

    const v = mockU({ args: ["approve", "Riley=ok"], targetResult: tgt });
    v._me.name = "Boss";
    v._me.flags.add("admin");
    v._me.state.cinematic = blank();
    await execFor("+chargen")(v);
    assert(v._dbCalls.length > 0);
    assert(v._sent[0].includes("approved"));
  },
);

Deno.test("restricted purchases — gated on both paths", OPTS, async () => {
  const u = mockU({ args: ["master-vampire"] });
  const draft = blank();
  draft.type = "hero";
  draft.status = "draft";
  u._me.state.cinematic = draft;
  await execFor("+quality")(u);
  assert(u._sent[0].includes("staff conferral"));
  const v = mockU({ args: ["power", "psychic-feeding"] });
  v._me.state.cinematic = { ...blank(), type: "hero", status: "draft" };
  await execFor("+cg")(v);
  assert(v._sent.some((m) => m.includes("staff conferral")));
});
