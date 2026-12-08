/** +sense / +mask — Power Sensing and Masking commands (supplement Ch.8). */
import { addCmd } from "@ursamu/mush";
import type { IUrsamuSDK } from "@ursamu/mush";
import { POWERS } from "../src/data.ts";
import { bondedTogether } from "../src/bonds.ts";
import { bestSense } from "../src/senses.ts";
import {
  ASPECTS,
  d10,
  detectScan,
  effectiveMaskLevel,
  hasPower,
  isIntrusive,
  isMasking,
  maskedAspects,
  maskLevel,
  powerUse,
  type RangeBand,
  resolvePassive,
  resolveSense,
  temporaryMask,
} from "../src/sensing.ts";
import { type ICinChar, readChar } from "../src/types.ts";
import { saveChar } from "./chargen.ts";

const ALPHA = ["alpha-i", "alpha-ii", "alpha-iii"];
const REQUIRE: Record<string, string> = {
  "master": "master-vampire",
  "alpha": "alpha-i",
};

const RANGES: RangeBand[] = ["same-room", "adjacent", "floor", "barrier"];

function ownedSenses(c: ICinChar): string[] {
  return c.qualities
    .map((e) => e.slug)
    .filter((s) => POWERS.some((p) => p.slug === s));
}

/** Parse "+sense <who>/<switch>" into a target and options. */
function parseArg(raw: string): {
  who: string;
  range: RangeBand;
  passive: boolean;
} {
  const [whoPart, swPart] = raw.trim().split("/");
  const sw = (swPart ?? "").trim().toLowerCase();
  const range = (RANGES.find((r) => r === sw) ?? "same-room") as RangeBand;
  return { who: (whoPart ?? "").trim(), range, passive: sw === "passive" };
}

async function doSense(
  u: IUrsamuSDK,
  sensor: ICinChar,
  raw: string,
): Promise<void> {
  const { who, range, passive } = parseArg(raw);
  if (!who) {
    const sense = bestSense(ownedSenses(sensor));
    if (!sense) {
      u.send(
        "You have no supernatural sense. Buy Supernatural Sense, The Sight," +
          " or Insight — see %ch+help sensing%cn.",
      );
      return;
    }
    const passive = resolvePassive(sensor);
    u.send(`%ch+sense%cn ${passive.message}`);
    return;
  }
  if (who.toLowerCase() === "undead") {
    if (!hasPower(sensor, "necromancer")) {
      u.send("%crRequires the Necromancer quality.%cn");
      return;
    }
    u.send(
      `Necromantic search: the usual undead signatures press at the` +
        ` edges of the scene. No specific target identified — use` +
        ` %ch+sense <character>%cn.`,
    );
    return;
  }
  const sense = bestSense(ownedSenses(sensor));
  if (!sense) {
    u.send(
      "You have no supernatural sense. Buy Supernatural Sense, The Sight," +
        " or Insight — see %ch+help sensing%cn.",
    );
    return;
  }
  const target = await u.util.target(u.me, who, true);
  if (!target) {
    u.send("No such character.");
    return;
  }
  const tc = readChar(target.state);
  const use = powerUse(tc);
  const name = u.util.displayName(target, u.me);
  if (passive) {
    const p = resolvePassive(sensor, { target: tc });
    u.send(`%ch+sense%cn ${name}: ${p.message}`);
    return;
  }
  const result = resolveSense(
    sensor,
    tc,
    d10(),
    isMasking(tc) ? d10() : 0,
    {
      range,
      powerUse: use,
      intrusive: !!sense.intrusive,
      bonded: bondedTogether(sensor, tc),
      senseSlug: sense.slug,
    },
  );
  u.send(
    `%ch+sense%cn ${name}: ${result.message}` +
      (result.masked ? ` %cy(Mask contest: ${result.verdict})%cn` : ""),
  );
  // supplement Ch.8: an intrusive examination, or one that penetrated the Mask,
  // may alert the target.
  if (!passive && isIntrusive(!!sense.intrusive, result.verdict)) {
    if (detectScan(result.sensorTotal, tc, d10())) {
      u.send(
        `You sense supernatural attention — something is examining you.`,
        target.id,
      );
    }
  }
}

async function doMask(
  u: IUrsamuSDK,
  c: ICinChar,
  sw: string,
  rest: string,
): Promise<void> {
  const lvl = maskLevel(c);
  const save = () => saveChar(u, c);
  if (!sw) {
    const temp = temporaryMask(c);
    u.send(
      `Mask: ${isMasking(c) ? "%cgON%cn" : "%coOFF%cn"}` +
        ` (level ${effectiveMaskLevel(c)})   Aspects: ` +
        `${c.mask.aspects.join(", ") || "none"}` +
        `   Power use: ${powerUse(c)}` +
        (temp ? `   Temporary: ${temp}` : "") +
        `\nSurface impression: ${c.mask.impression || "(none set)"}` +
        (c.mask.falseImpression
          ? `\nFalse Mask: ${c.mask.falseImpression}`
          : ""),
    );
    return;
  }
  if (sw === "on" || sw === "off") {
    if (sw === "on" && lvl < 1) {
      u.send("%crRequires Mask 1+.%cn");
      return;
    }
    c.mask.active = sw === "on";
    await save();
    u.send(`Mask ${sw === "on" ? "%cgactivated%cn" : "%codropped%cn"}.`);
    return;
  }
  if (sw === "set") {
    c.mask.impression = rest.slice(0, 60);
    await save();
    u.send(`Surface impression set: ${c.mask.impression || "(none)"}`);
    return;
  }
  if (sw === "false") {
    if (!hasPower(c, "false-mask")) {
      u.send("%crRequires False Mask.%cn");
      return;
    }
    if (maskLevel(c) < 2) {
      u.send("%crFalse Mask requires Mask 2+.%cn");
      return;
    }
    c.mask.falseImpression = rest.slice(0, 60);
    await save();
    u.send(
      `False Mask projects: %cy${c.mask.falseImpression || "(none)"}%cn.`,
    );
    return;
  }
  if (sw === "use") {
    const level = rest.trim().toLowerCase();
    const allowed = ["passive", "minor", "obvious", "major", "extreme"];
    if (!allowed.includes(level)) {
      u.send(`Usage: +mask/use=<${allowed.join("|")}>`);
      return;
    }
    c.mask.powerUse = level as "passive";
    await save();
    u.send(`Power use set: %cy${level}%cn.`);
    return;
  }
  if (!(ASPECTS as readonly string[]).includes(sw)) {
    u.send(
      `Usage: +mask[/on|off|${
        ASPECTS.join("|")
      }|set=<desc>|false=<desc>|use=<level>]`,
    );
    return;
  }
  const req = REQUIRE[sw];
  if (req) {
    const ok = req === "alpha-i"
      ? ALPHA.some((a) => hasPower(c, a))
      : hasPower(c, req);
    if (!ok) {
      u.send(
        `%cr${
          sw === "master"
            ? "Requires Master Vampire (Veil the Master)."
            : "Requires Alpha (Quiet Beast)."
        }%cn`,
      );
      return;
    }
  }
  const i = c.mask.aspects.indexOf(sw);
  if (i >= 0) c.mask.aspects.splice(i, 1);
  else c.mask.aspects.push(sw);
  await save();
  u.send(
    `Mask aspect ${i >= 0 ? "dropped" : "concealed"}: ` +
      `%cy${sw}%cn.`,
  );
}

export function buildSenseCmds() {
  addCmd({
    name: "+sense",
    pattern: /^\+sense(?:\s+([\s\S]+))?$/i,
    lock: "connected",
    category: "Cinematic",
    help: `+sense [<character>[/<switch>]]  — Supernatural sensing.

A character needs Supernatural Sense, The Sight, or Insight to read
auras. Sensing reveals impressions, never a character sheet.

Switches:
  (none)              Broad awareness of the current scene.
  /passive            Passive observation of one target.
  /adjacent           Target is in an adjacent room (-1).
  /floor              Target is a floor away (-2).
  /barrier            A major barrier blocks the view (-2).

Examples:
  +sense
  +sense Michelle
  +sense Michelle/adjacent
  +sense undead          (Necromancer only)`,
    exec: async (u) => {
      const sensor = readChar(u.me.state);
      await doSense(
        u,
        sensor,
        u.util.stripSubs(u.cmd.args[0] ?? ""),
      );
    },
  });

  addCmd({
    name: "+mask",
    pattern: /^\+mask(?:\/(\w+))?(?:=(.*))?$/i,
    lock: "connected",
    category: "Cinematic",
    help: `+mask[/<switch>]  — Power masking.

Switches:
  (none)          Show masking state.
  /on|/off        Activate or drop the Mask (needs Mask 1+).
  /nature         Toggle concealing supernatural type.
  /power          Toggle concealing strength.
  /master         Conceal Master status (Veil the Master).
  /alpha          Suppress Alpha presence (Quiet Beast).
  /set=<text>     Set permitted surface impression.
  /false=<text>   Fabricated signature (False Mask, needs Mask 2+).
  /use=<level>    Current power use: passive|minor|obvious|major|
                  extreme. A visible power use weakens the Mask.

Examples:
  +mask/on
  +mask/master
  +mask/set=an ordinary young vampire
  +mask/false=a mundane occult practitioner
  +mask/use=obvious`,
    exec: async (u) => {
      const c = readChar(u.me.state);
      await doMask(
        u,
        c,
        (u.cmd.args[0] ?? "").toLowerCase(),
        u.util.stripSubs(u.cmd.args[1] ?? "").trim(),
      );
    },
  });
}
