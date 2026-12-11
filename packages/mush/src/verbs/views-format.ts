import type { IDBObj, IUrsamuSDK } from "../commands/types.ts";
import { footer, header } from "../format/handlers.ts";
import type { IAttribute } from "../world/types.ts";

export const WIDTH = 78;
export const NAME_MAX = 30;
export const TEXT_MAX = 2000;
const NAME_COL = 25;
const PREVIEW_COL = 51;
const BODY_WIDTH = 74;
const NAME_RE = /^[a-zA-Z0-9 '-]+$/;

export interface IViewEntry {
  attrName: string;
  displayName: string;
  text: string;
}

/** Validate a view name and convert it to its VIEW_<NAME> attr key. */
export function parseViewName(
  raw: string,
): { displayName: string; attrName: string } | null {
  const displayName = raw.trim();
  if (!displayName || displayName.length > NAME_MAX) return null;
  if (!NAME_RE.test(displayName)) return null;
  const slug = displayName
    .replace(/['-]/g, "")
    .trim()
    .replace(/\s+/g, "_")
    .toUpperCase();
  if (!slug) return null;
  return { displayName, attrName: `VIEW_${slug}` };
}

/** Fallback title-case display name from a VIEW_<NAME> attribute. */
export function attrToDisplayName(attrName: string): string {
  const raw = attrName.toUpperCase().startsWith("VIEW_")
    ? attrName.slice(5)
    : attrName;
  return raw
    .split("_")
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

function getAttrs(obj: IDBObj): IAttribute[] {
  const bag = (obj as { data?: { attributes?: IAttribute[] } }).data;
  const attrs = (obj.state?.attributes as IAttribute[] | undefined) ??
    bag?.attributes;
  return Array.isArray(attrs) ? attrs : [];
}

function getViewNames(obj: IDBObj): Record<string, string> {
  const bag = (obj as { data?: { viewNames?: Record<string, string> } }).data;
  const map =
    (obj.state?.viewNames as Record<string, string> | undefined) ??
    bag?.viewNames;
  return map && typeof map === "object" ? map : {};
}

/** True if the object has at least one VIEW_ attribute. */
export function hasViews(
  uOrObj: IUrsamuSDK | IDBObj,
  maybeObj?: IDBObj,
): boolean {
  const obj = maybeObj ?? (uOrObj as IDBObj);
  return getAttrs(obj).some((a) =>
    String(a.name ?? "").toUpperCase().startsWith("VIEW_")
  );
}

/** Centered << +views available >> indicator for look integration. */
export function viewsAvailableLine(width = WIDTH): string {
  const plainLen = 22; // "<< +views available >>".length
  const pad = Math.max(0, Math.floor((width - plainLen) / 2));
  return `${" ".repeat(pad)}%ch%cx<<%cn %cr+views%cn %cwavailable%cn %ch%cx>>%cn`;
}

/** Read all views from an object in insertion order. */
export function listViews(obj: IDBObj): IViewEntry[] {
  const names = getViewNames(obj);
  const out: IViewEntry[] = [];
  for (const attr of getAttrs(obj)) {
    const key = String(attr.name ?? "").toUpperCase();
    if (!key.startsWith("VIEW_")) continue;
    const displayName = names[key] || attrToDisplayName(key);
    out.push({
      attrName: key,
      displayName,
      text: String(attr.value ?? ""),
    });
  }
  return out;
}

/** Match a view by exact case-insensitive name, else prefix (first wins). */
export function matchView(
  views: IViewEntry[],
  input: string,
): IViewEntry | null {
  const q = input.trim().toLowerCase();
  if (!q) return null;
  const exact = views.find((v) => v.displayName.toLowerCase() === q);
  if (exact) return exact;
  return views.find((v) => v.displayName.toLowerCase().startsWith(q)) ?? null;
}

/** Collapse %r and line breaks to single spaces for list previews. */
export function collapsePreview(text: string): string {
  return text
    .replace(/%r/gi, " ")
    .replace(/[\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Truncate to max visible chars with "..." (trimming spaces before dots). */
export function cutWithDots(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, Math.max(0, max - 3)).replace(/\s+$/, "");
  return `${cut}...`;
}

/** Split text on %r/newlines into wrapped, 2-space-indented paragraphs. */
export function formatParagraphs(text: string): string[] {
  const normalized = text
    .replace(/%r/gi, "\n")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");
  const rawParas = normalized
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
  return rawParas.map((para) => wrapParagraph(para, BODY_WIDTH));
}

function wrapParagraph(text: string, width: number): string {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length <= width) {
      cur = next;
    } else {
      if (cur) lines.push(`  ${cur}`);
      cur = w;
    }
  }
  if (cur) lines.push(`  ${cur}`);
  return lines.join("\n");
}

/** Render the 78-column +views list screen. */
export function renderViewsList(
  targetName: string,
  views: IViewEntry[],
  hintTarget: string | null,
): string {
  const lines: string[] = [header(`Views: ${targetName}`, "=", WIDTH), ""];
  for (const v of views) {
    const nameCut = cutWithDots(v.displayName, NAME_COL);
    const pad = " ".repeat(Math.max(0, NAME_COL - nameCut.length));
    const prev = cutWithDots(collapsePreview(v.text), PREVIEW_COL);
    lines.push(` %ch%cw${nameCut}%cn${pad}%cw${prev}%cn`);
  }
  const hint = hintTarget
    ? `Type '+view ${hintTarget}/<name>' to read one.`
    : "Type '+view <name>' to read one.";
  lines.push("", ` %ch%cx${hint}%cn`, footer("", "=", WIDTH));
  return lines.join("\n");
}

/** Render the 78-column +view read screen. */
export function renderViewRead(title: string, text: string): string {
  const paras = formatParagraphs(text);
  const lines: string[] = [header(title, "=", WIDTH), ""];
  if (paras.length > 0) lines.push(paras.join("\n\n"));
  lines.push(footer("", "=", WIDTH));
  return lines.join("\n");
}
