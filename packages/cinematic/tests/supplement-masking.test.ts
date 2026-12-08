/** Chapter 8 masking and mind powers (Anita Blake supplement). */
import { assert, assertEquals, assertStringIncludes } from "@std/assert";

import {
  effectiveMaskLevel,
  falseImpression,
  isMasking,
  psychicResistance,
  resolvePassive,
  resolveSense,
  suppressPresence,
  temporaryMask,
} from "../src/sensing.ts";
import { blankChar, type ICinChar } from "../src/types.ts";
import { mindProtected } from "../src/vampire.ts";
import { SPELLS } from "../src/data.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

function masked(level = 2): ICinChar {
  const c = blankChar();
  c.type = "hero";
  c.attrs.willpower = 4;
  c.qualities.push({ slug: "vampire", level: 1, note: "" });
  c.qualities.push({ slug: "mask", level, note: "" });
  c.mask = { active: true, aspects: [], impression: "" };
  return c;
}

function sensor(): ICinChar {
  const c = blankChar();
  c.type = "hero";
  c.attrs.perception = 4;
  c.skills["notice"] = 4;
  return c;
}

Deno.test("false mask projects a fabricated signature", OPTS, () => {
  const s = sensor();
  const t = masked(2);
  t.qualities.push({ slug: "false-mask", level: 1, note: "" });
  t.mask.falseImpression = "a mundane occult practitioner";
  assertEquals(falseImpression(t), "a mundane occult practitioner");
  const r = resolveSense(s, t, 1, 10);
  assertEquals(r.verdict, "surface");
  assertStringIncludes(r.message, "a mundane occult practitioner");
  assert(!r.message.includes("Vampire"));
});

Deno.test("false mask needs mask 2+", OPTS, () => {
  const t = masked(1);
  t.qualities.push({ slug: "false-mask", level: 1, note: "" });
  assertEquals(falseImpression(t), "");
});

Deno.test(
  "psychic shield adds two per level against thought-reading",
  OPTS,
  () => {
    const t = masked(2);
    assertEquals(psychicResistance(t), 0);
    t.qualities.push({ slug: "psychic-shield", level: 2, note: "" });
    assertEquals(psychicResistance(t), 4);
    // Against an intrusive sense the shield adds to the target's total.
    const s = sensor();
    const plain = resolveSense(s, t, 8, 4, { intrusive: false });
    const warded = resolveSense(s, t, 8, 4, { intrusive: true });
    assert(warded.targetTotal > plain.targetTotal);
  },
);

Deno.test("iron mind registers as mind protection", OPTS, () => {
  const c = blankChar();
  assertEquals(mindProtected(c), false);
  c.qualities.push({ slug: "iron-mind", level: 1, note: "" });
  assertEquals(mindProtected(c), true);
});

Deno.test("veil aura grants a temporary mask", OPTS, () => {
  const c = blankChar();
  c.mask = { active: false, aspects: [], impression: "" };
  assertEquals(temporaryMask(c), 0);
  assertEquals(isMasking(c), false);
  c.mask.temporary = { level: 3, expires: Date.now() + 3600_000 };
  assertEquals(temporaryMask(c), 3);
  assertEquals(isMasking(c), true);
  assertEquals(effectiveMaskLevel(c), 3);
  // An expired veil does nothing.
  c.mask.temporary = { level: 3, expires: Date.now() - 1 };
  assertEquals(temporaryMask(c), 0);
});

Deno.test("the veil aura spell matches supplement Ch.8", OPTS, () => {
  const v = SPELLS.find((s) => s.slug === "veil-aura");
  assertExists(v);
  assertEquals(v.pl, 3);
  assertEquals(v.quick, false);
  assertEquals(v.grantsMask, true);
  assertEquals(v.durationPerSl, 1);
});

Deno.test("suppress presence adds difficulty to passive noticing", OPTS, () => {
  const s = sensor();
  const t = masked(2);
  const plain = resolvePassive(s, { target: t });
  t.qualities.push({ slug: "suppress-presence", level: 1, note: "" });
  assertEquals(suppressPresence(t), 2);
  const hidden = resolvePassive(s, { target: t });
  assertEquals(hidden.score, plain.score - 2);
});

function assertExists<T>(v: T | undefined): asserts v is T {
  assert(v !== undefined);
}
