/** +call / +blood-bond / +territory — the AB-only vampire powers (Ch.3). */
import { addCmd } from "@ursamu/mush";
import type { IUrsamuSDK } from "@ursamu/mush";
import { hasPower } from "../src/sensing.ts";
import { type ICinChar, readChar } from "../src/types.ts";
import { saveChar } from "./chargen.ts";
import {
  animalsCallable,
  overPowerCeiling,
  resolveCall,
  territoryOf,
  vampireTier,
} from "../src/vampire-powers.ts";
import { masterBondLevel, reserveAvailable } from "../src/bonds.ts";

function isPlayer(flags: Set<string>): boolean {
  return flags.has("player");
}

async function doCall(
  u: IUrsamuSDK,
  c: ICinChar,
  rest: string,
): Promise<void> {
  if (!hasPower(c, "animal-to-call")) {
    u.send("%crRequires Animal to Call.%cn");
    return;
  }
  const max = animalsCallable(c);
  const who = rest.trim();
  if (!who) {
    u.send(
      `You call an animal, and it comes to you. It stays for the scene, ` +
        `docile, and will not attack. (You may have up to ${max}.)`,
    );
    return;
  }
  const target = await u.util.target(u.me, who, true);
  if (!target) {
    u.send("No such animal.");
    return;
  }
  const owner = String(target.state?.owner ?? "");
  const handler = owner ? await u.util.target(u.me, owner, true) : undefined;
  if (handler) {
    const hc = readChar(handler.state);
    const out = resolveCall(
      c,
      1 + Math.floor(Math.random() * 10),
      hc.attrs.willpower ?? 0,
    );
    if (!out.called) {
      u.send(
        `${target.name ?? "The animal"} will not come — ` +
          `${handler.name ?? "its handler"} resists ` +
          `(${out.handlerTotal} against your ${out.callerTotal}).`,
      );
      return;
    }
    u.send(
      `${target.name ?? "The animal"} comes to you, despite ` +
        `${handler.name ?? "its handler"} ` +
        `(${out.handlerTotal} against your ${out.callerTotal}).`,
    );
  } else {
    u.send(`${target.name ?? "The animal"} comes to you.`);
  }
  await u.db.modify(target.id, "$set", { location: u.me.id });
  await u.attr.set(target.id, "called-by", u.me.id);
  u.send(
    `It stays for the scene, docile, and will not attack. ` +
      `(You may have up to ${max}.)`,
  );
}

async function doBloodBond(
  u: IUrsamuSDK,
  c: ICinChar,
  rest: string,
): Promise<void> {
  if (!hasPower(c, "master-vampire") || !hasPower(c, "blood-bond")) {
    u.send("%crRequires Master Vampire and Blood Bond.%cn");
    return;
  }
  const target = await u.util.target(u.me, rest.trim(), true);
  if (!target) {
    u.send("No such character.");
    return;
  }
  if (target.id === u.me.id) {
    u.send("You cannot bond yourself.");
    return;
  }
  const tc = readChar(target.state);
  const bonds = new Set(c.bloodBonds ?? []);
  const theirBonds = new Set(tc.bloodBonds ?? []);
  if (bonds.has(target.id)) {
    u.send("That bond already exists.");
    return;
  }
  bonds.add(target.id);
  theirBonds.add(u.me.id);
  c.bloodBonds = [...bonds];
  tc.bloodBonds = [...theirBonds];
  // The Master's sheet pays the Mark (ABU Ch.3 lists Human Servant Bond
  // among the Master's powers); the servant receives its benefits.
  const mark = masterBondLevel(c);
  tc.servantMark = Math.max(tc.servantMark ?? 0, mark);
  await saveChar(u, c);
  await u.db.modify(target.id, "$set", { "state.cinematic": { ...tc } });
  const name = u.util.displayName(target, u.me);
  u.send(
    `You bond ${name}: they have given you blood and consented. ` +
      `You know where they are and roughly how they fare; they know ` +
      `where you are. The bond grants no control.`,
  );
  u.send(
    `A Master Vampire's blood binds you to them. You know where they ` +
      `are and roughly how they fare, and they know where you are.`,
    target.id,
  );
}

async function doTerritory(
  u: IUrsamuSDK,
  c: ICinChar,
  rest: string,
): Promise<void> {
  if (!hasPower(c, "master-vampire") || !hasPower(c, "territorial-presence")) {
    u.send("%crRequires Master Vampire and Territorial Presence.%cn");
    return;
  }
  const place = rest.trim() || u.here?.name || "here";
  if (territoryOf(c) === place) {
    c.territory = "";
    await saveChar(u, c);
    u.send(`You release your claim on ${place}.`);
    return;
  }
  c.territory = place;
  await saveChar(u, c);
  u.send(
    `You claim ${place} as your territory. Lesser supernaturals there ` +
      `take -2 to resistance rolls against you, and you gain +2 to ` +
      `Intimidation rolls. The Director must accept the claim, and it ` +
      `grants no political authority.`,
  );
}

async function doReserveSpend(
  u: IUrsamuSDK,
  c: ICinChar,
  rest: string,
): Promise<void> {
  const n = parseInt(rest.trim(), 10);
  if (!Number.isFinite(n) || n < 1 || n > 3) {
    u.send("Usage: +reserve/spend <1-3> [reason]");
    return;
  }
  const available = reserveAvailable(c);
  if (available < n) {
    u.send(
      `%crThe shared reserve holds ${available} point(s).%cn`,
    );
    return;
  }
  c.reserveSpent = (c.reserveSpent ?? 0) + n;
  c.reserveBoost = (c.reserveBoost ?? 0) + n;
  await saveChar(u, c);
  u.send(
    `You draw ${n} point(s) from the shared reserve. ` +
      `That is +${n} on your next supernatural roll this scene.`,
  );
}

export function buildVampirePowerCmds() {
  addCmd({
    name: "+call",
    pattern: /^\+call(?:\s+(.+))?$/i,
    lock: "connected",
    category: "Cinematic",
    help: `+call [<animal>]  — Call an animal to you (supplement Ch.3).

The animal comes and stays for the scene, docile, and will not
attack. If it is in someone's care the handler resists with a
Willpower (doubled) roll. One animal, or up to three with Advanced
Animal Call. Never a person, a vampire, or the undead.

Examples:
  +call
  +call wolf`,
    exec: async (u) => {
      const c = readChar(u.me.state);
      await doCall(
        u,
        c,
        u.util.stripSubs(u.cmd.args[0] ?? "").trim(),
      );
    },
  });

  addCmd({
    name: "+blood-bond",
    pattern: /^\+blood-bond(?:\s+(.+))?$/i,
    lock: "connected",
    category: "Cinematic",
    help: `+blood-bond <target>  — Bond a willing human (Ch.3).

Requires Master Vampire and Blood Bond. The bond is permanent and
two-way: you know where your servant is and roughly how they fare,
and they know where you are. It grants no control. The escalating
benefits are the Human Servant Bond marks.

Examples:
  +blood-bond Riley`,
    exec: async (u) => {
      const c = readChar(u.me.state);
      await doBloodBond(
        u,
        c,
        u.util.stripSubs(u.cmd.args[0] ?? "").trim(),
      );
    },
  });

  addCmd({
    name: "+territory",
    pattern: /^\+territory(?:\s+(.*))?$/i,
    lock: "connected",
    category: "Cinematic",
    help: `+territory [<place>]  — Claim or release a place (Ch.3).

Requires Master Vampire and Territorial Presence. Lesser
supernaturals there take -2 to resistance rolls against you, and you
gain +2 to Intimidation rolls. No political authority, and it does
not hide your Master status. The Director must accept the claim.

Examples:
  +territory
  +territory the Docks`,
    exec: async (u) => {
      const c = readChar(u.me.state);
      await doTerritory(
        u,
        c,
        u.util.stripSubs(u.cmd.args[0] ?? "").trim(),
      );
    },
  });

  addCmd({
    name: "+reserve/spend",
    pattern: /^\+reserve\/spend(?:\s+(.+))?$/i,
    lock: "connected",
    category: "Cinematic",
    help: `+reserve/spend <1-3> [reason]  — Draw on the shared reserve.

One point buys +1 on a supernatural roll, a resistance roll against
domination, a healing roll, or a ritual casting. Spent points come
back one per day of rest.

Examples:
  +reserve/spend 2 for a ritual`,
    exec: async (u) => {
      const c = readChar(u.me.state);
      await doReserveSpend(
        u,
        c,
        u.util.stripSubs(u.cmd.args[0] ?? "").trim(),
      );
    },
  });

  addCmd({
    name: "+vampire",
    pattern: /^\+vampire(?:\s+(.*))?$/i,
    lock: "connected admin+",
    category: "Cinematic",
    help: `+vampire  — Vampire standing (staff).

Shows your age tier, how many Vampire powers you carry against the
tier's ceiling, and your claims.

Examples:
  +vampire`,
    exec: async (u) => {
      const staff = u.me.flags.has("admin") || u.me.flags.has("wizard") ||
        u.me.flags.has("superuser");
      if (!staff) {
        u.send("Permission denied.");
        return;
      }
      const c = readChar(u.me.state);
      const tier = vampireTier(c);
      u.send(
        tier
          ? `Tier: %cy${tier.name}%cn ` +
            `(power ceiling ${tier.powerCeiling ?? "10+"}, ` +
            `age ${tier.centuries}+ centuries).`
          : "No age tier yet — you are newly turned.",
      );
      if (overPowerCeiling(c)) {
        u.send(
          "%crYou carry more Vampire powers than your age tier allows.%cn",
        );
      }
    },
  });
}
