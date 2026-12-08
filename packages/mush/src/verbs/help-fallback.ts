/**
 * help-fallback.ts — built-in discovery when @ursamu/help isn't installed.
 *
 * Two registrations:
 *   `commands` — ALWAYS loaded (no conflict with any plugin). Lists the
 *     live addCmd registry grouped by category, lock-filtered for the viewer.
 *   `help` fallback — registered ONLY when no `help` command exists
 *     (i.e. @ursamu/help not installed). Accepts `help`, `+help`, `@help`
 *     so MUX muscle memory works. Shows per-command help from the registry
 *     and points at @ursamu/help for the full file/DB system.
 *
 * Wiring:
 *   - loadDefaultCommands() imports this module → `commands` registers.
 *   - main.ts calls ensureHelpFallback() AFTER initializePlugins() so a
 *     real `help` (plugin) always wins and the fallback never shadows it.
 */
import { addCmd, cmds } from "../commands/addCmd.ts";
import type { IUrsamuSDK } from "../commands/types.ts";
import { evaluateLock } from "../world/locks.ts";

function slugifyCmd(name: string): string {
  return name.toLowerCase().replace(/\s+/g, "-");
}

/** Matches `commands`, `@commands`, `+commands` (optional /category). */
export const COMMANDS_PATTERN =
  /^(?:commands|@commands|\+commands)(?:\/(\S+))?\s*(.*)/i;

/**
 * Matches `help` / `+help` / `@help` (optional /section). The negative
 * lookahead keeps +help/set|del|reload routing to the admin commands.
 */
export const HELP_FALLBACK_PATTERN =
  /^(?:help|@help|\+help)(?!\/(?:set|del|reload)\b)(?:\/(section))?\s*(.*)/i;

async function visibleCmds(u: IUrsamuSDK) {
  const out: { name: string; category: string; help?: string }[] = [];
  for (const c of cmds) {
    if ((c as { hidden?: boolean }).hidden) continue;
    // Skip the fallback's own help when listing (avoid self-reference noise).
    if (c.name === "__help_fallback") continue;
    try {
      if (!(await evaluateLock(c.lock || "", u.me, u.me))) continue;
    } catch {
      continue;
    }
    out.push({ name: c.name, category: c.category || "General", help: c.help });
  }
  out.sort((a, b) =>
    a.category.localeCompare(b.category) || a.name.localeCompare(b.name)
  );
  return out;
}

// ── commands (always) ────────────────────────────────────────────────────

addCmd({
  name: "commands",
  pattern: COMMANDS_PATTERN,
  lock: "connected",
  category: "General",
  help: `commands[/category]  — List built-in commands you can use.

Examples:
  commands           List every command, grouped by category.
  commands combat    List only commands in the "combat" category.
  help <command>     Show detail for one command (full text when @ursamu/help is installed).`,
  exec: async (u: IUrsamuSDK) => {
    // `commands combat` (bare arg) lands in args[1]; `commands/combat`
    // puts it in args[0]. Accept either.
    const filter = (u.cmd.args[0] ?? u.cmd.args[1] ?? "").toLowerCase().trim();
    const list = await visibleCmds(u);
    const kept = filter
      ? list.filter((c) => c.category.toLowerCase() === filter)
      : list;
    if (filter && kept.length === 0) {
      const cats = [...new Set(list.map((c) => c.category))].sort();
      u.send(
        `No commands in category '${filter}'. Categories: ${
          cats.join(", ") || "(none)"
        }.`,
      );
      return;
    }
    const lines: string[] = [];
    let lastCat = "";
    for (const c of kept) {
      if (c.category !== lastCat) {
        lastCat = c.category;
        lines.push(`%ch${lastCat}%cn`);
      }
      const firstLine = (c.help ?? "").split("\n")[0]?.trim();
      lines.push(
        firstLine ? `  ${c.name} — ${firstLine}` : `  ${c.name}`,
      );
    }
    lines.push(
      `%ch${kept.length} command(s).%cn Try 'help <command>' for detail.`,
    );
    u.send(lines.join("%r"));
  },
});

// ── help fallback (only when @ursamu/help missing) ───────────────────────

let _fallbackRegistered = false;

function hasRealHelp(): boolean {
  return cmds.some((c) =>
    c.name !== "__help_fallback" &&
    ["help", "+help", "@help"].includes(String(c.name ?? "").toLowerCase())
  );
}

/**
 * Register the fallback `help` (help/+help/@help) iff no real help
 * command is registered. Call AFTER all plugins load. Idempotent.
 */
export function ensureHelpFallback(): void {
  if (_fallbackRegistered) return;
  if (hasRealHelp()) return;
  _fallbackRegistered = true;

  addCmd({
    // Internal name — never collides with the plugin's `help`.
    name: "__help_fallback",
    // +help/set|del|reload belong to @ursamu/help's admin cmds when the
    // plugin IS installed; the negative lookahead keeps this fallback
    // from swallowing them in mixed states.
    pattern: HELP_FALLBACK_PATTERN,
    lock: "connected",
    category: "General",
    help:
      `help [<topic>]  — Show help for a topic or command (built-in fallback).`,
    exec: async (u: IUrsamuSDK) => {
      const sw = (u.cmd.args[0] ?? "").toLowerCase().trim();
      const raw = u.util.stripSubs(u.cmd.args[1] ?? "").trim();
      const topic = slugifyCmd(raw);

      const list = await visibleCmds(u);

      if (sw === "section") {
        const entries = topic
          ? list.filter((c) => c.category.toLowerCase() === topic)
          : [];
        if (!topic) {
          const cats = [...new Set(list.map((c) => c.category))].sort();
          u.send(
            `Help sections: ${
              cats.join(", ") || "(none)"
            }.%rUse 'help/section <name>' or 'help <command>'.`,
          );
          return;
        }
        if (entries.length === 0) {
          u.send(`No help available for '%ch${topic}%cn'.`);
          return;
        }
        u.send(
          [
            `%ch${topic.toUpperCase()}%cn`,
            ...entries.map((c) => `  ${c.name}`),
          ].join("%r"),
        );
        return;
      }

      if (!topic) {
        const cats = [...new Set(list.map((c) => c.category))].sort();
        u.send(
          [
            `%chHELP (built-in)%cn — ${list.length} command(s).`,
            `Sections: ${cats.join(", ") || "(none)"}.`,
            `Use 'help <command>' for detail, 'commands' to list all.`,
            `Install @ursamu/help for file/DB topics (help mail, +help/set, ...).`,
          ].join("%r"),
        );
        return;
      }

      const hit = list.find((c) => slugifyCmd(c.name) === topic);
      if (hit?.help) {
        u.send(hit.help);
        return;
      }
      u.send(
        `No help available for '%ch${topic}%cn'. Try 'commands' to list commands.`,
      );
    },
  });
}
