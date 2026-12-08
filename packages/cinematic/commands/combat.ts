/** +init, +multi, +volley, +gang, +range, +break, +autofire, +stance —
 * combat depth (Cinematic Unisystem RPG). Solo-resolvable
 * rolls; opposed and Director-called results stay at the table. */
import { addCmd } from "@ursamu/mush";
import {
  autofire,
  bestCombatSkill,
  doorResult,
  DOORS,
  gangBonus,
  initiativeBonus,
  maxActions,
  multiSteps,
  rangePenalty,
  volleySteps,
  WALLS,
} from "../src/combat.ts";
import { slugify } from "../src/resolve.ts";
import { successLevels } from "../src/rules.ts";
import { readChar } from "../src/types.ts";
import { saveChar } from "./chargen.ts";

function d10(): number {
  return 1 + Math.floor(Math.random() * 10);
}

const BREAK_ALIASES: Record<string, string> = {
  "interior": "interior",
  "interior-door": "interior",
  "wood": "wood",
  "wooden": "wood",
  "reinforced-wood": "wood",
  "metal": "metal",
  "metal-door": "metal",
  "vault": "vault",
  "reinforced": "vault",
  "reinforced-metal": "vault",
  "interior-wall": "interior-wall",
  "brick": "brick",
  "brick-wall": "brick",
  "concrete": "concrete",
  "concrete-wall": "concrete",
};

const STANCES: Record<string, string> = {
  fulldef: "Full Defense (+3 defense, no attacks)",
  fulloff: "Full Offense (+2 attacks, no defense)",
  down: "Knocked Down (-4, costs a Turn to stand)",
};

export function buildCombatCmds() {
  addCmd({
    name: "+init",
    pattern: /^\+init(?:\s+([+-]\d+))?/i,
    lock: "connected",
    category: "Cinematic",
    help: `+init [<mod>]  — Initiative: d10 + Dexterity (+5 Fast
Reaction Time). Highest goes first.

Examples:
  +init
  +init +2`,
    exec: (u) => {
      const c = readChar(u.me.state);
      const mod = parseInt(u.cmd.args[0] ?? "0", 10) || 0;
      const roll = d10();
      const total = roll + initiativeBonus(c) + mod;
      const who = u.util.displayName(u.me, u.me);
      u.send(
        `${who} initiative [${roll}] + Dex ${c.attrs.dexterity}` +
          (mod ? ` ${mod > 0 ? "+" : ""}${mod}` : "") +
          ` = %cy${total}%cn.`,
      );
    },
  });

  addCmd({
    name: "+multi",
    pattern: /^\+multi\s+(\d+)(?:\s+([+-]\d+))?/i,
    lock: "connected",
    category: "Cinematic",
    help: `+multi <n> [<mod>]  — Multiple actions on one roll.

One attack + one defense free; Dex 5+ earns extras. Each
extra action runs at cumulative -2 off the same roll; stop
when a defense lands one. Bows use this; crossbows reload.

Examples:
  +multi 3`,
    exec: (u) => {
      const c = readChar(u.me.state);
      const n = parseInt(u.cmd.args[0] ?? "0", 10) || 0;
      const mod = parseInt(u.cmd.args[1] ?? "0", 10) || 0;
      const max = maxActions(c.attrs.dexterity);
      if (n < 1) {
        u.send("Usage: +multi <actions> [<mod>]");
        return;
      }
      if (n > max) {
        u.send(`Dex ${c.attrs.dexterity} allows ${max} actions a Turn.`);
        return;
      }
      const best = bestCombatSkill(c);
      const total = d10() + c.attrs.dexterity + best.level + mod;
      const steps = multiSteps(total, n);
      u.send(
        `${n} actions (Dex + ${best.slug}): ` +
          steps.map((t, i) => (i === 0 ? `${t}` : `${t} (-${2 * i})`)).join(
            ", ",
          ) + `. Stop when one is defended.`,
      );
    },
  });

  addCmd({
    name: "+volley",
    pattern: /^\+volley\s+(\d+)(?:\s+([+-]\d+))?/i,
    lock: "connected",
    category: "Cinematic",
    help: `+volley <shots> [<mod>]  — Multiple shots, one roll.

Each extra shot runs at cumulative -1 off the same Dexterity
+ Gun Fu roll. Bows use +multi; crossbows reload per shot.

Examples:
  +volley 3`,
    exec: (u) => {
      const c = readChar(u.me.state);
      const n = parseInt(u.cmd.args[0] ?? "0", 10) || 0;
      const mod = parseInt(u.cmd.args[1] ?? "0", 10) || 0;
      if (n < 1) {
        u.send("Usage: +volley <shots> [<mod>]");
        return;
      }
      const total = d10() + c.attrs.dexterity + (c.skills["gun-fu"] ?? 0) +
        mod;
      const steps = volleySteps(total, n);
      u.send(
        `${n} shots (Dex + Gun Fu): ` +
          steps.map((t, i) => (i === 0 ? `${t}` : `${t} (-${i})`)).join(", ") +
          `.`,
      );
    },
  });

  addCmd({
    name: "+gang",
    pattern: /^\+gang\s+(\d+)/i,
    lock: "connected",
    category: "Cinematic",
    help: `+gang <attackers>  — Gang-up bonus: +1 per attacker,
max +4. Solo attackers get nothing.

Examples:
  +gang 3`,
    exec: (u) => {
      const n = parseInt(u.cmd.args[0] ?? "0", 10) || 0;
      if (n < 1) {
        u.send("Usage: +gang <attackers>");
        return;
      }
      const bonus = gangBonus(n);
      u.send(
        bonus > 0
          ? `${n} attackers: %cy+${bonus}%cn each (more than four crowd).`
          : "One attacker is not a gang — no bonus.",
      );
    },
  });

  addCmd({
    name: "+range",
    pattern: /^\+range\s+(\w+)/i,
    lock: "connected",
    category: "Cinematic",
    help: `+range <band>  — Missile range penalty.

Short 0; Medium -1 (pistols <20y, rifles <100y); Long -3
(pistols to 50y, rifles to 300y).

Examples:
  +range medium`,
    exec: (u) => {
      const band = (u.cmd.args[0] ?? "").toLowerCase();
      const penalty = rangePenalty(band);
      if (penalty === null) {
        u.send("Usage: +range <short|medium|long>");
        return;
      }
      u.send(
        `${band} range: %cy${penalty === 0 ? "+0" : penalty}%cn to the shot.`,
      );
    },
  });

  addCmd({
    name: "+break",
    pattern: /^\+break\s+(.+)/i,
    lock: "connected",
    category: "Cinematic",
    help: `+break <door|wall>  — Smash through.

Doors: Strength (doubled) roll; Success Levels amass toward
the need (tough doors ignore the first ones). Walls: Armor
Value + damage capacity; no damage-type multipliers.

Doors: interior, wood, metal, vault. Walls: interior-wall,
brick, concrete.

Examples:
  +break metal
  +break brick`,
    exec: (u) => {
      const c = readChar(u.me.state);
      const key = BREAK_ALIASES[slugify(u.util.stripSubs(u.cmd.args[0]))] ?? "";
      if (!key) {
        u.send(
          "Break what? Doors: interior, wood, metal, vault." +
            " Walls: interior-wall, brick, concrete.",
        );
        return;
      }
      const door = DOORS.find((d) => d.slug === key);
      if (door) {
        const sl = successLevels(d10() + 2 * c.attrs.strength);
        const r = doorResult(sl, door);
        u.send(
          `${door.name}: ${sl} SL` +
            (door.ignore ? ` (first ${door.ignore} ignored)` : "") +
            ` — %cy${r.effective}%cn of ${door.need} needed` +
            (r.breached ? `. %cyThrough!%cn` : `. Keep pounding (amasses).`),
        );
        return;
      }
      const wall = WALLS.find((w) => w.slug === key)!;
      u.send(
        `${wall.name}: AV %cy${wall.av}%cn, ${wall.capacity} damage to` +
          ` breach. Deal damage past AV (no type multipliers).`,
      );
    },
  });

  addCmd({
    name: "+autofire",
    pattern: /^\+autofire\s+(\d+)\s*=\s*(\d+)(?:\s+(\d+))?/i,
    lock: "connected",
    category: "Cinematic",
    help: `+autofire <rounds>=<base> [<armor>]  — Automatic fire.

One Dexterity + Gun Fu roll; each Success Level lands one
bullet (up to rounds fired). Armor applies per bullet, totals
add, then Bullet x2. Success Levels add no damage.

Examples:
  +autofire 10=12
  +autofire 10=12 5`,
    exec: (u) => {
      const c = readChar(u.me.state);
      const rounds = parseInt(u.cmd.args[0] ?? "0", 10) || 0;
      const base = parseInt(u.cmd.args[1] ?? "0", 10) || 0;
      const armor = parseInt(u.cmd.args[2] ?? "0", 10) || 0;
      if (rounds < 1 || base < 1) {
        u.send("Usage: +autofire <rounds>=<base damage> [<armor>]");
        return;
      }
      const total = d10() + c.attrs.dexterity + (c.skills["gun-fu"] ?? 0);
      const sl = successLevels(total);
      const r = autofire(sl, rounds, base, armor);
      u.send(
        `Autofire ${total} (${sl} SL): %cy${r.hits}%cn of ${rounds} hit.` +
          (r.hits
            ? ` ${r.hits} x (${base} - ${armor} AV) x2 Bullet = %cr${r.total}%cn.`
            : ` Suppressing fire at best.`),
      );
    },
  });

  addCmd({
    name: "+stance",
    pattern: /^\+stance(?:\s+(\w+))?/i,
    lock: "connected",
    category: "Cinematic",
    help: `+stance [<stance>]  — Combat stance tracker.

fulldef: +3 all defenses, two free, no attacks. fulloff: +2
all attacks, no defense. down: knocked down (-4; a Turn to
stand). up (or bare): report / stand. Modifiers apply via
your roll's [<mod>] — this only tracks the stance.

Examples:
  +stance fulldef
  +stance up`,
    exec: async (u) => {
      const c = readChar(u.me.state);
      const arg = (u.cmd.args[0] ?? "").toLowerCase().trim();
      if (!arg) {
        u.send(
          c.stance && STANCES[c.stance]
            ? `Stance: ${STANCES[c.stance]}.`
            : "Stance: normal.",
        );
        return;
      }
      if (arg === "up" || arg === "clear" || arg === "none") {
        const was = c.stance;
        c.stance = "";
        await saveChar(u, c);
        u.send(was === "down" ? "Back on your feet." : "Stance: normal.");
        return;
      }
      if (!STANCES[arg]) {
        u.send("Usage: +stance [fulldef|fulloff|down|up]");
        return;
      }
      c.stance = arg;
      await saveChar(u, c);
      u.send(`Stance: ${STANCES[arg]}.`);
    },
  });
}
