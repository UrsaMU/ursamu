// commands/help.ts -- LiberationMUSH-style +help index and topics.

import { addCmd, cmds } from "@ursamu/mush";
import type { IUrsamuSDK } from "@ursamu/mush";
import { evaluateLock } from "@ursamu/mush";
import { fromFileUrl, join } from "@std/path";
import { frame } from "../core/format.ts";
import {
  allTopics,
  HELP_CATALOG,
  renderHelpIndex,
  resolveTopicSlug,
  rule,
  sectionBanner,
} from "../core/helpIndex.ts";

/** Absolute path to this plugin's help/ directory. */
const HELP_DIR = fromFileUrl(new URL("../help", import.meta.url));

/**
 * Strip leading YAML frontmatter (`---` … `---`) so topic:/aliases:/section:
 * lines never print in-game. Body-only files pass through unchanged.
 */
function stripFrontmatter(raw: string): string {
  const text = raw.replace(/^\uFEFF/, "");
  if (!text.startsWith("---")) return text;
  const end = text.indexOf("\n---", 3);
  if (end === -1) return text;
  let body = text.slice(end + 4); // past \n---
  if (body.startsWith("\r\n")) body = body.slice(2);
  else if (body.startsWith("\n")) body = body.slice(1);
  return body;
}

/** Load help/<slug>.md; return null if missing. */
async function loadTopic(slug: string): Promise<string | null> {
  const safe = slug.replace(/[^a-z0-9\-_/]/gi, "");
  if (!safe || safe.includes("..")) return null;
  const path = join(HELP_DIR, `${safe}.md`);
  try {
    const raw = await Deno.readTextFile(path);
    return stripFrontmatter(raw);
  } catch {
    return null;
  }
}

/** Format file body for terminal. */
function formatBody(raw: string): string[] {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  while (lines.length && lines[lines.length - 1].trim() === "") {
    lines.pop();
  }
  while (lines.length && lines[0].trim() === "") {
    lines.shift();
  }
  return lines.map((l) => (l.length ? l : " "));
}

function suggestTopics(q: string): string[] {
  const needle = q.toLowerCase();
  return allTopics()
    .filter(
      (t) =>
        t.topic.includes(needle) ||
        t.blurb.toLowerCase().includes(needle),
    )
    .slice(0, 8)
    .map((t) => t.topic);
}

function slugifyCmd(name: string): string {
  return name.toLowerCase().replace(/^[@+]/, "").replace(/\s+/g, "-");
}

/**
 * Latin-1-safe first line of a command's help text (terminal-safe blurb).
 * Replaces non-Latin-1 (e.g. em dash) with a hyphen so MUSH clients don't
 * mojibake on the wire.
 */
export function cmdBlurb(help?: string): string {
  const first = (help ?? "").split("\n")[0]?.trim() ?? "";
  return first.replace(/[^\x00-\xFF]/g, "-").replace(/\u2014/g, "-").trim();
}

/** Commands visible to this viewer, lock-filtered, sorted by category then name. */
export async function visibleCmds(u: IUrsamuSDK) {
  const out: Array<{
    name: string;
    category: string;
    help?: string;
  }> = [];
  for (const c of cmds) {
    if ((c as { hidden?: boolean }).hidden) continue;
    if (String(c.name).toLowerCase() === "+help") continue; // avoid self-reference
    try {
      if (!(await evaluateLock(c.lock || "", u.me, u.me))) continue;
    } catch {
      continue;
    }
    out.push({ name: c.name, category: c.category || "General", help: c.help });
  }
  out.sort(
    (a, b) =>
      a.category.localeCompare(b.category) || a.name.localeCompare(b.name),
  );
  return out;
}

/** Find a registered command matching a topic slug (exact, then unique prefix). */
export function findCmdBySlug(slug: string) {
  const exact = cmds.find((c) => slugifyCmd(c.name) === slug);
  if (exact) return exact;
  const prefs = cmds.filter((c) => slugifyCmd(c.name).startsWith(slug));
  if (prefs.length === 1) return prefs[0];
  return undefined;
}

/** Render runtime commands grouped by category, for the bare +help index. */
export async function renderCmdList(u: IUrsamuSDK): Promise<string> {
  const list = await visibleCmds(u);
  if (!list.length) return "";
  const lines: string[] = [];
  lines.push(sectionBanner("Commands"));
  let lastCat = "";
  for (const c of list) {
    if (c.category !== lastCat) {
      lastCat = c.category;
      lines.push(sectionBanner(lastCat));
    }
    const blurb = cmdBlurb(c.help);
    const line = blurb ? `  ${blurb}` : `  ${c.name}`;
    lines.push(line.length > 78 ? line.slice(0, 78) : line);
  }
  lines.push(rule("="));
  return lines.join("%" + "r");
}

/** Idempotent register (blood.ts + router.ts both import this module). */
const g = globalThis as unknown as { __wod20thHelpRegistered?: boolean };
if (!g.__wod20thHelpRegistered) {
  g.__wod20thHelpRegistered = true;

  addCmd({
    name: "+help",
    pattern: /^\+help(?:\/(\S+))?\s*(.*)/i,
    lock: "connected",
    category: "General",
    help: `+help [<topic>]  -- wod20th help (Liberation-style index).

SYNTAX
  +help                 Full topic index by category.
  +help <topic>         Show a topic (e.g. blood, vtm, pack).
  +help/index           Same as bare +help.
  +help/section <name>  One category only.
  +help <command>       Show a registered command's help (e.g. +help +finger).

EXAMPLES
  +help
  +help vtm
  +help blood
  +help/section Vampire
  +help +finger

SEE ALSO: help (engine), +help vtm`,

    exec: async (u: IUrsamuSDK) => {
      const sw = (u.cmd.args[0] ?? "").toLowerCase().trim();
      const arg = u.util.stripSubs(u.cmd.args[1] ?? "").trim();

      if (
        (!sw && !arg) ||
        sw === "index" ||
        sw === "list" ||
        sw === "topics" ||
        (sw === "section" && !arg)
      ) {
        u.send(renderHelpIndex() + "%r" + (await renderCmdList(u)));
        return;
      }

      if (sw === "section" && arg) {
        const q = arg.toLowerCase();
        const cat = HELP_CATALOG.find(
          (c) =>
            c.name.toLowerCase() === q ||
            c.name.toLowerCase().includes(q),
        );
        if (!cat) {
          u.send(
            `%crUnknown section.%cn Try +help for the full index.`,
          );
          return;
        }
        u.send(renderHelpIndex(cat.name, [cat]));
        return;
      }

      const rawTopic = arg || sw;
      const slug = resolveTopicSlug(rawTopic);
      if (!slug) {
        u.send(renderHelpIndex());
        return;
      }

      const body = await loadTopic(slug);
      if (!body) {
        // Fall back to a registered command's help text.
        const hit = findCmdBySlug(slug);
        if (hit?.help) {
          u.send(cmdBlurb(hit.help));
          return;
        }
        const sug = suggestTopics(slug);
        const hint = sug.length ? `%r  Did you mean: ${sug.join(", ")}` : "";
        u.send(
          `%crNo help for '%ch${slug}%cn'.%cn ` +
            `Type %ch+help%cn for the index.${hint}`,
        );
        return;
      }

      u.send(frame(slug.toUpperCase(), formatBody(body)));
    },
  });
}
