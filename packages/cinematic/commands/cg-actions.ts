/** +cg actions: setters, catalog, info, submit. */
import type { IUrsamuSDK } from "@ursamu/mush";
import { skillDef, templateForQuality, traitDef } from "../src/data.ts";
import { applyTemplate, autoTemplate, clearTemplate } from "../src/template.ts";
export { catalog, traitInfo } from "../src/catalog.ts";
import { traitInfo } from "../src/catalog.ts";
import { cgProblems, formatCg } from "../src/cg.ts";
import { formatSheet } from "../src/display.ts";
import {
  checkRequired,
  prereqMissing,
  purchaseGate,
  validatePool,
  validateQuality,
  validateSkill,
  validateStat,
} from "../src/validation.ts";
import type {
  ICinChar,
  IPower,
  IPrereq,
  IQEntry,
  IQuality,
} from "../src/types.ts";
import { traitCost } from "../src/rules.ts";
import {
  resolveAttr,
  resolveSkill,
  slugify,
  traitEntry,
} from "../src/resolve.ts";
export { slugify };
import { saveChar } from "./chargen.ts";
import { isRestricted } from "../src/gifts.ts";

/** Tiers a total-price package subsumes (supplement Ch.4 Alpha II/III). */
function packageIncludes(
  q: IQuality | IPower | undefined,
): string[] {
  if (!q || !("totalCost" in q) || !q.totalCost) return [];
  return q.includes ?? [];
}

export async function done(u: IUrsamuSDK, c: ICinChar): Promise<void> {
  if (c.status === "none") c.status = "draft";
  await saveChar(u, c);
  u.send(formatCg(u.util.displayName(u.me, u.me), c));
}

export async function setAttr(
  u: IUrsamuSDK,
  c: ICinChar,
  rest: string,
): Promise<void> {
  const [name, lv] = rest.split("=");
  const value = parseInt(lv ?? "", 10);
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
  const pool = validatePool(c);
  if (pool !== true) {
    u.send(`%cr${pool}%cn`);
    return;
  }
  await done(u, c);
}

export async function setSkill(
  u: IUrsamuSDK,
  c: ICinChar,
  rest: string,
): Promise<void> {
  const [name, lv] = rest.split("=");
  const m = resolveSkill(name);
  if ("error" in m) {
    u.send(`%cr${m.error}%cn`);
    return;
  }
  const slug = m.slug;
  const value = parseInt(lv ?? "", 10);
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
  await done(u, c);
}

export async function addTrait(
  u: IUrsamuSDK,
  c: ICinChar,
  rest: string,
  kind: "quality" | "drawback",
): Promise<void> {
  const e = traitEntry(rest);
  if (!e) {
    u.send(`Usage: +cg/${kind} <name>=<rating>`);
    return;
  }
  if ("error" in e) {
    u.send(`%cr${e.error}%cn`);
    return;
  }
  if (isRestricted(e.slug)) {
    u.send(
      `${e.slug} requires staff conferral — ask staff (+gift/grant).`,
    );
    return;
  }
  const v = validateQuality(e.slug, kind);
  if (v !== true) {
    u.send(`%cr${v}%cn`);
    return;
  }
  const q = traitDef(e.slug);
  if (q && "max" in q && q.max && e.level > q.max) {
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
  const list = kind === "quality" ? c.qualities : c.drawbacks;
  const found = list.find((x) => x.slug === e.slug);
  if (found) {
    if (found.granted) {
      // The package's levels are free, but buying more of the same
      // trait is a purchase: the extra levels are charged.
      if (e.level <= found.level) {
        u.send(
          `%cr${
            q?.name ?? e.slug
          } ${found.level} is already granted by your template%cn.`,
        );
        return;
      }
      found.grantedLevel = found.level;
    }
    const old = { ...found };
    found.level = e.level;
    if (e.note) found.note = e.note;
    applyTemplate(c);
    const rePool = validatePool(c);
    if (rePool !== true) {
      Object.assign(found, old);
      applyTemplate(c);
      u.send(`%cr${rePool}%cn`);
      return;
    }
    await done(u, c);
    u.send(
      `${q?.name ?? e.slug} re-leveled to %cy${e.level}%cn — ` +
        `%cy${traitCost(e.slug, e.level)} Quality point(s)%cn` +
        (found.grantedLevel !== undefined
          ? ` (the template's ${found.grantedLevel} are free).`
          : "."),
    );
    return;
  }
  const missing = prereqMissing(
    c,
    (q as { prereq?: IPrereq })?.prereq,
    packageIncludes(q),
  );
  if (missing.length) {
    u.send(`%crRequires: ${missing.join(", ")}%cn`);
    return;
  }
  const gate = purchaseGate(c, e.slug, e.level);
  if (gate !== true) {
    u.send(`%cr${gate}%cn`);
    return;
  }
  const approval = (q as { approval?: string })?.approval;
  if (approval) u.send(`%cyNote:%cn ${approval}`);
  // A total-price package replaces the tiers it includes (supplement Ch.4:
  // "Alpha II — 6 points total. Includes Alpha I and adds ...").
  const subsumed = packageIncludes(q);
  const removed = subsumed
    .map((s) => {
      const i = c.qualities.findIndex((x) => x.slug === s);
      if (i < 0) return null;
      return c.qualities.splice(i, 1)[0];
    })
    .filter((x): x is IQEntry => x !== null);
  list.push(e);
  if (kind === "quality") autoTemplate(c, e.slug);
  applyTemplate(c);
  const pool = validatePool(c);
  if (pool !== true) {
    list.pop();
    for (const r of removed) c.qualities.push(r);
    applyTemplate(c);
    u.send(`%cr${pool}%cn`);
    return;
  }
  await done(u, c);
  if (subsumed.length) {
    u.send(
      `${q?.name ?? e.slug} purchased (package total ` +
        `${q?.cost ?? 0} points, includes ${subsumed.join(", ")}).`,
    );
  }
}

export async function removeTrait(
  u: IUrsamuSDK,
  c: ICinChar,
  rest: string,
): Promise<void> {
  const slug = slugify(rest.split("=")[0]);
  const rm = (list: IQEntry[]) => {
    const i = list.findIndex((e) => e.slug === slug);
    if (i >= 0) list.splice(i, 1);
    return i >= 0;
  };
  const removedTf = templateForQuality(slug);
  const ok = rm(c.qualities) || rm(c.drawbacks);
  if (ok) {
    if (removedTf && c.template === removedTf) clearTemplate(c);
    else applyTemplate(c);
  }
  u.send(ok ? `${slug} removed.` : `%crNot found%cn: ${slug}`);
  if (ok) await done(u, c);
}

export function info(slug: string): string {
  const s = skillDef(slug);
  if (s) {
    return [
      `%ch${s.name}%cn`,
      `Linked attribute: ${s.attr}`,
      `Cost: 1/level to 5, +3 per level after (6=8, 7=11, 8=14).`,
    ].join("%r");
  }
  return traitInfo(slug);
}

export async function submit(u: IUrsamuSDK, c: ICinChar): Promise<void> {
  if (c.status === "approved") {
    u.send("Character is locked.");
    return;
  }
  const missing = checkRequired(c);
  const problems = cgProblems(c);
  if (missing.length || problems.length) {
    u.send(
      "%crCannot submit%cn — " +
        [...missing, ...problems].join("; "),
    );
    return;
  }
  c.status = "submitted";
  await saveChar(u, c);
  u.send("Character submitted for staff approval.");
}
