/** +cast, +research, +spell, +grimoire, +dispel, +boost, +rest, +tk —
 * spellcasting workflow (Cinematic Unisystem RPG). */
import { addCmd } from "@ursamu/mush";
import type { IUrsamuSDK } from "@ursamu/mush";
import { spellDef } from "../src/data.ts";
import { applyDamage } from "../src/injury.ts";
import {
  boostControl,
  castingBonus,
  fatiguePenalty,
  relicBonus,
  researchHours,
  resolveCast,
  sacrificeBonus,
  sideEffect,
  type SideKind,
  sorceryLevel,
  tkLevel,
  tkTossDamage,
} from "../src/magic.ts";
import { maxLP, remainingLP } from "../src/injury.ts";
import { slugify } from "../src/resolve.ts";
import { successLevels, TARGET } from "../src/rules.ts";
import { type ICinChar, type ISpellDef, readChar } from "../src/types.ts";
import { saveChar } from "./chargen.ts";
import { isStaff } from "./staff.ts";

function d10(): number {
  return 1 + Math.floor(Math.random() * 10);
}

function tiesMod(c: ICinChar): number {
  return c.ties === "dark" ? 3 : c.ties === "light" ? -3 : 0;
}

/** Look up a spell: Director-made customs first, then canon data. */
function findSpell(c: ICinChar, slug: string): ISpellDef | undefined {
  const s = slug.toLowerCase();
  return c.customSpells.find((x) => x.slug === s) ?? spellDef(s);
}

function knows(c: ICinChar, slug: string): boolean {
  const s = slug.toLowerCase();
  return c.spells.some((x) => x.toLowerCase() === s) ||
    c.customSpells.some((x) => x.slug === s);
}

/** Burn one boost use; on the last one the caster crashes: Str/Con/Will
 * halve (round up) and remaining LP halves until meal + 8h sleep. */
function consumeBoost(c: ICinChar): string[] {
  const notes: string[] = [];
  if ((c.boostUses ?? 0) <= 0) return notes;
  c.boostUses -= 1;
  if (c.boostUses > 0) {
    notes.push(`${c.boostUses} boost uses left.`);
    return notes;
  }
  c.crashAttrs = {
    strength: c.attrs.strength,
    constitution: c.attrs.constitution,
    willpower: c.attrs.willpower,
  };
  c.attrs.strength = Math.ceil(c.attrs.strength / 2);
  c.attrs.constitution = Math.ceil(c.attrs.constitution / 2);
  c.attrs.willpower = Math.ceil(c.attrs.willpower / 2);
  const rem = remainingLP(c);
  c.damage = maxLP(c) - Math.ceil(rem / 2);
  c.boostLevels = 0;
  c.boostCrash = true;
  notes.push("%crBoost spent — crashed: Str/Con/Will and LP halved. +rest.%cn");
  return notes;
}

/**
 * Spell effects that outlive the casting message (supplement Ch.8).
 *
 * Veil Aura grants a temporary Mask equal to the casting Success Levels,
 * normally capped at Mask 3, for one hour per Success Level.
 */
async function applySpellEffect(
  u: IUrsamuSDK,
  c: ICinChar,
  spell: ISpellDef,
  sl: number,
): Promise<void> {
  if (!spell.grantsMask) return;
  const level = Math.min(sl, 3);
  const hours = (spell.durationPerSl ?? 1) * sl;
  c.mask.temporary = {
    level,
    expires: Date.now() + hours * 3600_000,
  };
  await saveChar(u, c);
  u.send(
    `A veil settles over you: %cytemporary Mask ${level}%cn for ${hours}h.` +
      ` It leaves magical residue.`,
  );
}

export function buildMagicCmds() {
  addCmd({
    name: "+cast",
    pattern: /^\+cast(?:\/(\S+))?(?:\s+(.*))?$/i,
    lock: "connected",
    category: "Cinematic",
    help: `+cast[/switch] <spell> [<mod>]  — Cast from your grimoire.

Rolls d10 + Will + Occultism + Sorcery (cap +5) vs 9; Success
Levels vs Power Level decide clean casting or side effects.
Repeat castings without rest fatigue at cumulative -2 (-1 more
for a repeated spell); Sorcery above 5 absorbs the penalty.

Switches:
  (none)    Ritual casting.
  /quick    Speed-cast (spell must allow it; needs Sorcery).
  /sac      Sacrifice LP: +cast/sac <spell>=<lp> (+1 per 5, max Will).
  /relic    Burn an enchanted item: +cast/relic <spell>=<item PL>.
  /ties     Dimension ties: +cast/ties <dark|light|none>
            (staff: +cast/ties <player>=<dark|light|none>).

Examples:
  +cast bolt-of-apollo
  +cast/quick ward-fire +2
  +cast/sac bolt-of-apollo=10`,
    exec: async (u) => {
      const c = readChar(u.me.state);
      const sw = (u.cmd.args[0] ?? "").toLowerCase().trim();
      const rest = u.util.stripSubs(u.cmd.args[1] ?? "").trim();
      if (sw === "ties") {
        const m = rest.match(/^([^=\s]+)=(.+)$/);
        if (m) {
          if (!isStaff(u)) {
            u.send("Permission denied.");
            return;
          }
          const target = await u.util.target(u.me, m[1], true);
          const val = m[2].trim().toLowerCase();
          if (!target || !["dark", "light", "none"].includes(val)) {
            u.send("Usage: +cast/ties <player>=<dark|light|none>");
            return;
          }
          const tc = readChar(target.state);
          tc.ties = val === "none" ? "" : val;
          await u.db.modify(target.id, "$set", {
            "state.cinematic": { ...tc },
          });
          u.send(`${target.name}: ties ${val === "none" ? "cleared" : val}.`);
          return;
        }
        if (!["dark", "light", "none"].includes(rest.toLowerCase())) {
          u.send("Usage: +cast/ties <dark|light|none>");
          return;
        }
        c.ties = rest.toLowerCase() === "none" ? "" : rest.toLowerCase();
        await saveChar(u, c);
        u.send(
          c.ties
            ? `Ties marked: %cr${c.ties}%cn (+${
              c.ties === "dark" ? 3 : -3
            } side effects).`
            : "Ties cleared.",
        );
        return;
      }
      if (sw && sw !== "quick" && sw !== "sac" && sw !== "relic") {
        u.send("Usage: +cast[/quick|/sac|/relic|/ties] <spell>");
        return;
      }
      const m = rest.match(/^([^\s=]+)(?:\s*=\s*(\d+))?(?:\s+([+-]\d+))?\s*$/);
      if (!m) {
        u.send("Usage: +cast[/quick|/sac|/relic] <spell>[=<n>] [<mod>]");
        return;
      }
      const spell = findSpell(c, slugify(m[1]));
      if (!spell) {
        u.send(`%crUnknown spell%cn: ${m[1]}.`);
        return;
      }
      if (!knows(c, spell.slug)) {
        u.send(`${spell.name} is not in your grimoire — +research it first.`);
        return;
      }
      if (sw === "quick" && (!spell.quick || sorceryLevel(c) < 1)) {
        u.send("Only Witches speed-cast, and only spells that allow it.");
        return;
      }
      const mod = parseInt(m[3] ?? "0", 10) || 0;
      let extra = 0;
      const notes: string[] = [];
      if (sw === "sac") {
        const lp = parseInt(m[2] ?? "0", 10) || 0;
        if (lp < 5) {
          u.send("Sacrifice at least 5 Life Points to move the needle.");
          return;
        }
        const r = applyDamage(c, lp);
        extra = sacrificeBonus(lp, c.attrs.willpower);
        notes.push(`sacrificed ${lp} LP (+${extra}, now ${r.rem}/${r.max})`);
      }
      if (sw === "relic") {
        const itemPL = parseInt(m[2] ?? "0", 10) || 0;
        if (itemPL < 1) {
          u.send("Usage: +cast/relic <spell>=<item Power Level>");
          return;
        }
        extra = relicBonus(itemPL);
        notes.push(`burned relic PL ${itemPL} (+${extra}, item destroyed)`);
      }
      const fatigue = fatiguePenalty(c, spell.slug);
      const total = d10() + castingBonus(c, spell.attr) + fatigue + mod + extra;
      const out = resolveCast(total, spell.pl);
      c.castLog = [...(c.castLog ?? []), spell.slug];
      const boostNotes = consumeBoost(c);
      await saveChar(u, c);
      const who = u.util.displayName(u.me, u.me);
      const head = `${who} casts ${spell.name} ${total}` +
        ` (PL ${spell.pl}, ${out.sl} SL` +
        (fatigue ? `, fatigue ${fatigue}` : "") +
        (mod ? `, mod ${mod > 0 ? "+" : ""}${mod}` : "") +
        `)`;
      const tail = [...notes, ...boostNotes].join(" ");
      if (out.label === "fizzle") {
        u.send(
          `${head}: %crfizzles%cn — wasted candlepower.${
            tail ? ` ${tail}` : ""
          }`,
        );
        return;
      }
      if (out.label === "clean") {
        u.send(
          `${head}: %cyclean casting.%cn ${spell.effect}${
            tail ? ` ${tail}` : ""
          }`,
        );
        applySpellEffect(u, c, spell, out.sl);
        return;
      }
      const kind: SideKind = sw === "quick" ? "quick" : spell.nature;
      const side = sideEffect(kind, d10() + spell.pl + tiesMod(c));
      u.send(
        `${head}: %crgoes sideways — ${side.title}!%cn ${side.detail}` +
          `${tail ? ` ${tail}` : ""}`,
      );
    },
  });

  addCmd({
    name: "+research",
    pattern: /^\+research\s+(.+)/i,
    lock: "connected",
    category: "Cinematic",
    help: `+research <spell>  — Int + Occultism to find a spell.

Takes 1 hour per Power Level minus half an hour per Success
Level (min. half an hour). Success adds it to your grimoire.

Examples:
  +research bolt-of-apollo`,
    exec: async (u) => {
      const c = readChar(u.me.state);
      const spell = spellDef(u.util.stripSubs(u.cmd.args[0]).trim());
      if (!spell) {
        u.send("No such spell in the canon. +spell/make your own.");
        return;
      }
      if (knows(c, spell.slug)) {
        u.send(`${spell.name} is already in your grimoire.`);
        return;
      }
      const total = d10() + c.attrs.intelligence + (c.skills["occultism"] ?? 0);
      const sl = successLevels(total);
      if (total < TARGET) {
        u.send(
          `${spell.name}: research ${total} — dead end. Hit the books again.`,
        );
        return;
      }
      c.spells = [...(c.spells ?? []), spell.slug];
      await saveChar(u, c);
      const hours = researchHours(spell.pl, sl);
      u.send(
        `${spell.name}: research ${total} (${sl} SL) — found in` +
          ` %cy${hours} hour${hours === 1 ? "" : "s"}%cn. Grimoire updated.`,
      );
    },
  });

  addCmd({
    name: "+spell",
    pattern: /^\+spell(?:\/(\S+))?(?:\s+(.*))?$/i,
    lock: "connected",
    category: "Cinematic",
    help: `+spell/<switch>  — Spell catalog and custom rites.

Switches:
  /info <slug>   Show Power Level, nature, effect.
  /make <name>=<pl> [nature] [quick]  Record a Director-set
                 custom rite (nature: harmful, altruistic,
                 summoning, quick; default harmful).

Examples:
  +spell/info bolt-of-apollo
  +spell/make Ward-Fire=2 altruistic`,
    exec: async (u) => {
      const c = readChar(u.me.state);
      const sw = (u.cmd.args[0] ?? "").toLowerCase().trim();
      const rest = u.util.stripSubs(u.cmd.args[1] ?? "").trim();
      if (sw === "info") {
        const spell = findSpell(c, slugify(rest));
        if (!spell) {
          u.send(`%crUnknown spell%cn: ${rest}.`);
          return;
        }
        u.send(
          `${spell.name} — PL %cy${spell.pl}%cn, ${spell.nature}` +
            `${spell.quick ? ", quick-castable" : ""}. ${spell.effect}`,
        );
        return;
      }
      if (sw === "make") {
        const m = rest.match(
          /^(.+?)\s*=\s*(\d+)(?:\s+(\w+))?(?:\s+(quick))?\s*$/i,
        );
        if (!m) {
          u.send("Usage: +spell/make <name>=<pl> [nature] [quick]");
          return;
        }
        const pl = parseInt(m[2], 10);
        const nature = (m[3] ?? "harmful").toLowerCase();
        if (!pl || pl < 1) {
          u.send("Power Level must be 1 or higher (Director sets it).");
          return;
        }
        if (!["quick", "altruistic", "harmful", "summoning"].includes(nature)) {
          u.send("Nature: quick, altruistic, harmful, or summoning.");
          return;
        }
        const slug = slugify(m[1]);
        if (!slug) {
          u.send("Usage: +spell/make <name>=<pl> [nature] [quick]");
          return;
        }
        if (spellDef(slug)) {
          u.send("That spell already exists — +research it instead.");
          return;
        }
        if (c.customSpells.some((x) => x.slug === slug)) {
          u.send("That rite is already in your grimoire.");
          return;
        }
        c.customSpells = [...(c.customSpells ?? []), {
          slug,
          name: m[1].trim(),
          pl,
          quick: !!m[4],
          nature: nature as ISpellDef["nature"],
          effect: "Custom rite (Director-defined).",
        }];
        await saveChar(u, c);
        u.send(
          `${m[1].trim()} recorded at PL %cy${pl}%cn (${nature}` +
            `${m[4] ? ", quick-castable" : ""}).`,
        );
        return;
      }
      u.send("Usage: +spell/<info|make> …");
    },
  });

  addCmd({
    name: "+grimoire",
    pattern: /^\+grimoire$/i,
    lock: "connected",
    category: "Cinematic",
    help: `+grimoire  — List researched canon spells and custom rites.

Examples:
  +grimoire`,
    exec: (u) => {
      const c = readChar(u.me.state);
      const canon = (c.spells ?? [])
        .map((s) => spellDef(s))
        .filter((s) => !!s)
        .map((s) => `${s!.name} (PL ${s!.pl})`);
      const custom = (c.customSpells ?? []).map(
        (s) => `${s.name} (PL ${s.pl}, custom)`,
      );
      const all = [...canon, ...custom];
      u.send(
        all.length
          ? `Grimoire: ${all.join("; ")}.`
          : "Grimoire empty — +research canon spells or +spell/make rites.",
      );
    },
  });

  addCmd({
    name: "+dispel",
    pattern: /^\+dispel\s+([^\s=]+)(?:\s+([+-]\d+))?/i,
    lock: "connected",
    category: "Cinematic",
    help: `+dispel <spell> [<mod>]  — Undo an ongoing spell at PL - 1.
Needs the spell in your grimoire. Mishaps use its table.

Examples:
  +dispel ward-fire`,
    exec: async (u) => {
      const c = readChar(u.me.state);
      const spell = findSpell(c, slugify(u.cmd.args[0]));
      if (!spell) {
        u.send(`%crUnknown spell%cn: ${u.cmd.args[0]}.`);
        return;
      }
      if (!knows(c, spell.slug)) {
        u.send(`${spell.name} is not in your grimoire.`);
        return;
      }
      const mod = parseInt(u.cmd.args[1] ?? "0", 10) || 0;
      const effPL = spell.pl - 1;
      const fatigue = fatiguePenalty(c, spell.slug);
      const total = d10() + castingBonus(c) + fatigue + mod;
      const out = resolveCast(total, effPL);
      c.castLog = [...(c.castLog ?? []), spell.slug];
      const boostNotes = consumeBoost(c);
      await saveChar(u, c);
      const who = u.util.displayName(u.me, u.me);
      const head = `${who} unravels ${spell.name} ${total} (PL ${effPL})`;
      const tail = boostNotes.join(" ");
      if (out.label === "fizzle") {
        u.send(`${head}: %crnothing gives.%cn${tail ? ` ${tail}` : ""}`);
        return;
      }
      if (out.label === "clean") {
        u.send(`${head}: %cythe effect ends.%cn${tail ? ` ${tail}` : ""}`);
        return;
      }
      const side = sideEffect(spell.nature, d10() + spell.pl + tiesMod(c));
      u.send(
        `${head}: %crbacklash — ${side.title}!%cn ${side.detail}` +
          `${tail ? ` ${tail}` : ""}`,
      );
    },
  });

  addCmd({
    name: "+boost",
    pattern: /^\+boost(?:\/(\S+))?\s+(\d+)/i,
    lock: "connected",
    category: "Cinematic",
    help: `+boost[/drain] <n>  — Accept +n Sorcery levels.

Control roll: Will (not doubled), 1 SL if the boost is within
Will, 3 SL up to twice Will, no roll beyond that (overcome).
Burns one use per spell/telekinesis; the last use crashes
Str/Con/Will and LP to half until meal + 8h sleep (+rest).
/drain doubles the control thresholds (stolen power).

Examples:
  +boost 4
  +boost/drain 3`,
    exec: async (u) => {
      const c = readChar(u.me.state);
      const sw = (u.cmd.args[0] ?? "").toLowerCase().trim();
      if (sw && sw !== "drain") {
        u.send("Usage: +boost[/drain] <levels>");
        return;
      }
      const n = parseInt(u.cmd.args[1] ?? "0", 10) || 0;
      if (n < 1) {
        u.send("Usage: +boost[/drain] <levels>");
        return;
      }
      if ((c.boostUses ?? 0) > 0) {
        u.send("Already boosted — burn it off first.");
        return;
      }
      const need = boostControl(n, c.attrs.willpower, sw === "drain");
      if (need.needed === null) {
        u.send(
          `Boost +${n} dwarfs Will ${c.attrs.willpower} — %crno control roll;%cn` +
            ` the power's emotions take over.`,
        );
        return;
      }
      const sl = successLevels(d10() + c.attrs.willpower);
      if (sl < need.needed) {
        u.send(
          `Control ${sl} SL (needed ${need.needed}) — %crovercome%cn by` +
            ` the source's emotions until the boost is spent.`,
        );
        return;
      }
      c.boostLevels = n;
      c.boostUses = n;
      await saveChar(u, c);
      u.send(
        `Boost +%cy${n}%cn Sorcery accepted (${n} uses, ignores the +5` +
          ` cap). Spend it before it spends you.`,
      );
    },
  });

  addCmd({
    name: "+rest",
    pattern: /^\+rest$/i,
    lock: "connected",
    category: "Cinematic",
    help: `+rest  — Significant rest: clears casting fatigue and crash
(2 hours per spell Power Level; crash needs meal + 8h sleep).

Examples:
  +rest`,
    exec: async (u) => {
      const c = readChar(u.me.state);
      c.castLog = [];
      let crash = "";
      if (c.boostCrash) {
        for (const k of ["strength", "constitution", "willpower"] as const) {
          if (c.crashAttrs?.[k]) c.attrs[k] = c.crashAttrs[k]!;
        }
        c.crashAttrs = {};
        c.boostCrash = false;
        crash = " Crash recovered (attrs restored).";
      }
      await saveChar(u, c);
      u.send(`Rested. Casting fatigue cleared.${crash}`);
    },
  });

  addCmd({
    name: "+tk",
    pattern: /^\+tk(?:\/(\S+))?(?:\s+([+-]\d+))?/i,
    lock: "connected",
    category: "Cinematic",
    help: `+tk[/toss|/fine] [<mod>]  — Telekinesis.

Rolls Will + Sorcery/Telekinesis (remote work at -1, applied).
/toss: 2x SL Bash; the lift must suffice (Strength table).
/fine: Perception-based precise work vs Director difficulty.
4+ levels may keep a roll at cumulative -2 per period.

Examples:
  +tk/toss
  +tk/fine +1`,
    exec: async (u) => {
      const c = readChar(u.me.state);
      const sw = (u.cmd.args[0] ?? "").toLowerCase().trim();
      if (sw && sw !== "toss" && sw !== "fine") {
        u.send("Usage: +tk[/toss|/fine] [<mod>]");
        return;
      }
      const mod = parseInt(u.cmd.args[1] ?? "0", 10) || 0;
      const talent = tkLevel(c);
      const boostNotes = consumeBoost(c);
      if (sw === "fine") {
        const total = d10() + c.attrs.perception + talent +
          (c.boostLevels ?? 0) + mod - 1;
        const sl = successLevels(total);
        await saveChar(u, c);
        const tail = boostNotes.join(" ");
        u.send(
          `Delicate work ${total} (${sl} SL, remote -1)` +
            `: Director judges precision.${tail ? ` ${tail}` : ""}`,
        );
        return;
      }
      const total = d10() + c.attrs.willpower + talent +
        (c.boostLevels ?? 0) + mod - 1;
      const sl = successLevels(total);
      const dmg = tkTossDamage(sl);
      await saveChar(u, c);
      const tail = boostNotes.join(" ");
      u.send(
        `Telekinetic toss ${total} (${sl} SL, remote -1): %cr${dmg}%cn` +
          ` Bash if the lift suffices.${tail ? ` ${tail}` : ""}`,
      );
    },
  });
}
