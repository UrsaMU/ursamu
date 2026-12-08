/** +stat, +skill, +quality, +drawback — build the sheet. */
import { addCmd } from "@ursamu/mush";
import type { IUrsamuSDK } from "@ursamu/mush";
import {
  qualityDef,
  skillDef,
  templateForQuality,
  traitDef,
} from "../src/data.ts";
import { isRestricted } from "../src/gifts.ts";
import { applyTemplate } from "../src/template.ts";
import { resolveAttr, resolveSkill, slugify } from "../src/resolve.ts";
import {
  prereqMissing,
  purchaseGate,
  validatePool,
  validateQuality,
  validateSkill,
  validateStat,
} from "../src/validation.ts";
import { type ICinChar, readChar } from "../src/types.ts";
import { traitCost } from "../src/rules.ts";
import { saveChar } from "./chargen.ts";

function guard(u: IUrsamuSDK, c: ICinChar): boolean {
  if (c.status === "approved") {
    u.send("Character is locked.");
    return false;
  }
  if (c.status === "none") {
    u.send("No character. Use %ch+chargen/start%cn.");
    return false;
  }
  return true;
}

export function buildStatCmds() {
  addCmd({
    name: "+stat",
    pattern: /^\+stat\s+(\S+)\s*=\s*(\d+)/i,
    lock: "connected",
    category: "Cinematic",
    help: `+stat <name>=<level>  — Set an attribute (1-6; 7+ needs a
supernatural template).
Partial names work: dex, str, int, con, per, wil.

Examples:
  +stat strength=3
  +stat dex=5`,
    exec: async (u) => {
      const c = readChar(u.me.state);
      if (!guard(u, c)) return;
      const name = u.util.stripSubs(u.cmd.args[0]).trim();
      const value = parseInt(u.cmd.args[1], 10);
      const key = resolveAttr(name);
      if (!key) {
        u.send(`%crUnknown attribute%cn: ${name}`);
        return;
      }
      const v = validateStat(key, value, c);
      if (v !== true) {
        u.send(`%cr${v}%cn`);
        return;
      }
      c.attrs[key] = value;
      c.status = c.status === "none" ? "draft" : c.status;
      const pool = validatePool(c);
      if (pool !== true) {
        u.send(`%cr${pool}%cn`);
        return;
      }
      await saveChar(u, c);
      u.send(`${name} set to %cy${value}%cn.`);
    },
  });

  addCmd({
    name: "+skill",
    pattern: /^\+skill\s+(.+?)\s*=\s*(\d+)/i,
    lock: "connected",
    category: "Cinematic",
    help: `+skill <name>=<level>  — Set a skill (0-10). 0 removes.
Partial names work: kung, gun, acro, notice.

Examples:
  +skill kung-fu=4
  +skill occultism=2`,
    exec: async (u) => {
      const c = readChar(u.me.state);
      if (!guard(u, c)) return;
      const m = resolveSkill(
        u.util.stripSubs(u.cmd.args[0]),
      );
      if ("error" in m) {
        u.send(`%cr${m.error}%cn`);
        return;
      }
      const slug = m.slug;
      const value = parseInt(u.cmd.args[1], 10);
      const v = validateSkill(slug, value);
      if (v !== true) {
        u.send(`%cr${v}%cn`);
        return;
      }
      if (value === 0) delete c.skills[slug];
      else c.skills[slug] = value;
      const pool = validatePool(c);
      if (pool !== true) {
        u.send(`%cr${pool}%cn`);
        return;
      }
      await saveChar(u, c);
      u.send(
        `${skillDef(slug)?.name ?? slug} set to %cy${value}%cn.`,
      );
    },
  });

  const trait = (
    name: string,
    kind: "quality" | "drawback",
    pattern: RegExp,
  ) =>
    addCmd({
      name,
      pattern,
      lock: "connected",
      category: "Cinematic",
      help: `${name} <slug>[=<level>][:<qualifier>]  — Add a ${kind},
or re-level one already taken.
${name}/remove <slug>  — Drop a ${kind} (not template-granted).

Levels multiply the cost of per-level traits; the qualifier shows in
parens on the sheet (Contacts, Status, Rank, Resources, etc).

Examples:
  ${name} athlete
  ${name} hard-to-kill=3
  ${name} contacts=2:RIPD
  ${name}/remove athlete`,
      exec: async (u) => {
        const c = readChar(u.me.state);
        if (!guard(u, c)) return;
        const raw = u.util.stripSubs(u.cmd.args[0]).trim();
        const list = kind === "quality" ? c.qualities : c.drawbacks;
        // +quality/remove <slug> — recall a draft trait.
        if (raw.toLowerCase().startsWith("/remove ")) {
          const gone = slugify(raw.slice("/remove ".length));
          const gq = qualityDef(gone);
          const idx = list.findIndex((e) => e.slug === gone);
          if (idx < 0) {
            u.send(`%crNot found%cn: ${gone || raw}`);
            return;
          }
          if (list[idx].granted) {
            u.send(
              `%cr${gq?.name ?? gone} is granted by your template%cn —` +
                ` change template instead.`,
            );
            return;
          }
          const [cut] = list.splice(idx, 1);
          const removedPool = validatePool(c);
          if (removedPool !== true) {
            list.splice(idx, 0, cut);
            u.send(`%cr${removedPool}%cn`);
            return;
          }
          await saveChar(u, c);
          u.send(`${gq?.name ?? gone} removed.`);
          return;
        }
        const slug = slugify(raw.split("=")[0].split(":")[0]);
        if (isRestricted(slug)) {
          u.send(
            `${slug} requires staff conferral — ask staff (+gift/grant).`,
          );
          return;
        }
        const lvRaw = raw.split("=")[1]?.split(":")[0] ?? "1";
        const n = parseInt(lvRaw, 10);
        if (!Number.isNaN(n) && n < 0) {
          u.send("%crRating cannot be negative.%cn");
          return;
        }
        const level = Math.max(1, n || 1);
        const hasNote = raw.includes(":");
        const note = raw.split(":").slice(1).join(":").trim();
        const v = validateQuality(slug, kind);
        if (v !== true) {
          u.send(`%cr${v}%cn`);
          return;
        }
        const q = traitDef(slug);
        if (q && "max" in q && q.max && level > q.max) {
          // A package is bought once, so its level is not a rating.
          const once = q.max === 1 && !("perLevel" in q && q.perLevel) &&
            !("levelCosts" in q && q.levelCosts);
          u.send(
            once
              ? `%cr${q.name} is bought once — level 1 only%cn`
              : `%cr${q.name} max level is ${q.max}%cn`,
          );
          return;
        }
        const prereq = q && "prereq" in q ? q.prereq : undefined;
        const missing = prereqMissing(c, prereq);
        if (missing.length) {
          u.send(`%crRequires: ${missing.join(", ")}%cn`);
          return;
        }
        const gate = purchaseGate(c, slug, level);
        if (gate !== true) {
          u.send(`%cr${gate}%cn`);
          return;
        }
        const approval = q && "approval" in q ? q.approval : undefined;
        if (approval) u.send(`%cyNote:%cn ${approval}`);
        const existing = list.find((e) => e.slug === slug);
        if (existing) {
          if (existing.granted) {
            if (level <= existing.level) {
              u.send(
                `%cr${
                  q?.name ?? slug
                } ${existing.level} is already granted by your template%cn.`,
              );
              return;
            }
            // Extra levels on top of a package are a purchase.
            existing.grantedLevel = existing.level;
          }
          const old = { ...existing };
          existing.level = level;
          if (hasNote) existing.note = note;
          const pool = validatePool(c);
          if (pool !== true) {
            Object.assign(existing, old);
            u.send(`%cr${pool}%cn`);
            return;
          }
          await saveChar(u, c);
          u.send(
            `${q?.name ?? slug} re-leveled to %cy${level}%cn — ` +
              `%cy${traitCost(slug, level)} Quality point(s)%cn` +
              (existing.note ? ` (${existing.note})` : "") + ".",
          );
          return;
        }
        const entry = { slug, level, note };
        list.push(entry);
        if (kind === "quality") {
          if (!c.template) {
            const tf = templateForQuality(slug);
            if (tf) c.template = tf;
          }
          applyTemplate(c);
        }
        const pool = validatePool(c);
        if (pool !== true) {
          list.pop();
          applyTemplate(c);
          u.send(`%cr${pool}%cn`);
          return;
        }
        await saveChar(u, c);
        const spent = traitCost(slug, level);
        u.send(
          `${q?.name ?? slug}` + (level > 1 ? ` x${level}` : "") +
            (note ? ` (${note})` : "") +
            ` added — %cy${spent} Quality point(s)%cn.`,
        );
      },
    });

  trait("+quality", "quality", /^\+quality\s*(.+)/i);
  trait("+drawback", "drawback", /^\+drawback\s*(.+)/i);
}
