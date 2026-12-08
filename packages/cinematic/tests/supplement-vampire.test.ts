/** Chapter 3 vampire rules, resolved against the base rules. */
import { assert, assertEquals } from "@std/assert";

import { VAMPIRE_AGES, weaponDef } from "../src/data.ts";
import { resolveDamage } from "../src/damage.ts";
import { qualitySpent, traitCost } from "../src/rules.ts";
import {
  bloodTrackingBonus,
  bulletDivisor,
  forbiddenMesmerism,
  isVampire,
  regenAmount,
  regenPeriod,
  resolveMesmerism,
  senseBonus,
  starvationPenalty,
  templatePerks,
} from "../src/vampire.ts";
import { setTemplate } from "../src/template.ts";
import { blankChar, type ICinChar } from "../src/types.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

function hero(): ICinChar {
  const c = blankChar();
  c.type = "hero";
  c.attrs.strength = 3;
  c.attrs.dexterity = 3;
  c.attrs.constitution = 4;
  c.attrs.intelligence = 3;
  c.attrs.perception = 3;
  c.attrs.willpower = 4;
  c.skills["kung-fu"] = 2;
  c.skills["notice"] = 2;
  return c;
}

function vampire(): ICinChar {
  const c = hero();
  setTemplate(c, "vampire");
  return c;
}

Deno.test("the vampire package grants the full base race package", OPTS, () => {
  const c = vampire();
  const perks = templatePerks(c);
  assertExists(perks);
  assertEquals(perks.bulletDivisor, 5);
  assertEquals(perks.regenPerCon, 1);
  assertEquals(perks.regenPeriod, "hour");
  assertEquals(perks.senses, 2);
  assertEquals(perks.bloodSenses, 4);
  assertEquals(c.attrBonus.strength, 3);
  assertEquals(c.attrBonus.dexterity, 2);
  assertEquals(c.attrBonus.constitution, 2);
  // Hard to Kill 2, immortal, regeneration 1, basic supernatural sense.
  const htk = c.qualities.find((e) => e.slug === "hard-to-kill");
  assertEquals(htk?.level, 2);
  assert(c.qualities.some((e) => e.slug === "immortal"));
  assert(c.qualities.some((e) => e.slug === "regeneration"));
  assert(c.qualities.some((e) => e.slug === "supernatural-sense"));
});

Deno.test("vampires take one-fifth bullet damage", OPTS, () => {
  const c = vampire();
  assertEquals(bulletDivisor(c), 5);
  const out = resolveDamage({
    weapon: "pistol",
    strength: 3,
    successLevels: 2,
    bulletDivisor: bulletDivisor(c),
  });
  // 12 base + 2 SL = 14, no armour, divided by five and rounded down.
  assertEquals(out.afterSl, 14);
  assertEquals(out.final, 2);
  assertEquals(out.multiplier, 1);
});

Deno.test("bullet damage never drops below one point", OPTS, () => {
  const out = resolveDamage({
    weapon: "pistol",
    strength: 1,
    successLevels: 0,
    armor: {
      slug: "vest",
      name: "Vest",
      protection: { bash: 0, slash: 0, bullet: 10 },
      coverage: "Torso",
    },
    bulletDivisor: 5,
  });
  // 12 base - 10 armour = 2, divided by five would be nothing at all.
  assertEquals(out.afterArmor, 2);
  assertEquals(out.final, 1);
});

Deno.test("other weapons hurt vampires normally", OPTS, () => {
  const plain = resolveDamage({
    weapon: "knife",
    strength: 3,
    successLevels: 2,
  });
  const vamp = resolveDamage({
    weapon: "knife",
    strength: 3,
    successLevels: 2,
    bulletDivisor: 5,
  });
  assertEquals(vamp.final, plain.final);
});

Deno.test("regeneration is a constitution-sized block", OPTS, () => {
  const c = vampire();
  // Constitution 4 purchased + 2 from the Vampire package.
  assertEquals(regenAmount(c), 6);
  assertEquals(regenPeriod(c), "hour");
  c.qualities.find((e) => e.slug === "regeneration")!.level = 3;
  assertEquals(regenPeriod(c), "turn");
});

Deno.test("regeneration tiers cost 1, 3 and 6 points", OPTS, () => {
  assertEquals(traitCost("regeneration", 1), 1);
  assertEquals(traitCost("regeneration", 2), 3);
  assertEquals(traitCost("regeneration", 3), 6);
  // Tiers replace rather than add.
  const c = hero();
  c.qualities.push({ slug: "regeneration", level: 2, note: "" });
  assertEquals(qualitySpent(c), 3);
});

Deno.test("the vampire hears and smells better", OPTS, () => {
  const c = vampire();
  assertEquals(senseBonus(c), 2);
  const hunter = hero();
  assertEquals(senseBonus(hunter), 0);
  // Blood tracking is worth more, but only against the undead.
  const target = vampire();
  assertEquals(bloodTrackingBonus(c, target), 4);
  assertEquals(bloodTrackingBonus(c, hero()), 0);
  // The Blood Sense power buys the same bonus for anyone.
  hunter.qualities.push({ slug: "blood-sense", level: 1, note: "" });
  assertEquals(bloodTrackingBonus(hunter, target), 4);
});

Deno.test("starvation bites after two days", OPTS, () => {
  const c = vampire();
  c.daysSinceBlood = 2;
  assertEquals(starvationPenalty(c), { strength: 0, constitution: 0 });
  c.daysSinceBlood = 4;
  assertEquals(starvationPenalty(c), { strength: -2, constitution: -2 });
});

Deno.test("mesmerism is a resisted doubled-willpower contest", OPTS, () => {
  const actor = hero();
  const target = hero();
  // The target ties the actor and resists.
  const tie = resolveMesmerism(actor, target, 5, 5);
  assertEquals(tie.resisted, true);
  // The actor wins outright.
  const win = resolveMesmerism(actor, target, 9, 1);
  assertEquals(win.resisted, false);
  assertEquals(win.actorTotal, (4 * 2) + 9);
});

Deno.test("sexual and romantic commands are refused", OPTS, () => {
  assertEquals(forbiddenMesmerism("seduce her"), true);
  assertEquals(forbiddenMesmerism("kiss her"), true);
  assertEquals(forbiddenMesmerism("take her to bed"), true);
  assertEquals(forbiddenMesmerism("stand still"), false);
  assertEquals(forbiddenMesmerism("drop your weapon"), false);
});

Deno.test("vampire age tiers are a staff reference", OPTS, () => {
  assertEquals(VAMPIRE_AGES.length, 4);
  assertEquals(VAMPIRE_AGES[0].name, "Fledgling");
  assertEquals(VAMPIRE_AGES[0].powerCeiling, 7);
  assertEquals(VAMPIRE_AGES[0].centuries, 2);
  assertEquals(VAMPIRE_AGES[3].name, "Ancient");
  assertEquals(VAMPIRE_AGES[3].powerCeiling, null);
  assertEquals(VAMPIRE_AGES[3].centuries, 5);
});

Deno.test("a vampire is recognised as one", OPTS, () => {
  assertEquals(isVampire(vampire()), true);
  assertEquals(isVampire(hero()), false);
});

Deno.test("weapons keep their attack skills", OPTS, () => {
  assertEquals(weaponDef("pistol")?.skill, "gun-fu");
  assertEquals(weaponDef("sword")?.skill, "getting-medieval");
});

function assertExists<T>(v: T | undefined): asserts v is T {
  assert(v !== undefined);
}
