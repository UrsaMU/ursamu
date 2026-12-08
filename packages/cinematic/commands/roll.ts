/** +roll and +drama — dice and Drama Points. */
import { addCmd } from "@ursamu/mush";
import { formatManeuvers, formatRoll } from "../src/tables.ts";
import { resolveAttr, resolveSkill } from "../src/resolve.ts";
import { BFD_COSTS, slLabel, successLevels } from "../src/rules.ts";
import {
  applyAward,
  awardDramaEvent,
  DRAMA_EVENTS,
  DRAMA_PLOT_AWARD,
  dramaBlocked,
  FURY_COST,
  hasBigDamnHero,
  heroLevel,
  xpCostPerDP,
} from "../src/drama.ts";
import { type ICinChar, readChar } from "../src/types.ts";
import { skillTotal } from "../src/species.ts";
import { saveChar } from "./chargen.ts";
import { isStaff } from "./staff.ts";

function d10(): number {
  return 1 + Math.floor(Math.random() * 10);
}

export function resolveRoll(
  roll: number,
  modifiers: number,
) {
  const total = roll + modifiers;
  const sl = successLevels(total);
  return { roll, modifiers, total, sl, label: slLabel(sl) };
}

/** Compute roll total from char — exported for tests. */
export function rollTotal(
  c: ICinChar,
  attr: string,
  skill: string,
  roll: number,
  extra = 0,
): number {
  const a = c.attrs[attr as keyof typeof c.attrs] ?? 0;
  // Species traits add to the effective skill (supplement Ch.4).
  const s = skillTotal(c, skill);
  return roll + a + s + extra;
}

export function buildRollCmds() {
  addCmd({
    name: "+roll",
    pattern: /^\+roll(?:\s+(\S+))?(?:\s+(\S+))?(?:\s+([+-]\d+))?/i,
    lock: "connected",
    category: "Cinematic",
    help: `+roll <attr> [<skill>] [<+/-mod>]  — D10 + attr + skill.

Examples:
  +roll dexterity kung-fu
  +roll intelligence occultism +2`,
    exec: async (u) => {
      const c = readChar(u.me.state);
      const attrRaw = (u.cmd.args[0] ?? "").toLowerCase();
      const mod = parseInt(u.cmd.args[2] ?? "0", 10) || 0;
      const attr = resolveAttr(attrRaw);
      if (!attr) {
        u.send("Usage: +roll <attr> [<skill>] [<+/-mod>]");
        return;
      }
      const skillRaw = (u.cmd.args[1] ?? "").trim();
      const m = skillRaw && !/^[+-]/.test(skillRaw)
        ? resolveSkill(skillRaw)
        : null;
      if (m && "error" in m) {
        u.send(`%cr${m.error}%cn`);
        return;
      }
      const skill = m && "slug" in m ? m.slug : "";
      const notes: string[] = [];
      let extra = mod;
      if (c.aidBonus) {
        extra += 10;
        c.aidBonus = false;
        notes.push("heroic aid +10");
        await saveChar(u, c);
      }
      if (c.grief) {
        extra -= 2;
        notes.push("grief -2");
      }
      const r = resolveRoll(d10(), rollTotal(c, attr, skill, 0, extra));
      u.send(
        formatRoll(
          u.util.displayName(u.me, u.me),
          attr,
          skill,
          r,
        ) + (notes.length ? ` (%cy${notes.join(", ")}%cn)` : ""),
      );
    },
  });

  addCmd({
    name: "+drama",
    pattern: /^\+drama(?:\/(\S+))?(?:\s+(.*))?$/i,
    lock: "connected",
    category: "Cinematic",
    help: `+drama[/<use>]  — Spend a Drama Point.

Switches:
  (none)     Show remaining Drama Points.
  /heroic    Heroic Feat: +10 to one roll or damage (one per Turn).
  /okay      I Think I'm Okay: heal half damage (repeatable).
  /twist     Plot Twist: once/session break (Director adjudicates).
  /fury      Righteous Fury: 2 pts, +5 all attacks for the fight.
  /calm      Stand down from Righteous Fury.
  /return <when>  Back From the Dead: season (1) / episode (5) /
             now (10). Shortfalls become debt, repaid from awards.
  /aid <player>   Lend +10 to their next roll (Hero quality;
             Big Damn Hero also halves their damage).
  /buy [<n>]      XP for Drama Points (White Hat 1:1, else 2:1).
  /grief [<player>]  Mark grief (self; staff may mark others).
  /console <player>  Talk down the grief-stricken (White Hat role).
  /award <p>=<n>  Grant points (admin+; pays debts first).

Examples:
  +drama
  +drama/heroic
  +drama/return now
  +drama/award Riley=rp`,
    exec: async (u) => {
      const c = readChar(u.me.state);
      const sw = (u.cmd.args[0] ?? "").toLowerCase().trim();
      const rest = u.util.stripSubs(u.cmd.args[1] ?? "").trim();
      const left = Math.max(0, c.dramaPoints - c.dramaSpent);
      if (!sw) {
        const debt = c.dramaDebt > 0 ? ` (debt %cr${c.dramaDebt}%cn)` : "";
        u.send(`Drama Points: %cy${left}%cn.${debt}`);
        return;
      }
      if (sw === "award") {
        if (!isStaff(u)) {
          u.send("Permission denied.");
          return;
        }
        const [who, amtRaw] = rest.split("=");
        const target = await u.util.target(u.me, who?.trim() ?? "", true);
        const ev = (amtRaw ?? "").trim().toLowerCase();
        if (!target || !ev) {
          u.send(
            `Usage: +drama/award <player>=<${DRAMA_EVENTS.join("|")}|plot>`,
          );
          return;
        }
        const tc = readChar(target.state);
        // A raw number is a direct staff award and may exceed the cap.
        const raw = parseInt(ev, 10);
        if (raw >= 1) {
          const split = applyAward(tc, raw);
          await u.db.modify(target.id, "$set", {
            "state.cinematic": { ...tc },
          });
          const owed = split.toDebt > 0
            ? ` (%cy${split.toDebt}%cn to resurrection debt)`
            : "";
          u.send(
            `${target.name} awarded %cy${raw}%cn Drama Points ` +
              `(staff award — outside the weekly cap).${owed}`,
          );
          u.send(`You gained %cy${raw}%cn Drama Points.${owed}`, target.id);
          return;
        }
        if (![...DRAMA_EVENTS, DRAMA_PLOT_AWARD].includes(ev)) {
          u.send(
            `Qualifying events: ${DRAMA_EVENTS.join(", ")}` +
              ` (and ${DRAMA_PLOT_AWARD} for a staff plot award).`,
          );
          return;
        }
        const out = awardDramaEvent(tc, ev);
        await u.db.modify(target.id, "$set", {
          "state.cinematic": { ...tc },
        });
        const debtNote = tc.dramaDebt > 0
          ? ` (%cy${tc.dramaDebt}%cn to resurrection debt)`
          : "";
        u.send(
          `${target.name} awarded %cy${out.granted}%cn Drama Points ` +
            `for ${ev}.${out.note}${debtNote}`,
        );
        u.send(
          `You gained %cy${out.granted}%cn Drama Points.${out.note}`,
          target.id,
        );
        return;
      }
      if (sw === "grief") {
        if (rest && !isStaff(u)) {
          u.send("Permission denied.");
          return;
        }
        const target = rest ? await u.util.target(u.me, rest, true) : u.me;
        if (!target) {
          u.send("No such player.");
          return;
        }
        const tc = rest ? readChar(target.state) : c;
        tc.grief = true;
        if (rest) {
          await u.db.modify(target.id, "$set", {
            "state.cinematic": { ...tc },
          });
          u.send(`${target.name} is %crgrief-stricken%cn.`);
          u.send(
            `Tragedy strikes. You are %crgrief-stricken%cn: -2 to all` +
              ` rolls, no feats/twists/fury until talked down.`,
            target.id,
          );
        } else {
          await saveChar(u, c);
          u.send(
            `You are %crgrief-stricken%cn: -2 to all rolls, no feats/` +
              `twists/fury until talked down (+drama/console).`,
          );
        }
        return;
      }
      if (sw === "console") {
        const target = await u.util.target(u.me, rest, true);
        if (!target) {
          u.send("Usage: +drama/console <player>");
          return;
        }
        const tc = readChar(target.state);
        if (!tc.grief) {
          u.send(`${target.name} is not grief-stricken.`);
          return;
        }
        tc.grief = false;
        await u.db.modify(target.id, "$set", {
          "state.cinematic": { ...tc },
        });
        const whitehat = c.type === "whitehat" ? " (White Hat support)" : "";
        u.send(
          `You talk ${target.name} back from the edge${whitehat}.`,
        );
        u.send(
          `Someone talks you back from the edge. The grief lifts.`,
          target.id,
        );
        return;
      }
      if (sw === "aid") {
        if (heroLevel(c) < 1) {
          u.send("You lack the Hero quality needed to lend aid.");
          return;
        }
        const target = await u.util.target(u.me, rest, true);
        if (!target) {
          u.send("Usage: +drama/aid <player>");
          return;
        }
        const tc = readChar(target.state);
        tc.aidBonus = true;
        let bdh = "";
        if (hasBigDamnHero(c) && (tc.damage ?? 0) > 0) {
          tc.damage = Math.max(0, tc.damage - Math.ceil(tc.damage / 2));
          bdh = " Their wounds halve at your nod.";
        }
        await u.db.modify(target.id, "$set", {
          "state.cinematic": { ...tc },
        });
        u.send(`${target.name} gains %cy+10%cn on their next roll.${bdh}`);
        u.send(
          `A hero's nod steadies you: %cy+10%cn on your next roll.${bdh}`,
          target.id,
        );
        return;
      }
      if (sw === "buy") {
        const n = parseInt(rest || "1", 10);
        if (!n || n < 1) {
          u.send("Usage: +drama/buy [<n>]");
          return;
        }
        const rate = xpCostPerDP(c);
        const cost = n * rate;
        const avail = (c.xpEarned ?? 0) - (c.xpSpent ?? 0);
        if (avail < cost) {
          u.send(
            `Need ${cost} XP (${rate}/point); you have ${avail} available.`,
          );
          return;
        }
        c.xpSpent = (c.xpSpent ?? 0) + cost;
        c.dramaPoints += n;
        await saveChar(u, c);
        u.send(`Spent ${cost} XP: %cy${n}%cn Drama Points gained.`);
        return;
      }
      if (sw === "return") {
        const when = rest.toLowerCase();
        const cost = when === "season" || when === "next-season"
          ? BFD_COSTS.nextSeason
          : when === "episode" || when === "next-episode"
          ? BFD_COSTS.nextEpisode
          : when === "now" || when === "same-episode"
          ? BFD_COSTS.sameEpisode
          : 0;
        if (!cost) {
          u.send("Usage: +drama/return <season|episode|now>");
          return;
        }
        if (left >= cost) {
          c.dramaSpent += cost;
          await saveChar(u, c);
          u.send(
            `Back From the Dead (%cy${cost}%cn): work out the return` +
              ` with your Director — miracle, ghost, greater power.`,
          );
        } else {
          const debt = cost - left;
          c.dramaSpent += left;
          c.dramaDebt = (c.dramaDebt ?? 0) + debt;
          await saveChar(u, c);
          u.send(
            `Back From the Dead: spent %cy${left}%cn now, %cr${debt}%cn` +
              ` owed in installments from future awards.`,
          );
        }
        return;
      }
      if (left < 1 && sw !== "calm") {
        u.send("%crNo Drama Points left.%cn");
        return;
      }
      if (sw === "heroic" || sw === "okay" || sw === "twist") {
        const kind = sw === "heroic" ? "feat" : sw === "twist" ? "twist" : null;
        if (kind) {
          const blocked = dramaBlocked(c, kind);
          if (blocked) {
            u.send(`%cr${blocked}%cn`);
            return;
          }
        }
        c.dramaSpent += 1;
        if (sw === "okay") {
          c.damage = Math.max(0, c.damage - Math.ceil(c.damage / 2));
        }
        await saveChar(u, c);
        u.send(
          sw === "heroic"
            ? `Heroic Feat: %cy+10%cn to one roll or damage (one per Turn).`
            : sw === "okay"
            ? `I Think I'm Okay: damage halved, round in your favor.`
            : `Plot Twist spent. The Director adjudicates the break —` +
              ` if none is possible, the point is refunded.`,
        );
        return;
      }
      if (sw === "fury") {
        const blocked = dramaBlocked(c, "fury");
        if (blocked) {
          u.send(`%cr${blocked}%cn`);
          return;
        }
        if (left < FURY_COST) {
          u.send(
            `Righteous Fury costs ${FURY_COST} Drama Points;` +
              ` you have ${left}.`,
          );
          return;
        }
        c.dramaSpent += FURY_COST;
        c.fury = true;
        await saveChar(u, c);
        u.send(
          `Righteous Fury: %cy+5%cn to all attacks for the fight` +
            ` (stacks with Heroic Feats). +drama/calm to stand down.`,
        );
        return;
      }
      if (sw === "calm") {
        if (!c.fury) {
          u.send("You are not furious.");
          return;
        }
        c.fury = false;
        await saveChar(u, c);
        u.send("The fury passes. You stand down.");
        return;
      }
      u.send("Unknown use. Try /heroic, /okay, /twist, /fury, or /return.");
    },
  });
}

export function buildManeuversCmd() {
  addCmd({
    name: "+maneuvers",
    pattern: /^maneuvers$|^\+maneuvers$/i,
    lock: "connected",
    category: "Cinematic",
    help: `+maneuvers  — Combat maneuver quick reference.

Examples:
  +maneuvers
  +maneuvers`,
    exec: (u: { send: (m: string) => void }) => {
      u.send(formatManeuvers());
    },
  });
}
