/** +fear, +conscious, +survival, +stabilize, +heal, +fall — fear and injury. */
import { addCmd } from "@ursamu/mush";
import type { IUrsamuSDK } from "@ursamu/mush";
import {
  dramaRemaining,
  slLabel,
  successLevels,
  TARGET,
} from "../src/rules.ts";
import {
  fearTotal,
  hasFastReaction,
  hasNervesOfSteel,
  panicFor,
} from "../src/fear.ts";
import {
  applyDamage,
  conLevel,
  consciousnessMod,
  fallDamage,
  harmPrompts,
  healAmount,
  type HealCare,
  maxLP,
  remainingLP,
  resistancePain,
  survivalBonus,
  survivalPenalty,
  woundPenalty,
} from "../src/injury.ts";
import { readChar } from "../src/types.ts";
import { markBenefits } from "../src/bonds.ts";
import { saveChar } from "./chargen.ts";

function d10(): number {
  return 1 + Math.floor(Math.random() * 10);
}

export function buildInjuryCmds() {
  addCmd({
    name: "+fear",
    pattern: /^\+fear(?:\/(\S+))?(?:\s+([+-]?\d+))?/i,
    lock: "connected",
    category: "Cinematic",
    help: `+fear[/switch] [<mod>]  — Willpower (doubled) Fear Test.

Switches:
  (none)    d10 + 2xWill + mod. 9+ holds it together; less: Panic Table.
  /horror   Grittier variant: Willpower not doubled.
  /strange  Face the strangest manifestations (Nerves of Steel rolls +4).

Modifiers (Director's call): vamp game face -1, hideous demon half its
negative Attractiveness, splatter -1 to -4, sudden encounter an extra -2.
Familiarity (3rd/4th encounter) clears the penalty.

Examples:
  +fear
  +fear -3`,
    exec: (u) => {
      const c = readChar(u.me.state);
      const sw = (u.cmd.args[0] ?? "").toLowerCase().trim();
      const mod = parseInt(u.cmd.args[1] ?? "0", 10) || 0;
      if (sw && sw !== "horror" && sw !== "strange") {
        u.send("Usage: +fear[/horror|/strange] [<mod>]");
        return;
      }
      const nerves = hasNervesOfSteel(c);
      if (nerves && sw !== "strange") {
        u.send("Nerves of Steel: you don't even blink. No Fear Test needed.");
        return;
      }
      const will = c.attrs.willpower;
      const total = fearTotal(d10(), will, {
        horror: sw === "horror",
        extra: mod,
        fastReaction: hasFastReaction(c),
        nervesBonus: sw === "strange" && nerves ? 4 : 0,
      });
      const who = u.util.displayName(u.me, u.me);
      const base = sw === "horror" ? `Will ${will}` : `2xWill ${2 * will}`;
      if (total >= TARGET) {
        u.send(
          `${who} Fear Test ${total} (d10 + ${base}` +
            (mod ? ` ${mod > 0 ? "+" : ""}${mod}` : "") +
            `): afraid, maybe — but acts normally.`,
        );
        return;
      }
      const panic = panicFor(total)!;
      u.send(
        `${who} Fear Test ${total}: %cr${panic.title}!%cn ${panic.detail}`,
      );
    },
  });

  addCmd({
    name: "+conscious",
    pattern: /^\+conscious$/i,
    lock: "connected",
    category: "Cinematic",
    help: `+conscious  — Consciousness Test at 0 Life Points or below.

Rolls d10 + Willpower + Constitution, -1 per negative Life Point
(+ Resistance (Pain) level). Pass: act normally (wound penalty still
applies); each new injury forces another Test.

Examples:
  +conscious
  +conscious`,
    exec: (u) => {
      const c = readChar(u.me.state);
      const rem = remainingLP(c);
      if (rem > 0) {
        u.send(`You are conscious (${rem} Life Points). No Test needed.`);
        return;
      }
      const total = d10() + c.attrs.willpower + c.attrs.constitution +
        consciousnessMod(c);
      const who = u.util.displayName(u.me, u.me);
      const dbd = dramaRemaining(c) > 0
        ? ` Death Before Drama: you may spend %cy+drama/okay%cn first.`
        : "";
      if (total >= TARGET) {
        const pen = woundPenalty(c);
        u.send(
          `${who} Consciousness Test ${total}: stays up! Acts normally` +
            (pen ? ` (wound penalty -${pen} still applies)` : "") +
            `. Further damage forces another Test.${dbd}`,
        );
      } else {
        u.send(
          `${who} Consciousness Test ${total}: %crblacks out.%cn` +
            ` (Drama Points can still save the scene.)${dbd}`,
        );
      }
    },
  });

  addCmd({
    name: "+survival",
    pattern: /^\+survival$/i,
    lock: "connected",
    category: "Cinematic",
    help: `+survival  — Survival Test at -10 Life Points or worse.

Rolls d10 + Willpower + Constitution, -1 per 10 LP below zero
(+ Hard to Kill level). Pass: you live — but re-test every minute at a
cumulative -1 until stabilized (+stabilize). Fail: death, with the
option of a Last Deed or Famous Last Words.

Examples:
  +survival
  +survival`,
    exec: (u) => {
      const c = readChar(u.me.state);
      const rem = remainingLP(c);
      if (rem > -10) {
        u.send(`You are not dying (${rem} Life Points). No Test needed.`);
        return;
      }
      const total = d10() + c.attrs.willpower + c.attrs.constitution +
        survivalPenalty(c) + survivalBonus(c);
      const who = u.util.displayName(u.me, u.me);
      const dbd = dramaRemaining(c) > 0
        ? ` Death Before Drama: you may spend %cy+drama/okay%cn first.`
        : "";
      if (total >= TARGET) {
        u.send(
          `${who} Survival Test ${total}: %cylives!%cn But slow death` +
            ` looms — Survival Tests repeat every minute at a cumulative` +
            ` -1 until someone lands an Intelligence + Doctor +stabilize.${dbd}`,
        );
      } else {
        u.send(
          `${who} Survival Test ${total}: %crdeath.%cn Take a Last Deed` +
            ` (act normally 1-2 Turns, no wound penalties) or Famous Last` +
            ` Words — or spend Drama Points (Death Before Drama).${dbd}`,
        );
      }
    },
  });

  addCmd({
    name: "+stabilize",
    pattern: /^\+stabilize\s+(.+)/i,
    lock: "connected",
    category: "Cinematic",
    help: `+stabilize <player>  — Intelligence + Doctor roll to stabilize the
dying. Any Success Level stops further Survival Tests for
this injury.

Examples:
  +stabilize Riley`,
    exec: async (u: IUrsamuSDK) => {
      const who = u.util.stripSubs(u.cmd.args[0]).trim();
      const target = await u.util.target(u.me, who, true);
      if (!target) {
        u.send("No such player.");
        return;
      }
      const tc = readChar(target.state);
      if (remainingLP(tc) > -10) {
        u.send(`${target.name} is not dying. No stabilization needed.`);
        return;
      }
      const c = readChar(u.me.state);
      const total = d10() + c.attrs.intelligence + (c.skills["doctor"] ?? 0);
      const sl = successLevels(total);
      if (sl < 1) {
        u.send(
          `Stabilization attempt ${total}: %crfails.%cn ${target.name}` +
            ` keeps bleeding out — try again.`,
        );
        return;
      }
      tc.stabilized = true;
      await u.db.modify(target.id, "$set", {
        "state.cinematic": { ...tc },
      });
      u.send(
        `Stabilization ${total} (${sl} SL, ${slLabel(sl)}):` +
          ` %cy${target.name} is stable%cn — no further Survival Tests.`,
      );
      u.send(
        `You feel hands staunching the bleeding. You are %cystable%cn.`,
        target.id,
      );
    },
  });

  addCmd({
    name: "+heal",
    pattern: /^\+heal(?:\/(\S+))?(?:\s+(\d+))?/i,
    lock: "connected",
    category: "Cinematic",
    help: `+heal[/care] <n>  — Recover over n days of rest.

Care:
  (none)         1 Life Point per day, unaided.
  /medical       1 per Constitution level per day under medical care.
  /supernatural  1 per Constitution level per hour (fast healers only).

Examples:
  +heal 3
  +heal/medical 2`,
    exec: async (u) => {
      const c = readChar(u.me.state);
      const sw = (u.cmd.args[0] ?? "").toLowerCase().trim();
      const units = parseInt(u.cmd.args[1] ?? "", 10);
      const care =
        (sw === "medical" || sw === "supernatural" ? sw : "none") as HealCare;
      if ((sw && care === "none") || !units || units < 1) {
        u.send("Usage: +heal[/medical|/supernatural] <days>");
        return;
      }
      if ((c.damage ?? 0) <= 0) {
        u.send("You are already at full Life Points.");
        return;
      }
      const got = healAmount(c, units, care);
      c.damage = Math.max(0, (c.damage ?? 0) - got);
      if (remainingLP(c) > -10) c.stabilized = false;
      await saveChar(u, c);
      const unit = care === "supernatural" ? "hour" : "day";
      u.send(
        `${units} ${unit}${units > 1 ? "s" : ""} of rest` +
          (care === "none" ? "" : ` (${care} care, Con ${conLevel(c)})`) +
          `: recovered %cy${got}%cn Life Points —` +
          ` ${remainingLP(c)} / ${maxLP(c)}.`,
      );
    },
  });

  addCmd({
    name: "+fall",
    pattern: /^\+fall\s+(\d+)/i,
    lock: "connected",
    category: "Cinematic",
    help:
      `+fall <yards>  — Falling damage, 3 Bash per yard over the first. Rolls Dexterity + Acrobatics to break the fall: each Success
Level shaves a yard off. Tops out at 50 yards (150 LP).

Examples:
  +fall 6`,
    exec: async (u) => {
      const c = readChar(u.me.state);
      const yards = parseInt(u.cmd.args[0], 10);
      if (!yards || yards < 1) {
        u.send("Usage: +fall <yards>");
        return;
      }
      const who = u.util.displayName(u.me, u.me);
      if (yards <= 1) {
        u.send(`${who} shrugs off a ${yards}-yard fall. No damage.`);
        return;
      }
      const total = d10() + c.attrs.dexterity + (c.skills["acrobatics"] ?? 0);
      const sl = successLevels(total);
      const dmg = fallDamage(yards, sl);
      const r = applyDamage(c, dmg);
      await saveChar(u, c);
      const prompts = harmPrompts(c, r).join(" ");
      u.send(
        `${who} falls ${yards} yards — break-fall ${total} (${sl} SL):` +
          ` %cr${dmg}%cn Bash. Life Points ${r.rem} / ${r.max}.` +
          (prompts ? ` ${prompts}` : ""),
      );
    },
  });
}
