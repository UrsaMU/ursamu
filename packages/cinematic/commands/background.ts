/** +background, +damage, +xp — sheet flavor and bookkeeping. */
import { addCmd } from "@ursamu/mush";
import type { IUrsamuSDK } from "@ursamu/mush";
import { qualityDef, skillDef, traitDef } from "../src/data.ts";
import { applyTemplate, autoTemplate } from "../src/template.ts";
import { prereqMissing, validateQuality } from "../src/validation.ts";
import {
  resolveAttr,
  resolveSkill,
  slugify,
  traitEntry,
} from "../src/resolve.ts";
import { applyDamage, harmPrompts } from "../src/injury.ts";
import {
  ATTR_ABS_MAX,
  attrRaiseLimit,
  attrRaisesUsed,
  awardXpEvent,
  checkAttrRaise,
  skillImproveCost,
  XP_EVENTS,
  xpAvailable,
  type XpEvent,
} from "../src/xp.ts";
import { type ICinChar, type IPrereq, readChar } from "../src/types.ts";
import { saveChar } from "./chargen.ts";
import { isStaff } from "./staff.ts";

const FIELDS = [
  "concept",
  "form",
  "effects",
  "conditions",
  "weaknesses",
] as const;

type Field = (typeof FIELDS)[number];

const KEY: Record<Field, keyof ICinChar> = {
  concept: "concept",
  form: "currentForm",
  effects: "activeEffects",
  conditions: "conditions",
  weaknesses: "weaknesses",
};

export function buildBackgroundCmds() {
  addCmd({
    name: "+background",
    pattern: /^\+background\s+(\S+)\s*=\s*(.+)/i,
    lock: "connected",
    category: "Cinematic",
    help: `+background <field>=<value>  — Set sheet flavor text.

Fields:
  concept, form, effects, conditions, weaknesses

Contacts, Status, Rank, etc are qualities — use +quality <slug>=<level>:<org>.

Examples:
  +background concept=Newest Slayer in town
  +background weaknesses=Sunlight, invitation`,
    exec: async (u) => {
      const raw = readChar(u.me.state);
      if (raw.status === "approved") {
        u.send("Character is locked.");
        return;
      }
      const field = u.util.stripSubs(u.cmd.args[0])
        .trim().toLowerCase() as Field;
      const value = u.util.stripSubs(u.cmd.args[1]).trim().slice(0, 60);
      if (!FIELDS.includes(field)) {
        u.send(`%crUnknown field%cn. Try: ${FIELDS.join(", ")}`);
        return;
      }
      const c = raw as unknown as Record<string, string>;
      c[KEY[field]] = value;
      await saveChar(u, raw);
      u.send(`${field} set.`);
    },
  });

  addCmd({
    name: "+damage",
    pattern: /^\+damage\s+([+-]?\d+)/i,
    lock: "connected",
    category: "Cinematic",
    help: `+damage <n>  — Apply (or heal with a negative) Life Point damage.

Crossing 0 LP prompts +conscious; -10 LP prompts +survival.
See also +heal (rest), +fall, +stabilize.

Examples:
  +damage 12
  +damage -5`,
    exec: async (u) => {
      const c = readChar(u.me.state);
      const n = parseInt(u.cmd.args[0], 10);
      const r = applyDamage(c, n);
      await saveChar(u, c);
      const prompts = harmPrompts(c, r).join(" ");
      u.send(
        `Life Points: %cy${r.rem}%cn / ${r.max}.` +
          (prompts ? ` ${prompts}` : ""),
      );
    },
  });

  addCmd({
    name: "+xp",
    pattern: /^\+xp(?:\/(\S+))?(?:\s+(.*))?$/i,
    lock: "connected",
    category: "Cinematic",
    help: `+xp <player>=<n>  — Grant (or revoke) experience points (admin+).
+xp/spend <kind> <spec>  — Improve an approved character.

Spends (XP must be earned first):
  attr <name>        +1 Attribute: 5 x new level (min 15).
  skill <name>       +1 Skill: 2 x new level (brand-new: 5).
  quality <s>[=<n>]  New levels at face XP cost (story rationale!)
  drawback <slug>    Buy off a Drawback at face cost (story event!)

Limits: humans +1 Attribute level each (Teenager +2);
supernaturals to 12. Staff form: +xp/spend <player>=<kind> <spec>.

Examples:
  +xp Riley=5
  +xp/award Riley=month
  +xp/spend attr strength
  +xp/spend skill kung-fu
  +xp/spend quality hard-to-kill=2`,
    exec: async (u) => {
      const sw = (u.cmd.args[0] ?? "").toLowerCase().trim();
      const rest = u.util.stripSubs(u.cmd.args[1] ?? "").trim();
      if (!sw) {
        if (!isStaff(u)) {
          u.send("Permission denied.");
          return;
        }
        const [who, amtRaw] = rest.split("=");
        const target = await u.util.target(u.me, who?.trim() ?? "", true);
        const n = parseInt(amtRaw ?? "", 10);
        if (!target || !n) {
          u.send("Usage: +xp <player>=<n>");
          return;
        }
        const tc = readChar(target.state);
        tc.xpEarned = Math.max(0, (tc.xpEarned ?? 0) + n);
        await u.db.modify(target.id, "$set", {
          "state.cinematic": { ...tc },
        });
        u.send(`${target.name}: ${tc.xpEarned} XP earned.`);
        u.send(`You gain %cy${n}%cn XP.`, target.id);
        return;
      }
      if (sw === "award") {
        if (!isStaff(u)) {
          u.send("Permission denied.");
          return;
        }
        const [who, evRaw] = rest.split("=");
        const target = await u.util.target(u.me, who?.trim() ?? "", true);
        const ev = (evRaw ?? "").trim().toLowerCase();
        if (!target || !ev) {
          u.send(`Usage: +xp/award <player>=<${XP_EVENTS.join("|")}>`);
          return;
        }
        if (!XP_EVENTS.includes(ev as XpEvent)) {
          u.send(`Qualifying events: ${XP_EVENTS.join(", ")}.`);
          return;
        }
        const tc = readChar(target.state);
        const out = awardXpEvent(tc, ev);
        await u.db.modify(target.id, "$set", {
          "state.cinematic": { ...tc },
        });
        u.send(
          `${target.name}: %cy${out.granted}%cn XP for ${ev}.${out.note}` +
            ` (${tc.xpEarned} earned).`,
        );
        u.send(`You gain %cy${out.granted}%cn XP.${out.note}`, target.id);
        return;
      }
      if (sw !== "spend") {
        u.send("Usage: +xp/spend <attr|skill|quality|drawback> <spec>");
        return;
      }
      // Staff form +xp/spend <player>=<kind> <spec>; otherwise self.
      let tc = readChar(u.me.state);
      let saveTo: string | null = null;
      let spec = rest;
      const staffMatch = rest.match(/^([^=\s]+)=(.+)$/);
      if (staffMatch) {
        const target = await u.util.target(u.me, staffMatch[1], true);
        if (!target) {
          u.send("No such player.");
          return;
        }
        if (!isStaff(u)) {
          u.send("Permission denied.");
          return;
        }
        tc = readChar(target.state);
        spec = staffMatch[2].trim();
        saveTo = target.id;
      }
      const persist = async () => {
        if (saveTo) {
          await u.db.modify(saveTo, "$set", {
            "state.cinematic": { ...tc },
          });
        } else {
          await saveChar(u, tc);
        }
      };
      if (tc.status !== "approved") {
        u.send(
          "XP spends apply to %cyapproved%cn characters — drafts use free point-buy.",
        );
        return;
      }
      const sm = spec.match(/^(\w+)\s+(.+)$/);
      if (!sm) {
        u.send("Usage: +xp/spend <attr|skill|quality|drawback> <spec>");
        return;
      }
      const kind = sm[1].toLowerCase();
      const arg = sm[2].trim();
      const avail = xpAvailable(tc);
      const spend = async (cost: number) => {
        if (avail < cost) {
          u.send(`Need ${cost} XP; you have ${avail} available.`);
          return false;
        }
        tc.xpSpent = (tc.xpSpent ?? 0) + cost;
        return true;
      };
      if (kind === "attr") {
        const key = resolveAttr(arg);
        if (!key) {
          u.send(`%crUnknown attribute%cn: ${arg}`);
          return;
        }
        const chk = checkAttrRaise(tc, key);
        if (chk.error) {
          u.send(`%cr${chk.error}%cn`);
          return;
        }
        if (!await spend(chk.cost ?? 0)) return;
        tc.attrs[key] = (tc.attrs[key] ?? 0) + 1;
        tc.attrRaises[key] = attrRaisesUsed(tc, key) + 1;
        await persist();
        const limit = attrRaiseLimit(tc);
        const cap = limit === Number.POSITIVE_INFINITY
          ? `max ${ATTR_ABS_MAX}`
          : `raise ${tc.attrRaises[key]} of ${limit}`;
        u.send(
          `Attribute raised to %cy${
            tc.attrs[key]
          }%cn for ${chk.cost} XP (${cap}).`,
        );
        return;
      }
      if (kind === "skill") {
        const m = resolveSkill(arg);
        if ("error" in m) {
          u.send(`%cr${m.error}%cn`);
          return;
        }
        if (m.slug === "languages" && !isStaff(u)) {
          u.send(
            "New languages need a month of intensive study — ask your" +
              " Director (staff may spend for you).",
          );
          return;
        }
        const cur = tc.skills[m.slug] ?? 0;
        const cost = skillImproveCost(cur);
        if (!await spend(cost)) return;
        tc.skills[m.slug] = cur + 1;
        await persist();
        u.send(
          cur <= 0
            ? `${skillDef(m.slug)?.name ?? m.slug} learned at 1 for ${cost} XP.`
            : `${skillDef(m.slug)?.name ?? m.slug} raised to %cy${
              cur + 1
            }%cn for ${cost} XP.`,
        );
        return;
      }
      if (kind === "quality") {
        const t = traitEntry(arg);
        if (!t || "error" in t) {
          u.send("Usage: +xp/spend quality <slug>[=<level>]");
          return;
        }
        const vq = validateQuality(t.slug, "quality");
        if (vq !== true) {
          u.send(`%cr${vq}%cn`);
          return;
        }
        const q = traitDef(t.slug);
        if (q?.max && t.level > q.max) {
          u.send(`%cr${q.name} max level is ${q.max}%cn`);
          return;
        }
        const existing = tc.qualities.find((e) => e.slug === t.slug);
        if (existing?.granted) {
          u.send(
            `%cr${q?.name ?? t.slug} is granted by your template%cn —` +
              ` change template instead.`,
          );
          return;
        }
        const added = t.level - (existing?.level ?? 0);
        if (added <= 0) {
          u.send(
            `Already at level ${existing?.level}. Spend for a higher level.`,
          );
          return;
        }
        const missing = prereqMissing(tc, (q as { prereq?: IPrereq })?.prereq);
        if (missing.length) {
          u.send(`%crRequires: ${missing.join(", ")}%cn`);
          return;
        }
        const cost = (q?.cost ?? 0) * added;
        if (!await spend(cost)) return;
        if (existing) {
          existing.level = t.level;
          if (arg.includes(":")) existing.note = t.note;
        } else {
          tc.qualities.push({ slug: t.slug, level: t.level, note: t.note });
          autoTemplate(tc, t.slug);
        }
        applyTemplate(tc);
        await persist();
        u.send(
          `${q?.name ?? t.slug} now %cy${t.level}%cn for ${cost} XP.` +
            ` Clear the story rationale with your Director.`,
        );
        return;
      }
      if (kind === "drawback") {
        const slug = slugify(arg);
        const idx = tc.drawbacks.findIndex((e) => e.slug === slug);
        if (idx < 0) {
          u.send(`%crNot found%cn: ${slug || arg}`);
          return;
        }
        const gone = tc.drawbacks[idx];
        const cost = (traitDef(gone.slug)?.cost ?? 0) * (gone.level || 1);
        if (!await spend(cost)) return;
        tc.drawbacks.splice(idx, 1);
        await persist();
        u.send(
          `${
            traitDef(gone.slug)?.name ?? gone.slug
          } bought off for ${cost} XP.` +
            ` Roleplay the life-changing event.`,
        );
        return;
      }
      u.send("Usage: +xp/spend <attr|skill|quality|drawback> <spec>");
    },
  });
}
