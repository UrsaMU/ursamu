/** Chapter 9 Drama Points and advancement (Anita Blake supplement). */
import { assert, assertEquals } from "@std/assert";

import {
  awardDramaEvent,
  DRAMA_EVENTS,
  DRAMA_PLOT_AWARD,
  DRAMA_WEEKLY_CAP,
  weekKey,
} from "../src/drama.ts";
import {
  awardXpEvent,
  monthKey,
  XP_EVENTS,
  XP_MONTHLY_MAX,
  XP_PER_MONTH,
} from "../src/xp.ts";
import { blankChar, type ICinChar } from "../src/types.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

function c(): ICinChar {
  const x = blankChar();
  x.type = "hero";
  x.attrs.willpower = 4;
  return x;
}

Deno.test("a qualifying event is worth one drama point", OPTS, () => {
  assertEquals(DRAMA_EVENTS.length, 5);
  for (const ev of DRAMA_EVENTS) {
    const x = c();
    const out = awardDramaEvent(x, ev);
    assertEquals(out.granted, 1);
    assertEquals(x.dramaPoints, 1);
  }
});

Deno.test("the weekly cap is three points", OPTS, () => {
  const x = c();
  awardDramaEvent(x, "rp");
  awardDramaEvent(x, "drawback");
  const third = awardDramaEvent(x, "sacrifice");
  assertEquals(third.granted, 1);
  const fourth = awardDramaEvent(x, "complication");
  assertEquals(fourth.granted, 0);
  assert(fourth.note.includes("weekly cap"));
  assertEquals(x.dramaPoints, DRAMA_WEEKLY_CAP);
});

Deno.test("a staff plot award may exceed the cap", OPTS, () => {
  const x = c();
  for (let i = 0; i < 5; i++) awardDramaEvent(x, "rp");
  assertEquals(x.dramaPoints, DRAMA_WEEKLY_CAP);
  const plot = awardDramaEvent(x, DRAMA_PLOT_AWARD);
  assertEquals(plot.granted, 1);
  assertEquals(x.dramaPoints, DRAMA_WEEKLY_CAP + 1);
  assert(plot.note.includes("outside the weekly cap"));
});

Deno.test("the weekly cap resets on a new week", OPTS, () => {
  const x = c();
  for (let i = 0; i < 4; i++) awardDramaEvent(x, "rp");
  assertEquals(x.dramaPoints, DRAMA_WEEKLY_CAP);
  // A different week key starts a fresh allowance.
  const last = new Date();
  last.setUTCDate(last.getUTCDate() + 7);
  const out = awardDramaEvent(x, "rp", last);
  assertEquals(out.granted, 1);
  assert(weekKey(last) !== weekKey());
});

Deno.test(
  "xp is two per month plus one each for plot and conclusion",
  OPTS,
  () => {
    assertEquals(XP_PER_MONTH, 2);
    assertEquals(XP_EVENTS.length, 3);
    const x = c();
    assertEquals(awardXpEvent(x, "month").granted, 2);
    assertEquals(awardXpEvent(x, "plot").granted, 1);
    const conclusion = awardXpEvent(x, "conclusion");
    assertEquals(conclusion.granted, 1);
    assertEquals(x.xpEarned, 4);
  },
);

Deno.test("the monthly xp maximum is four", OPTS, () => {
  const x = c();
  awardXpEvent(x, "month");
  awardXpEvent(x, "plot");
  // Three points awarded: one more fits, the next does not.
  const partial = awardXpEvent(x, "month");
  assertEquals(partial.granted, 1);
  const over = awardXpEvent(x, "plot");
  assertEquals(over.granted, 0);
  assert(over.note.includes("monthly maximum"));
  assertEquals(x.xpEarned, XP_MONTHLY_MAX);
});

Deno.test("the monthly cap resets on a new month", OPTS, () => {
  const x = c();
  awardXpEvent(x, "month");
  awardXpEvent(x, "month");
  const next = new Date();
  next.setUTCMonth(next.getUTCMonth() + 1);
  const out = awardXpEvent(x, "month", next);
  assertEquals(out.granted, 2);
  assert(monthKey(next) !== monthKey());
});
