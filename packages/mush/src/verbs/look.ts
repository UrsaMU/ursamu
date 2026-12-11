import { addCmd } from "../commands/addCmd.ts";
import type { IDBObj, IUrsamuSDK } from "../commands/types.ts";
import {
  divider,
  footer,
  header,
  registerFormatHandler,
  resolveFormat,
} from "../format/handlers.ts";
import { getConfig } from "@ursamu/core";
import { dbrefWithFlags } from "../world/flags.ts";
import {
  buildLookLayout,
  buildSingleLookLayout,
  prefersUiLayout,
} from "./look-ui.ts";
import { gameHooks } from "@ursamu/core";
import {
  formatItemLine,
  resolveGear,
  stackItemNames,
} from "./look-gear.ts";
import {
  formatParagraphs,
  hasViews,
  viewsAvailableLine,
} from "./views-format.ts";

const WIDTH = 78;
const NO_DESCRIPTION = "You see nothing special.";

/**
 * Name, or Name(#idFLAGS) for staff/editors.
 * Flag short-codes follow the dbref (dark exit → `#12ed`).
 */
function nameWithDbref(
  display: string,
  obj: IDBObj,
  showDbref: boolean,
): string {
  if (!showDbref) return display;
  return `${display}(${dbrefWithFlags(obj.id, obj.flags)})`;
}

/** Staff or canEdit → show (#id + flag codes). */
function showStaffDbref(actor: IDBObj, canEdit: boolean): boolean {
  return canEdit || canSeeDark(actor);
}

/**
 * Collapse identical carried/room things by display name (×N).
 * Players/exits are never stacked.
 */
function stackThingsByName(
  u: IUrsamuSDK,
  actor: IDBObj,
  things: IDBObj[],
): Array<{ rep: IDBObj; count: number; label: string }> {
  const map = new Map<string, { rep: IDBObj; count: number; label: string }>();
  for (const o of things) {
    const label = u.util.displayName(o, actor) || o.name || "?";
    const key = label.toLowerCase().replace(/%c[a-z]/gi, "").trim();
    const hit = map.get(key);
    if (hit) hit.count++;
    else map.set(key, { rep: o, count: 1, label });
  }
  return [...map.values()];
}

/** Primary display name (strip TinyMUX ;aliases). Moniker first. */
function primaryName(target: IDBObj): string {
  const bag = {
    ...((target as { data?: Record<string, unknown> }).data ?? {}),
    ...(target.state ?? {}),
  } as Record<string, unknown>;
  let raw = String(bag.moniker ?? "").trim();
  if (!raw) {
    const attrs = (bag.attributes as
      | { name?: string; value?: string }[]
      | undefined) ?? [];
    const hit = attrs.find((a) =>
      String(a.name ?? "").toUpperCase() === "MONIKER"
    );
    raw = String(hit?.value ?? "").trim();
  }
  if (!raw) {
    raw = String(
      bag.name ?? target.name ?? "Unknown",
    );
  }
  const primary = raw.split(";")[0]?.trim();
  return primary || raw || "Unknown";
}

function headerName(
  target: IDBObj,
  actor: IDBObj,
  canEdit: boolean,
  u?: IUrsamuSDK,
): string {
  // Prefer SDK displayName (moniker-first) when available
  let base = u?.util?.displayName
    ? String(u.util.displayName(target, actor) || "").trim()
    : "";
  if (!base) base = primaryName(target);
  // IC rooms: plain tag so layout/NAMEFORMAT color can wrap the
  // whole title (including " - zone") without a mid-line %cn reset.
  if (target.flags.has("room") && target.flags.has("ic")) {
    base = `${base} [IC]`;
  }
  return nameWithDbref(
    base,
    target,
    showStaffDbref(actor, canEdit),
  );
}

const visualLen = (s: string): number =>
  s.replace(/<#[0-9a-fA-F]{6}>/g, "")
    .replace(/%c[a-zA-Z]/g, "")
    .replace(/%[nrtbR]/g, "")
    .replace(/\x1b\[[0-9;]*m/g, "")
    .length;

/** Pad/truncate to a fixed visible width (ignores %c / ANSI). */
function padVisual(s: string, width: number): string {
  const raw = String(s ?? "");
  const len = visualLen(raw);
  if (len === width) return raw;
  if (len > width) {
    return truncateVisual(raw, Math.max(1, width - 1)) + "…";
  }
  return raw + " ".repeat(width - len);
}

/** Collapse short-desc to one line (no %r / newline wrap). */
function oneLineDesc(desc: string): string {
  return String(desc ?? "")
    .replace(/%r/gi, " ")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/ +/g, " ")
    .trim();
}

/** Looker NAWS width, capped to WIDTH (78). */
function rowWidth(me: IDBObj): number {
  const bag = {
    ...((me as { data?: Record<string, unknown> }).data ?? {}),
    ...(me.state ?? {}),
  } as Record<string, unknown>;
  const raw = bag.termWidth;
  let n = WIDTH;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    n = Math.trunc(raw);
  } else if (typeof raw === "string" && /^\d+$/.test(raw.trim())) {
    n = parseInt(raw, 10);
  }
  // Never wider than 78; never so narrow rows collapse.
  return Math.max(40, Math.min(WIDTH, n));
}

/**
 * One CONFORMAT row: name | role | idle | short-desc
 * Fixed cells; whole row clipped to looker width (≤78, no wrap).
 */
function conformatCells(
  name: string,
  role: string,
  idle: string,
  desc: string,
  width: number = WIDTH,
): string {
  // Name 25 + role/idle; short-desc fills the rest (clipped to width).
  // 1 + 25 + 1 + 8 + 1 + 4 + 1 + short-desc
  const NAME_W = 25;
  const ROLE_W = 8;
  const IDLE_W = 4;
  const prefix = " " +
    padVisual(name, NAME_W) + " " +
    padVisual(role || "", ROLE_W) + " " +
    padVisual(idle || "", IDLE_W) + " ";
  const maxDesc = Math.max(0, width - visualLen(prefix));
  let body = oneLineDesc(desc);
  if (maxDesc <= 0) {
    return truncateVisual(prefix.replace(/\s+$/, ""), width);
  }
  if (visualLen(body) > maxDesc) {
    body = truncateVisual(body, Math.max(1, maxDesc - 1)) + "…";
  }
  const row = (prefix + body).replace(/\s+$/, "");
  if (visualLen(row) <= width) return row;
  return truncateVisual(row, Math.max(1, width - 1)) + "…";
}

/** Turn MUSH %r / %t into real whitespace before wrap. */
function normalizeDescNewlines(text: string): string {
  return text
    .replace(/%r/gi, "\n")
    .replace(/%t/gi, " ")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");
}

function wordWrap(text: string, width: number): string {
  const out: string[] = [];
  for (const paragraph of normalizeDescNewlines(text).split("\n")) {
    if (paragraph.trim() === "") {
      out.push("");
      continue;
    }
    let i = 0;
    while (
      i < paragraph.length && (paragraph[i] === " " || paragraph[i] === "\t")
    ) i++;
    const indent = paragraph.slice(0, i);
    const indentW = visualLen(indent);
    if (visualLen(paragraph) <= width) {
      out.push(paragraph);
      continue;
    }
    const words = paragraph.slice(i).split(" ");
    let line = indent + words[0];
    let lineLen = indentW + visualLen(words[0]);
    for (let w = 1; w < words.length; w++) {
      const wl = visualLen(words[w]);
      if (lineLen + 1 + wl > width) {
        out.push(line);
        line = words[w];
        lineLen = wl;
      } else {
        line += " " + words[w];
        lineLen += 1 + wl;
      }
    }
    if (line.length > 0) out.push(line);
  }
  return out.join("\n");
}

function nColumn(items: string[], n: number, width: number): string {
  const inner = width - 1;
  const colW = Math.floor(inner / n);
  const rows: string[] = [];
  for (let i = 0; i < items.length; i += n) {
    const row = items.slice(i, i + n);
    const cells = row.map((c, j) => {
      const cell = visualLen(c) > colW - 1
        ? truncateVisual(c, Math.max(4, colW - 2)) + "…"
        : c;
      if (j === row.length - 1) return cell;
      const pad = Math.max(1, colW - visualLen(cell));
      return cell + " ".repeat(pad);
    });
    rows.push(" " + cells.join(""));
  }
  return rows.join("\n");
}

/** Pick 1–3 columns so every exit fits without overflow. */
function exitColumns(items: string[], width: number): string {
  if (items.length === 0) return "";
  const maxLen = Math.max(...items.map(visualLen));
  let cols = 3;
  if (maxLen > 36 || items.length <= 2) cols = 2;
  if (maxLen > 50 || items.length === 1) cols = 1;
  return nColumn(items, cols, width);
}

function truncateVisual(s: string, max: number): string {
  if (visualLen(s) <= max) return s;
  let out = "";
  for (const ch of s) {
    const next = out + ch;
    if (visualLen(next) > max) break;
    out = next;
  }
  return out;
}

function exitDisplay(e: IDBObj): string {
  const raw = (e.state.name as string) || e.name || "";
  const parts = raw.split(";").map((p) => p.trim()).filter(Boolean);
  const name = parts[0] || "???";
  const alias = parts[1] || "";
  if (alias && alias.toLowerCase() !== name.toLowerCase()) {
    return `<%cc${alias.toUpperCase()}%cn> ${name}`;
  }
  return name;
}

function isExitObj(o: IDBObj): boolean {
  for (const f of o.flags) {
    if (String(f).toLowerCase() === "exit") return true;
  }
  return false;
}

/** Staff+ always see dark exits; others need canEdit (owner/control). */
function canSeeDark(actor: IDBObj): boolean {
  return (
    actor.flags.has("wizard") ||
    actor.flags.has("admin") ||
    actor.flags.has("superuser") ||
    actor.flags.has("staff") ||
    actor.flags.has("storyteller")
  );
}

/**
 * Exits listed on look. DARK exits are hidden unless the looker is
 * staff or can edit the exit. When none remain, callers skip the
 * whole Exits section (including parent EXITFORMAT).
 */
export async function visibleExitsForLook(
  u: IUrsamuSDK,
  actor: IDBObj,
  exits: IDBObj[],
): Promise<IDBObj[]> {
  const out: IDBObj[] = [];
  const staff = canSeeDark(actor);
  for (const e of exits) {
    if (!e.flags.has("exit")) continue;
    if (!e.flags.has("dark") || staff) {
      out.push(e);
      continue;
    }
    if (await u.canEdit(actor, e)) out.push(e);
  }
  return out;
}

async function renderRoom(
  u: IUrsamuSDK,
  actor: IDBObj,
  target: IDBObj,
  showContents: boolean,
  canEdit: boolean,
): Promise<string> {
  const lines: string[] = [];

  const displayName = headerName(target, actor, canEdit);
  const nameOverride = await resolveFormat(
    u,
    target,
    "NAMEFORMAT",
    displayName,
  );
  lines.push(nameOverride ?? header(displayName, "=", WIDTH));
  lines.push("");

  const idescRaw = actor.location === target.id
    ? await u.attr.get(target.id, "IDESC")
    : null;
  const rawDesc = idescRaw || (target.state.description as string) ||
    NO_DESCRIPTION;
  const parsedDesc = u.util.parseDesc
    ? await u.util.parseDesc(rawDesc, actor, target)
    : rawDesc;
  const descOverride = await resolveFormat(u, target, "DESCFORMAT", parsedDesc);
  if (descOverride != null) {
    lines.push(descOverride);
  } else {
    const wrapped = wordWrap(parsedDesc, WIDTH - 1);
    const indented = wrapped.split("\n").map((line) =>
      line.trim() ? " " + line : ""
    ).join("\n");
    lines.push(indented);
  }

  const contents = target.contents || [];
  const characters = contents.filter((o) =>
    o.flags.has("player") && o.flags.has("connected")
  );
  const objects = contents.filter((o) =>
    !o.flags.has("player") && !isExitObj(o) && !o.flags.has("room")
  );
  // Prefer a fresh DB query for exits — contents can lag after @open/@dig.
  let exitPool = contents.filter(isExitObj);
  try {
    const found = await u.db.search({ location: target.id });
    const fromDb = found.filter(isExitObj);
    if (fromDb.length >= exitPool.length) exitPool = fromDb;
  } catch {
    /* keep contents pool */
  }
  const exits = await visibleExitsForLook(u, actor, exitPool);

  if (showContents) {
    const visible = [...characters, ...objects];
    if (visible.length > 0) {
      const idList = visible.map((o) => `#${o.id}`).join(" ");
      const conOverride = await resolveFormat(u, target, "CONFORMAT", idList);
      if (conOverride != null) {
        lines.push(conOverride);
      } else {
        if (characters.length > 0) {
          lines.push(divider("Players", "-", WIDTH));
          for (const c of characters) {
            const disp = u.util.displayName(c, actor);
            const canEditChar = await u.canEdit(actor, c);
            lines.push(
              ` ${
                nameWithDbref(
                  disp,
                  c,
                  showStaffDbref(actor, canEditChar),
                )
              }`,
            );
          }
        }
        if (objects.length > 0) {
          lines.push(divider("Contents", "-", WIDTH));
          for (const s of stackThingsByName(u, actor, objects)) {
            const canEditObj = await u.canEdit(actor, s.rep);
            const base = s.count > 1 ? `${s.label} ×${s.count}` : s.label;
            lines.push(
              ` ${
                nameWithDbref(
                  base,
                  s.rep,
                  showStaffDbref(actor, canEditObj),
                )
              }`,
            );
          }
        }
      }
    }
  }

  // No visible exits → omit section entirely (no divider, no EXITFORMAT).
  if (exits.length > 0) {
    const idList = exits.map((e) => `#${e.id}`).join(" ");
    const exitOverride = await resolveFormat(u, target, "EXITFORMAT", idList);
    if (exitOverride != null) {
      lines.push(exitOverride);
    } else {
      lines.push(divider("Exits", "-", WIDTH));
      const sorted = [...exits].sort((a, b) =>
        exitDisplay(a).localeCompare(exitDisplay(b))
      );
      const exitStrings = await Promise.all(sorted.map(async (e) => {
        const disp = exitDisplay(e);
        const canEditExit = await u.canEdit(actor, e);
        return nameWithDbref(
          disp,
          e,
          showStaffDbref(actor, canEditExit),
        );
      }));
      lines.push(exitColumns(exitStrings, WIDTH));
    }
  }

  if (hasViews(u, target)) {
    lines.push("", viewsAvailableLine(WIDTH));
  }

  lines.push(footer("", "=", WIDTH));
  return lines.join("\n");
}

async function visibleDirectThings(
  u: IUrsamuSDK,
  actor: IDBObj,
  target: IDBObj,
): Promise<IDBObj[]> {
  const staff = canSeeDark(actor);
  const out: IDBObj[] = [];
  for (const o of target.contents || []) {
    if (o.flags.has("player") || isExitObj(o) || o.flags.has("room")) {
      continue;
    }
    if (!o.flags.has("dark") || staff || (await u.canEdit(actor, o))) {
      out.push(o);
    }
  }
  return out;
}

export async function renderSingleItemLines(
  u: IUrsamuSDK,
  actor: IDBObj,
  target: IDBObj,
  showContents: boolean,
  colored = true,
): Promise<string[]> {
  if (isExitObj(target)) return [];
  const items = await visibleDirectThings(u, actor, target);
  if (items.length === 0) return [];

  if (target.flags.has("player")) {
    const { worn, wielded, carrying } = await resolveGear(
      u,
      actor,
      target,
      items,
    );
    const out: string[] = [];
    if (worn.length > 0) {
      out.push(
        formatItemLine("Worn", stackItemNames(u, actor, worn), colored),
      );
    }
    if (wielded.length > 0) {
      out.push(
        formatItemLine("Wielded", stackItemNames(u, actor, wielded), colored),
      );
    }
    if (carrying.length > 0) {
      out.push(
        formatItemLine(
          "Carrying",
          stackItemNames(u, actor, carrying),
          colored,
        ),
      );
    }
    return out;
  }

  if (!showContents) return [];
  return [
    formatItemLine("Contents", stackItemNames(u, actor, items), colored),
  ];
}

async function renderSingle(
  u: IUrsamuSDK,
  actor: IDBObj,
  target: IDBObj,
  showContents: boolean,
  _canEdit: boolean,
): Promise<string> {
  const displayName = u.util.displayName
    ? String(u.util.displayName(target, actor) || "").trim() ||
      primaryName(target)
    : primaryName(target);
  const nameOverride = await resolveFormat(
    u,
    target,
    "NAMEFORMAT",
    displayName,
  );
  const headerPart = nameOverride ?? header(displayName, "=", WIDTH);

  const idescRaw = actor.location === target.id
    ? await u.attr.get(target.id, "IDESC")
    : null;
  const rawDesc = (idescRaw || (target.state.description as string) || "")
    .trim();
  const parsedDesc = rawDesc
    ? (u.util.parseDesc
      ? await u.util.parseDesc(rawDesc, actor, target)
      : rawDesc)
    : "";
  const descOverride = await resolveFormat(
    u,
    target,
    "DESCFORMAT",
    parsedDesc || "No description set.",
  );
  const descPart = descOverride != null
    ? descOverride
    : parsedDesc
    ? formatParagraphs(parsedDesc).join("\n\n")
    : "  %ch%cxNo description set.%cn";

  const itemLines = await renderSingleItemLines(
    u,
    actor,
    target,
    showContents,
    true,
  );
  const parts = [headerPart, descPart];
  if (itemLines.length > 0) parts.push(itemLines.join("\n"));
  if (hasViews(u, target)) parts.push(viewsAvailableLine(WIDTH));

  return `${parts.join("\n\n")}\n${footer("", "=", WIDTH)}`;
}

async function lookDescription(
  u: IUrsamuSDK,
  actor: IDBObj,
  target: IDBObj,
): Promise<string> {
  const idescRaw = actor.location === target.id
    ? await u.attr.get(target.id, "IDESC")
    : null;
  const rawDesc = idescRaw ||
    (target.state.description as string) ||
    NO_DESCRIPTION;
  return u.util.parseDesc
    ? await u.util.parseDesc(rawDesc, actor, target)
    : rawDesc;
}

/**
 * Load live contents for a look target. Rooms get contents via
 * resolveRoom; things from util.target() do not — bags/containers
 * would otherwise always look empty.
 */
async function hydrateLookContents(
  u: IUrsamuSDK,
  target: IDBObj,
): Promise<void> {
  try {
    const found = await u.db.search({ location: target.id });
    // Empty search must not wipe preloaded contents (tests, lagging
    // adapters). Prefer DB when it returns at least one object.
    if (Array.isArray(found) && found.length > 0) {
      target.contents = found;
    }
  } catch {
    /* keep target.contents if already set */
  }
}

export async function execLook(u: IUrsamuSDK): Promise<void> {
  const actor = u.me;
  const arg = (u.cmd.args[0] || "").trim();

  if (actor.flags.has("blind")) {
    u.send("You can't see anything!");
    return;
  }

  let lookTarget: IDBObj = u.here;
  if (arg) {
    const target = await u.util.target(actor, arg);
    if (!target) {
      u.send("I can't find that here.");
      return;
    }
    const canEditTarget = await u.canEdit(actor, target);
    if (target.flags.has("dark") && !canEditTarget && !canSeeDark(actor)) {
      u.send("I can't find that here.");
      return;
    }
    lookTarget = target;
  }

  // Base look: always resolve what is inside the target from DB.
  await hydrateLookContents(u, lookTarget);

  const canEditTarget = await u.canEdit(actor, lookTarget);
  const isOpaque = lookTarget.flags.has("opaque");
  // Opaque: hide contents unless canEdit. Else show (containers,
  // players, rooms). Dark room: hide CONFORMAT unless staff/edit.
  let showContents = !isOpaque || canEditTarget;
  if (
    lookTarget.flags.has("room") &&
    lookTarget.flags.has("dark") &&
    !canEditTarget &&
    !canSeeDark(actor)
  ) {
    showContents = false;
  }

  // Web FE: structured interactive layout (Figma look blocks).
  // Telnet: classic 78-col text.
  if (prefersUiLayout(u)) {
    const description = await lookDescription(u, actor, lookTarget);
    const headerTitle = headerName(
      lookTarget,
      actor,
      canEditTarget,
      u,
    );

    let exits: IDBObj[] = [];
    if (lookTarget.flags.has("room")) {
      let exitPool = (lookTarget.contents || []).filter(isExitObj);
      try {
        const found = await u.db.search({
          location: lookTarget.id,
        });
        const fromDb = found.filter(isExitObj);
        if (fromDb.length >= exitPool.length) exitPool = fromDb;
      } catch {
        /* keep contents pool */
      }
      exits = await visibleExitsForLook(u, actor, exitPool);
    }

    const ctx = {
      u,
      actor,
      target: lookTarget,
      showContents,
      canEdit: canEditTarget,
      exits,
      headerTitle,
      description,
    };
    let components = lookTarget.flags.has("room")
      ? await buildLookLayout(ctx)
      : await buildSingleLookLayout(ctx);

    // Plugins may append actions (e.g. D&D attack/focus on mobs).
    const uiBag = {
      u,
      actor,
      target: lookTarget,
      components,
      isRoom: lookTarget.flags.has("room"),
    };
    try {
      // deno-lint-ignore no-explicit-any
      await (gameHooks as any).emit?.("look:ui", uiBag);
      if (Array.isArray(uiBag.components)) {
        components = uiBag.components;
      }
    } catch {
      /* plugin look UI is best-effort */
    }

    u.ui.layout({
      components,
      meta: {
        type: "look",
        targetId: lookTarget.id,
        isRoom: lookTarget.flags.has("room"),
      },
    });
  } else {
    let out = lookTarget.flags.has("room")
      ? await renderRoom(
        u,
        actor,
        lookTarget,
        showContents,
        canEditTarget,
      )
      : await renderSingle(
        u,
        actor,
        lookTarget,
        showContents,
        canEditTarget,
      );
    const textBag = {
      u,
      actor,
      target: lookTarget,
      text: out,
    };
    try {
      // deno-lint-ignore no-explicit-any
      await (gameHooks as any).emit?.("look:text", textBag);
      if (typeof textBag.text === "string") out = textBag.text;
    } catch {
      /* ignore */
    }
    u.send(out);
  }

  if (!lookTarget.flags.has("room")) {
    const odesc = await u.attr.get(lookTarget.id, "ODESC");
    if (odesc) {
      const actorName = u.util.displayName(actor, actor);
      u.here.broadcast(`${actorName} ${odesc}`, {
        exclude: [actor.id],
      } as Record<string, unknown>);
    }
  }
}

addCmd({
  name: "look",
  pattern: /^(?:look|l)(?:\s+(.*))?$/i,
  lock: "connected",
  category: "Navigation",
  help:
    `look [<object>]  — Look at your surroundings or examine a specific object.

Without an argument, looks at the room you are in.
Aliases: l

Examples:
  look
  look sword
  look Alice`,
  exec: execLook,
});

// ---------------------------------------------------------------------------
// Default CONFORMAT handler
// ---------------------------------------------------------------------------

const ROLE_TAGS = [
  { flag: "wizard", display: "(Wizard)" },
  { flag: "superuser", display: "(Root)" },
  { flag: "admin", display: "(Admin)" },
  { flag: "staff", display: "(Staff)" },
];

// Keep short — long prompt + name/role/idle overflows narrow terms.
const SHORTDESC_PROMPT = "%ch%cx&short-desc me=<desc>%cn";

function coloredName(obj: IDBObj): string {
  const moniker = (obj.state?.moniker as string) || "";
  if (moniker) return moniker;
  const rawName = (obj.state?.name as string) || obj.name || "Unknown";
  const nameColor = (obj.state?.name_color as string) || "";
  if (nameColor && rawName.length > 0) {
    return `${nameColor}${rawName[0]}%cn%ch%cw${rawName.slice(1)}%cn`;
  }
  return rawName;
}

function formatIdle(lastCommand: number | undefined): string {
  if (lastCommand === undefined || isNaN(lastCommand)) return "%ch%cx0s%cn";
  const diff = Math.floor((Date.now() - lastCommand) / 1000);
  if (diff <= 0) return "%ch%cx0s%cn";
  if (diff < 60) return `%cg${diff}s%cn`;
  if (diff < 600) return `%cg${Math.floor(diff / 60)}m%cn`;
  if (diff < 3600) return `%cy${Math.floor(diff / 60)}m%cn`;
  if (diff < 86400) return `%cy${Math.floor(diff / 3600)}h%cn`;
  return `%ch%cx${Math.floor(diff / 86400)}d%cn`;
}

function getShortDesc(obj: IDBObj): string {
  // Hydrated objects expose storage `data` as `state`.
  const attrs =
    (obj.state?.attributes as { name?: string; value?: string }[]) ||
    [];
  const sd = attrs.find((a) =>
    a.name?.toLowerCase() === "short-desc" ||
    a.name?.toLowerCase() === "shortdesc"
  );
  if (sd?.value) return sd.value;
  // Flat state keys used by some plugins / set commands.
  const flat = (obj.state?.["short-desc"] as string | undefined) ||
    (obj.state?.shortdesc as string | undefined);
  return flat || "";
}

function roleTag(obj: IDBObj): string {
  // Empty array is truthy — treat missing/empty as "use built-in defaults".
  const configured = getConfig<
    Array<{ flag: string; display: string }>
  >("plugins.globals.theme.look.roleTags");
  const tags = Array.isArray(configured) && configured.length > 0
    ? configured
    : ROLE_TAGS;
  for (const t of tags) {
    if (obj.flags?.has(t.flag)) return t.display;
  }
  return "";
}

export const defaultConformatHandler = async (
  u: IUrsamuSDK,
  target: IDBObj,
  idList: string,
): Promise<string | null> => {
  const ids = idList.split(" ").map((id) => id.replace("#", "").trim()).filter(
    Boolean,
  );
  const contents = target.contents || [];
  const visibleObjs = ids
    .map((id) => contents.find((c) => c.id === id))
    .filter((o): o is IDBObj => o != null);

  const actor = u.me;
  const width = rowWidth(actor);
  const characters = visibleObjs.filter((o) =>
    o.flags.has("player") && o.flags.has("connected")
  );
  const objects = visibleObjs.filter((o) =>
    !o.flags.has("player") && !o.flags.has("exit") && !o.flags.has("room")
  );

  const lines: string[] = [];

  if (characters.length > 0) {
    lines.push(divider("Players", "-", width));
    for (const c of characters) {
      const cName = coloredName(c);
      const idle = formatIdle(c.state?.lastCommand as number);
      const role = roleTag(c);
      const desc = getShortDesc(c) || SHORTDESC_PROMPT;
      const canEditChar = await u.canEdit(actor, c);
      const nameWithRef = nameWithDbref(
        cName,
        c,
        showStaffDbref(actor, canEditChar),
      );
      lines.push(conformatCells(nameWithRef, role, idle, desc, width));
    }
  }

  if (objects.length > 0) {
    lines.push(divider("Contents", "-", width));
    for (const s of stackThingsByName(u, actor, objects)) {
      const disp = s.count > 1 ? `${s.label} ×${s.count}` : s.label;
      const canEditObj = await u.canEdit(actor, s.rep);
      const name = nameWithDbref(
        disp,
        s.rep,
        showStaffDbref(actor, canEditObj),
      );
      const sd = getShortDesc(s.rep);
      // Same 4 cells as players so columns line up in the room
      lines.push(conformatCells(name, "", "", sd, width));
    }
  }

  if (lines.length === 0) return null;
  return lines.join("\n");
};

registerFormatHandler("CONFORMAT", defaultConformatHandler);
