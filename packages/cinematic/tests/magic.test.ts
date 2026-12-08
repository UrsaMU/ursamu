/** Spellcasting workflow (Cinematic Unisystem RPG). */
import { assert, assertEquals } from "@std/assert";
import { cmds } from "@ursamu/mush";
import { spellDef, SPELLS } from "../src/data.ts";
import {
  boostControl,
  castingBonus,
  fatiguePenalty,
  relicBonus,
  researchHours,
  resolveCast,
  sacrificeBonus,
  sideEffect,
  sorceryLevel,
  tkLevel,
  tkTossDamage,
} from "../src/magic.ts";
import { type ICinChar, readChar } from "../src/types.ts";
import { mockPlayer, mockU } from "./helpers/mockU.ts";
import "../commands.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

function witch(): ICinChar {
  const c = readChar({ cinematic: null });
  c.attrs.willpower = 4;
  c.attrs.intelligence = 3;
  c.attrs.strength = 3;
  c.attrs.constitution = 3;
  c.skills["occultism"] = 4;
  c.qualities = [{ slug: "sorcery", level: 2, note: "" }];
  c.spells = ["bolt-of-apollo"];
  return c;
}

function execFor(name: string) {
  const cmd = cmds.find((c) => c.name === name);
  assert(cmd, `command ${name} not registered`);
  return cmd.exec;
}

// --- pure engine ---

Deno.test(
  "castingBonus — Will + Occ + Sorcery cap 5, boost ignores cap",
  OPTS,
  () => {
    assertEquals(castingBonus(witch()), 4 + 4 + 2);
    const arch = witch();
    arch.qualities = [{ slug: "sorcery", level: 7, note: "" }];
    assertEquals(castingBonus(arch), 4 + 4 + 5);
    const juiced = { ...witch(), boostLevels: 3 };
    assertEquals(castingBonus(juiced), 4 + 4 + 2 + 3);
  },
);

Deno.test(
  "fatiguePenalty — cumulative -2, repeat -1, Sorcery absorbs",
  OPTS,
  () => {
    const c = witch();
    assertEquals(fatiguePenalty(c, "bolt-of-apollo"), 0);
    c.castLog = ["ward-fire", "bolt-of-apollo"];
    assertEquals(fatiguePenalty(c, "bolt-of-apollo"), -5);
    assertEquals(fatiguePenalty(c, "fresh-rite"), -4);
    const arch = { ...witch(), castLog: ["a", "b"] };
    arch.qualities = [{ slug: "sorcery", level: 7, note: "" }];
    assertEquals(fatiguePenalty(arch, "c"), -2);
  },
);

Deno.test(
  "researchHours — PL minus half-hour per SL, floor half hour",
  OPTS,
  () => {
    assertEquals(researchHours(3, 0), 3);
    assertEquals(researchHours(3, 4), 1);
    assertEquals(researchHours(3, 20), 0.5);
    assertEquals(researchHours(1, 4), 0.5);
  },
);

Deno.test("sacrificeBonus — +1 per 5 LP, capped at Will", OPTS, () => {
  assertEquals(sacrificeBonus(4, 4), 0);
  assertEquals(sacrificeBonus(10, 4), 2);
  assertEquals(sacrificeBonus(30, 4), 4);
  assertEquals(relicBonus(3), 6);
});

Deno.test("boostControl — 1 SL / 3 SL / no roll; drain doubles", OPTS, () => {
  assertEquals(boostControl(3, 4), { needed: 1 });
  assertEquals(boostControl(4, 4), { needed: 1 });
  assertEquals(boostControl(6, 4), { needed: 3 });
  assertEquals(boostControl(8, 4), { needed: null });
  assertEquals(boostControl(3, 4, true), { needed: 2 });
  assertEquals(boostControl(6, 4, true), { needed: 6 });
});

Deno.test("sideEffect — table bands", OPTS, () => {
  assertEquals(sideEffect("quick", 3).title, "Lucked Out");
  assertEquals(sideEffect("quick", 9).title, "Backlash");
  assertEquals(sideEffect("quick", 12).title, "Reversed");
  assertEquals(sideEffect("quick", 20).title, "Rampant");
  assertEquals(sideEffect("harmful", 6).title, "Jinxed");
  assertEquals(sideEffect("harmful", 15).title, "Cataclysm");
  assertEquals(sideEffect("altruistic", 6).title, "Delayed");
  assertEquals(sideEffect("summoning", 12).title, "Wrong Creature");
  assertEquals(sideEffect("summoning", 20).title, "Gateway");
});

Deno.test("resolveCast — fizzle / mishap / clean", OPTS, () => {
  assertEquals(resolveCast(8, 3).label, "fizzle");
  assertEquals(resolveCast(12, 3).label, "mishap");
  assertEquals(resolveCast(14, 3).label, "clean");
});

Deno.test("tkTossDamage — 2x SL Bash", OPTS, () => {
  assertEquals(tkTossDamage(0), 0);
  assertEquals(tkTossDamage(4), 8);
});

Deno.test("sorceryLevel / tkLevel — best talent wins", OPTS, () => {
  assertEquals(sorceryLevel(witch()), 2);
  assertEquals(tkLevel(witch()), 2);
  const psy = witch();
  psy.qualities = [{ slug: "telekinesis", level: 4, note: "" }];
  assertEquals(tkLevel(psy), 4);
});

// --- command flows (deterministic paths) ---

Deno.test("+cast — unknown and unresearched spells", OPTS, async () => {
  const u = mockU({ args: ["", "nope-rite"] });
  u._me.state.cinematic = witch();
  await execFor("+cast")(u);
  assert(u._sent[0].includes("Unknown spell"));
  const v = mockU({ args: ["", "bolt-of-apollo"] });
  const bare = witch();
  bare.spells = [];
  v._me.state.cinematic = bare;
  await execFor("+cast")(v);
  assert(v._sent[0].includes("not in your grimoire"));
});

Deno.test("+cast — gates: quick, sacrifice minimum, switch", OPTS, async () => {
  const u = mockU({ args: ["quick", "bolt-of-apollo"] });
  const mundane = witch();
  mundane.qualities = [];
  u._me.state.cinematic = mundane;
  await execFor("+cast")(u);
  assert(u._sent[0].includes("Only Witches speed-cast"));
  const v = mockU({ args: ["sac", "bolt-of-apollo=3"] });
  v._me.state.cinematic = witch();
  await execFor("+cast")(v);
  assert(v._sent[0].includes("at least 5 Life Points"));
  const w = mockU({ args: ["bogus", "bolt-of-apollo"] });
  w._me.state.cinematic = witch();
  await execFor("+cast")(w);
  assert(w._sent[0].includes("Usage"));
});

Deno.test("+cast — attempts log fatigue", OPTS, async () => {
  const u = mockU({ args: ["", "bolt-of-apollo"] });
  u._me.state.cinematic = witch();
  await execFor("+cast")(u);
  await execFor("+cast")(u);
  assertEquals(readChar(u._me.state).castLog.length, 2);
});

Deno.test("+research — finds, learns, rejects dupes", OPTS, async () => {
  const known = mockU({ args: ["bolt-of-apollo"] });
  known._me.state.cinematic = witch();
  await execFor("+research")(known);
  assert(known._sent[0].includes("already in your grimoire"));
  const alien = mockU({ args: ["nope-rite"] });
  alien._me.state.cinematic = witch();
  await execFor("+research")(alien);
  assert(alien._sent[0].includes("No such spell"));
  const fresh = mockU({ args: ["bolt-of-apollo"] });
  const bare = witch();
  bare.spells = [];
  bare.attrs.intelligence = 10;
  bare.skills["occultism"] = 10;
  fresh._me.state.cinematic = bare;
  await execFor("+research")(fresh);
  assert(readChar(fresh._me.state).spells.includes("bolt-of-apollo"));
});

Deno.test("+spell — make, dupes, validation, info", OPTS, async () => {
  const u = mockU({ args: ["make", "Ward-Fire=2 altruistic"] });
  u._me.state.cinematic = witch();
  await execFor("+spell")(u);
  const made = readChar(u._me.state).customSpells;
  assertEquals(made.length, 1);
  assertEquals(made[0].pl, 2);
  assertEquals(made[0].nature, "altruistic");
  const v = mockU({ args: ["make", "Ward-Fire=2"] });
  v._me.state.cinematic = readChar(u._me.state);
  await execFor("+spell")(v);
  assert(v._sent[0].includes("already in your grimoire"));
  const bad = mockU({ args: ["make", "Oops=0"] });
  bad._me.state.cinematic = witch();
  await execFor("+spell")(bad);
  assert(bad._sent[0].includes("Power Level must be 1"));
  const canon = mockU({ args: ["make", "Bolt of Apollo=5"] });
  canon._me.state.cinematic = witch();
  await execFor("+spell")(canon);
  assert(canon._sent[0].includes("already exists"));
  const info = mockU({ args: ["info", "bolt-of-apollo"] });
  info._me.state.cinematic = witch();
  await execFor("+spell")(info);
  assert(
    info._sent[0].replace(/%c[a-z]/gi, "").replace(/%[cn]/g, "").includes(
      "PL 3",
    ),
  );
});

Deno.test("+grimoire — empty and listing", OPTS, async () => {
  const u = mockU({ args: [] });
  const bare = witch();
  bare.spells = [];
  u._me.state.cinematic = bare;
  await execFor("+grimoire")(u);
  assert(u._sent[0].includes("empty"));
  const v = mockU({ args: [] });
  v._me.state.cinematic = witch();
  await execFor("+grimoire")(v);
  assert(v._sent[0].includes("Bolt of Apollo"));
});

Deno.test("+dispel — unknown and unresearched", OPTS, async () => {
  const u = mockU({ args: ["nope-rite"] });
  u._me.state.cinematic = witch();
  await execFor("+dispel")(u);
  assert(u._sent[0].includes("Unknown spell"));
  const v = mockU({ args: ["bolt-of-apollo"] });
  const bare = witch();
  bare.spells = [];
  v._me.state.cinematic = bare;
  await execFor("+dispel")(v);
  assert(v._sent[0].includes("not in your grimoire"));
});

Deno.test("+boost — validation, auto-overcome, success", OPTS, async () => {
  const bad = mockU({ args: ["bogus", "3"] });
  bad._me.state.cinematic = witch();
  await execFor("+boost")(bad);
  assert(bad._sent[0].includes("Usage"));
  const huge = mockU({ args: ["", "8"] });
  huge._me.state.cinematic = witch();
  await execFor("+boost")(huge);
  assert(huge._sent[0].includes("no control"));
  assertEquals(readChar(huge._me.state).boostUses, 0);
  const ok = mockU({ args: ["", "4"] });
  const strong = witch();
  strong.attrs.willpower = 10;
  ok._me.state.cinematic = strong;
  await execFor("+boost")(ok);
  const after = readChar(ok._me.state);
  assertEquals(after.boostLevels, 4);
  assertEquals(after.boostUses, 4);
  const dbl = mockU({ args: ["", "2"] });
  dbl._me.state.cinematic = readChar(ok._me.state);
  await execFor("+boost")(dbl);
  assert(dbl._sent[0].includes("Already boosted"));
});

Deno.test("+tk/toss burns the last boost use into a crash", OPTS, async () => {
  const u = mockU({ args: ["toss", ""] });
  const c = witch();
  c.boostLevels = 2;
  c.boostUses = 1;
  u._me.state.cinematic = c;
  await execFor("+tk")(u);
  const after = readChar(u._me.state);
  assertEquals(after.boostCrash, true);
  assertEquals(after.attrs.strength, 2);
  assert(u._sent[0].includes("crashed"));
});

Deno.test("+tk — bad switch usage", OPTS, async () => {
  const u = mockU({ args: ["bogus", ""] });
  u._me.state.cinematic = witch();
  await execFor("+tk")(u);
  assert(u._sent[0].includes("Usage"));
});

Deno.test("+rest — clears fatigue and crash", OPTS, async () => {
  const u = mockU({ args: [] });
  const c = witch();
  c.castLog = ["a", "b"];
  c.boostCrash = true;
  c.crashAttrs = { strength: 3, constitution: 3, willpower: 4 };
  c.attrs.strength = 2;
  u._me.state.cinematic = c;
  await execFor("+rest")(u);
  const after = readChar(u._me.state);
  assertEquals(after.castLog, []);
  assertEquals(after.boostCrash, false);
  assertEquals(after.attrs.strength, 3);
});

Deno.test("+cast/ties — self, clear, staff others", OPTS, async () => {
  const u = mockU({ args: ["ties", "dark"] });
  u._me.state.cinematic = witch();
  await execFor("+cast")(u);
  assertEquals(readChar(u._me.state).ties, "dark");
  const v = mockU({ args: ["ties", "none"] });
  v._me.state.cinematic = readChar(u._me.state);
  await execFor("+cast")(v);
  assertEquals(readChar(v._me.state).ties, "");
  const bad = mockU({ args: ["ties", "spicy"] });
  bad._me.state.cinematic = witch();
  await execFor("+cast")(bad);
  assert(bad._sent[0].includes("Usage"));
  const tgt = mockPlayer({
    id: "r1",
    name: "Riley",
    state: { cinematic: witch() },
  });
  const w = mockU({ args: ["ties", "Riley=light"], targetResult: tgt });
  w._me.flags.add("admin");
  w._me.state.cinematic = witch();
  await execFor("+cast")(w);
  const written = w._dbCalls[0][2] as Record<string, unknown>;
  assertEquals((written["state.cinematic"] as ICinChar).ties, "light");
  const denied = mockU({ args: ["ties", "Riley=light"], targetResult: tgt });
  denied._me.state.cinematic = witch();
  await execFor("+cast")(denied);
  assert(denied._sent[0].includes("Permission denied"));
});

Deno.test("spell list — schema, unique slugs, sourced PLs", OPTS, () => {
  const NATURES = ["quick", "altruistic", "harmful", "summoning"];
  assert(SPELLS.length >= 20, `expected a full sample, got ${SPELLS.length}`);
  const slugs = SPELLS.map((s) => s.slug);
  assertEquals(new Set(slugs).size, slugs.length);
  for (const s of SPELLS) {
    assert(s.name.length > 0, `${s.slug} needs a name`);
    assert(
      Number.isInteger(s.pl) && s.pl >= 1,
      `${s.slug} needs a positive Power Level`,
    );
    assert(typeof s.quick === "boolean", `${s.slug} needs a quick flag`);
    assert(NATURES.includes(s.nature), `${s.slug} needs a valid nature`);
    assert(s.effect.length > 0, `${s.slug} needs an effect`);
  }
  // Spot-checks verified against the source text.
  assertEquals(spellDef("bolt-of-apollo")?.pl, 3);
  assertEquals(spellDef("air-become-fist")?.pl, 6);
  assertEquals(spellDef("air-become-fist")?.quick, true);
  assertEquals(spellDef("hold-person")?.pl, 3);
  assertEquals(spellDef("magical-ward")?.quick, false);
  assertEquals(spellDef("paralysis")?.pl, 2);
  assertEquals(spellDef("summon-serpents")?.nature, "summoning");
  assertEquals(spellDef("vampiric-revivification")?.pl, 7);
  assertEquals(spellDef("glamour")?.nature, "altruistic");
  // Natures cover every side-effect table, and quick-cast exists.
  for (const n of ["altruistic", "harmful", "summoning"]) {
    assert(SPELLS.some((s) => s.nature === n), `no ${n} spells`);
  }
  assert(SPELLS.some((s) => s.quick), "no quick-castable spells");
});
