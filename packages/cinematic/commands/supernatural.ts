/** +animate / +reserve — Animator and bond mechanics (supplement Ch.5, Ch.7). */
import { addCmd } from "@ursamu/mush";
import type { IUrsamuSDK } from "@ursamu/mush";
import { d10 } from "../src/sensing.ts";
import {
  animationLevel,
  DEATH_RATINGS,
  type DeathRating,
  massAnimationPenalty,
  massAnimationSafe,
  resolveRaising,
} from "../src/animator.ts";
import { sharedPowerReserve } from "../src/bonds.ts";
import { type ICinChar, readChar } from "../src/types.ts";
import { saveChar } from "./chargen.ts";

function isAnimator(c: ICinChar): boolean {
  return c.template?.toLowerCase() === "animator" ||
    c.qualities.some((e) => e.slug === "animator");
}

async function doAnimate(
  u: IUrsamuSDK,
  c: ICinChar,
  rest: string,
): Promise<void> {
  if (!isAnimator(c)) {
    u.send("%crRequires the Animator template.%cn");
    return;
  }
  const lvl = animationLevel(c);
  if (lvl < 1) {
    u.send("%crRequires Animation 1+.%cn");
    return;
  }
  const m = rest.match(/^([^=\s]+)(?:\s*=\s*([1-6]))?$/);
  if (!m) {
    u.send("Usage: +animate <remains>[=<death rating 1-6>]");
    return;
  }
  const dr = (parseInt(m[2] ?? "1", 10) || 1) as DeathRating;
  const target = await u.util.target(u.me, m[1], true);
  if (!target) {
    u.send("No such remains.");
    return;
  }
  const roll = d10();
  const out = resolveRaising(c, dr, roll);
  const safe = massAnimationSafe(c);
  const penalty = massAnimationPenalty(lvl, safe + 1);
  u.send(
    `Raising ${u.util.displayName(target, u.me)}: ` +
      `Willpower ${c.attrs.willpower} + Animation ${lvl} + ${roll} = ` +
      `%cy${out.total}%cn against ${out.difficulty} ` +
      `(Death Rating ${dr}: ${DEATH_RATINGS[dr]}).`,
  );
  if (!out.success) {
    u.send("%crThe remains do not answer.%cn");
    return;
  }
  u.send(`%cgThe remains rise.%cn ${out.control}`);
  u.send(
    `Mass Animation: safe capacity ${safe}` +
      (penalty < 0 ? `, first doubling band ${penalty}.` : "."),
  );
  // Mark the remains as a zombie so the sheet and senses can see it.
  await u.attr.set(target.id, "kind", "zombie");
  await u.attr.set(target.id, "slug", "zombie");
  await u.attr.set(target.id, "equipped", "0");
  u.send(`${u.util.displayName(target, u.me)} is now a zombie.`);
}

async function doReserve(
  u: IUrsamuSDK,
  c: ICinChar,
): Promise<void> {
  const players = await u.db.search({ flags: /player/i });
  const bondSlugs = [
    "human-servant-bond",
    "animal-servant",
    "triumvirate",
    "pack-bond",
  ];
  const mine = c.qualities.map((e) => e.slug).filter((s) =>
    bondSlugs.includes(s)
  );
  const group = players.filter((p) => {
    if (p.id === u.me.id) return true;
    const pc = readChar(p.state);
    return pc.qualities.some((e) => mine.includes(e.slug));
  });
  const wills = group.map((p) => readChar(p.state).attrs.willpower ?? 0);
  const reserve = sharedPowerReserve(wills);
  u.send(
    `Shared Power Reserve: ${reserve} ` +
      `(floor of combined Willpower ${wills.reduce((a, b) => a + b, 0)} / 2)` +
      ` across ${group.length} bonded member(s).`,
  );
  u.send(
    "Spending conversions and recovery are not settled by the rules yet —" +
      " ask staff.",
  );
}

export function buildSupernaturalCmds() {
  addCmd({
    name: "+animate",
    pattern: /^\+animate(?:\s+(.+))?$/i,
    lock: "connected",
    category: "Cinematic",
    help:
      `+animate <remains>[=<death rating>]  — Raise the dead (supplement Ch.5).

Rolls Willpower + Animation + 1d10 against 9 + Death Rating.
Death Rating 1 is recently dead, 6 is a plot-level case. Mass
Animation: safe capacity is your Animation rating, each doubling
band past it costs a further -1.

Examples:
  +animate corpse
  +animate corpse=3`,
    exec: async (u) => {
      const c = readChar(u.me.state);
      await doAnimate(
        u,
        c,
        u.util.stripSubs(u.cmd.args[0] ?? "").trim(),
      );
    },
  });

  addCmd({
    name: "+reserve",
    pattern: /^\+reserve$/i,
    lock: "connected",
    category: "Cinematic",
    help:
      `+reserve  — Shared Power Reserve for your bond group (supplement Ch.7).

Equal to floor(combined Willpower / 2) across everyone bonded to
you. Spending conversions are not settled by the rules yet.

Examples:
  +reserve`,
    exec: async (u) => {
      const c = readChar(u.me.state);
      await doReserve(u, c);
    },
  });
}
