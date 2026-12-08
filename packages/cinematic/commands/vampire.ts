/** +regen / +mesmerize / +feed / +dream — vampire rules (supplement Ch.3). */
import { addCmd } from "@ursamu/mush";
import type { IUrsamuSDK } from "@ursamu/mush";
import { hasPower } from "../src/sensing.ts";
import { VAMPIRE_AGES } from "../src/data.ts";
import { type ICinChar, readChar } from "../src/types.ts";
import { saveChar } from "./chargen.ts";
import {
  animalsCallable,
  resolveMassMesmerism,
} from "../src/vampire-powers.ts";
import {
  forbiddenMesmerism,
  regenAmount,
  regenPeriod,
  resolveMesmerism,
  rollD10,
  starvationPenalty,
} from "../src/vampire.ts";
import { applyDamage } from "../src/injury.ts";
import { maxLP, remainingLP } from "../src/injury.ts";

async function doRegen(u: IUrsamuSDK, c: ICinChar): Promise<void> {
  const amount = regenAmount(c);
  if (amount < 1) {
    u.send("%crYou do not regenerate.%cn");
    return;
  }
  const period = regenPeriod(c);
  const max = maxLP(c);
  const now = remainingLP(c);
  const healed = Math.min(amount, Math.max(0, max - now));
  if (healed <= 0) {
    u.send("You are already whole.");
    return;
  }
  c.damage = Math.max(0, c.damage - healed);
  await saveChar(u, c);
  u.send(
    `You regenerate %cg${healed}%cn Life Points ` +
      `(${amount} per Constitution level, per ${period}). ` +
      `Now ${max - c.damage}/${max}.`,
  );
}

async function doFeed(u: IUrsamuSDK, c: ICinChar): Promise<void> {
  if (!hasPower(c, "vampire") && c.template?.toLowerCase() !== "vampire") {
    u.send("%crOnly the undead feed on blood.%cn");
    return;
  }
  const before = c.daysSinceBlood ?? 0;
  c.daysSinceBlood = 0;
  c.starveLoss = 0;
  await saveChar(u, c);
  u.send(
    `You feed. The hunger passes${before ? ` after ${before} day(s)` : ""}.`,
  );
}

async function doStarve(
  u: IUrsamuSDK,
  c: ICinChar,
  rest: string,
): Promise<void> {
  const days = parseInt(rest.trim(), 10);
  if (!Number.isFinite(days) || days < 1) {
    u.send("Usage: +starve <days without blood>");
    return;
  }
  c.daysSinceBlood = days;
  const pen = starvationPenalty(c);
  c.starveLoss = pen.strength;
  await saveChar(u, c);
  u.send(
    days <= 2
      ? `You go hungry, but ${days} day(s) is not yet starvation.`
      : `Starving: -${-pen.strength} Strength and -${-pen.constitution} ` +
        `Constitution after ${days} days without blood.`,
  );
}

async function doMesmerize(
  u: IUrsamuSDK,
  c: ICinChar,
  rest: string,
): Promise<void> {
  const [who, ...scopeParts] = rest.split("=");
  const scope = scopeParts.join("=").trim();
  if (!who?.trim() || !scope) {
    u.send("Usage: +mesmerize <target>=<command>");
    return;
  }
  const gaze = hasPower(c, "gaze");
  const voice = hasPower(c, "voice");
  const deep = hasPower(c, "deep-mesmerism");
  if (!gaze && !voice && !deep) {
    u.send("%crRequires Gaze, Voice, or Deep Mesmerism.%cn");
    return;
  }
  if (forbiddenMesmerism(scope)) {
    u.send("%crOut of scope: no forced sexual or romantic actions.%cn");
    return;
  }
  const target = await u.util.target(u.me, who.trim(), true);
  if (!target) {
    u.send("No such character.");
    return;
  }
  const tc = readChar(target.state);
  const out = resolveMesmerism(c, tc, rollD10(), rollD10());
  const name = u.util.displayName(target, u.me);
  if (out.resisted) {
    u.send(
      `${name} resists — Willpower ${out.targetTotal} against your ` +
        `${out.actorTotal}.`,
    );
    u.send(
      `Something reaches for you, and you refuse it.`,
      target.id,
    );
    return;
  }
  if (deep) {
    c.mesmeric = {
      targetId: target.id,
      scope,
      until: Date.now() + 3600_000,
    };
    await saveChar(u, c);
    u.send(
      `${name} complies: %cy${scope}%cn. The compulsion holds for the ` +
        `scene.`,
    );
    return;
  }
  u.send(
    `${name} is helpless for a Turn and has no defence rolls ` +
      `(${out.actorTotal} against ${out.targetTotal}).`,
  );
  u.send(
    `Your eyes meet and ${name} cannot look away.`,
    target.id,
  );
}

async function doMassMesmerize(
  u: IUrsamuSDK,
  c: ICinChar,
  rest: string,
): Promise<void> {
  if (!hasPower(c, "mass-mesmerism")) {
    u.send("%crRequires Mass Mesmerism.%cn");
    return;
  }
  const scope = rest.trim() || (u.here?.name ?? "this room");
  const command = scope;
  if (forbiddenMesmerism(command)) {
    u.send("%crOut of scope: no forced sexual or romantic actions.%cn");
    return;
  }
  const room = u.here?.id ?? "";
  const present = room ? await u.db.search({ location: room }) : [];
  const victims = present
    .filter((o) => o.flags.has("player") && o.id !== u.me.id)
    .map((o) => ({
      c: readChar(o.state),
      roll: 1 + Math.floor(Math.random() * 10),
    }));
  if (!victims.length) {
    u.send("There is no one here to mesmerise.");
    return;
  }
  const out = resolveMassMesmerism(c, victims);
  const deep = hasPower(c, "deep-mesmerism");
  u.send(
    `You mesmerise ${scope} at once (${out.masterTotal} against their ` +
      `Willpower). ${out.affected.length} fall under it.` +
      (deep ? " They comply." : " They are helpless for a Turn."),
  );
  for (const v of victims) {
    const name = v.c.name || "someone";
    if (!out.affected.includes(name)) continue;
    u.send(
      deep
        ? `Your will closes over ${name} like a hand.`
        : `${name} cannot look away.`,
    );
  }
}

async function doDream(
  u: IUrsamuSDK,
  c: ICinChar,
  rest: string,
): Promise<void> {
  if (!hasPower(c, "dream-walker")) {
    u.send("%crRequires Dream Walker.%cn");
    return;
  }
  const target = await u.util.target(u.me, rest.trim(), true);
  if (!target) {
    u.send("No such character.");
    return;
  }
  const name = u.util.displayName(target, u.me);
  u.send(
    `You slip into ${name}'s dreams. The images are yours to read and ` +
      `shape; they do not know you are there.`,
  );
  u.send(
    `You dream of watching eyes, and of a dark road you cannot leave.`,
    target.id,
  );
}

async function doAges(u: IUrsamuSDK): Promise<void> {
  u.send("Vampire age tiers (staff reference, supplement Ch.3):");
  for (const t of VAMPIRE_AGES) {
    const power = t.powerCeiling == null ? "10+" : String(t.powerCeiling);
    u.send(
      ` ${t.name.padEnd(12)} power ceiling ${power.padEnd(4)}` +
        ` age ${t.centuries}+ centuries`,
    );
  }
  u.send(
    "The column labels were not recovered; these are the house names.",
  );
}

export function buildVampireCmds() {
  addCmd({
    name: "+regen",
    pattern: /^\+regen$/i,
    lock: "connected",
    category: "Cinematic",
    help: `+regen  — Regenerate (supplement Ch.3).

Heals a block of Life Points equal to your Constitution. How often
that happens depends on your Regeneration level: per hour, per
minute, or per Turn.

Examples:
  +regen`,
    exec: async (u) => {
      const c = readChar(u.me.state);
      await doRegen(u, c);
    },
  });

  addCmd({
    name: "+mesmerize",
    pattern: /^\+mesmerize(?:\/(\w+))?(?:\s+(.+))?$/i,
    lock: "connected",
    category: "Cinematic",
    help: `+mesmerize <target>=<command>  — Hypnotise (supplement Ch.3).

Resisted Willpower contest, both sides doubled. If the target does
not beat or tie you, Gaze or Voice leaves them helpless for a Turn
with no defence rolls. Deep Mesmerism makes them comply with the
command instead. Commands that are sexual or romantic are refused:
the rules exclude forced sexual or romantic actions.

Examples:
  +mesmerize Riley=stand still and do nothing
  +mesmerize Riley=drop what you are carrying`,
    exec: async (u) => {
      const c = readChar(u.me.state);
      const sw = (u.cmd.args[0] ?? "").toLowerCase().trim();
      const rest = u.util.stripSubs(u.cmd.args[1] ?? "").trim();
      if (sw === "mass") {
        await doMassMesmerize(u, c, rest);
        return;
      }
      await doMesmerize(u, c, sw ? rest : sw + rest);
    },
  });

  addCmd({
    name: "+feed",
    pattern: /^\+feed$/i,
    lock: "connected",
    category: "Cinematic",
    help: `+feed  — Feed on blood (supplement Ch.3).

Ends your hunger and clears any starvation penalty.

Examples:
  +feed`,
    exec: async (u) => {
      const c = readChar(u.me.state);
      await doFeed(u, c);
    },
  });

  addCmd({
    name: "+starve",
    pattern: /^\+starve(?:\s+(.+))?$/i,
    lock: "connected admin+",
    category: "Cinematic",
    help: `+starve <days>  — Record days without blood (admin+).

After two days, each further day lowers Strength and Constitution
by one until the character feeds.

Examples:
  +starve 4`,
    exec: async (u) => {
      const staff = u.me.flags.has("admin") || u.me.flags.has("wizard") ||
        u.me.flags.has("superuser");
      if (!staff) {
        u.send("Permission denied.");
        return;
      }
      const c = readChar(u.me.state);
      await doStarve(
        u,
        c,
        u.util.stripSubs(u.cmd.args[0] ?? "").trim(),
      );
    },
  });

  addCmd({
    name: "+ages",
    pattern: /^\+ages$/i,
    lock: "connected",
    category: "Cinematic",
    help: `+ages  — Vampire age tiers (reference).

Fledgling, Established, Elder, Ancient: a power ceiling and a
minimum age in centuries.

Examples:
  +ages`,
    exec: async (u) => {
      await doAges(u);
    },
  });

  addCmd({
    name: "+dream",
    pattern: /^\+dream(?:\s+(.+))?$/i,
    lock: "connected",
    category: "Cinematic",
    help: `+dream <character>  — Walk in another's dreams.

Dream Walker: you enter their dreams, read and shape them. They do
not know you are there.

Examples:
  +dream Riley`,
    exec: async (u) => {
      const c = readChar(u.me.state);
      await doDream(
        u,
        c,
        u.util.stripSubs(u.cmd.args[0] ?? "").trim(),
      );
    },
  });
}
