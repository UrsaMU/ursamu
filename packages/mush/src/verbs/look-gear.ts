import type { IDBObj, IUrsamuSDK } from "../commands/types.ts";

export interface IGearSlots {
  worn: IDBObj[];
  wielded: IDBObj[];
}

export type GearResolver = (
  u: IUrsamuSDK,
  actor: IDBObj,
  target: IDBObj,
  items: IDBObj[],
) => IGearSlots | null | Promise<IGearSlots | null>;

const _resolvers: GearResolver[] = [];
const ITEM_LINE_MAX = 76;

/** Register a system-specific gear resolver (last non-null wins). */
export function registerGearResolver(fn: GearResolver): void {
  _resolvers.push(fn);
}

/** Remove a previously registered gear resolver. */
export function unregisterGearResolver(fn: GearResolver): void {
  const i = _resolvers.lastIndexOf(fn);
  if (i >= 0) _resolvers.splice(i, 1);
}

/** Resolve worn/wielded/carrying buckets for direct visible things. */
export async function resolveGear(
  u: IUrsamuSDK,
  actor: IDBObj,
  target: IDBObj,
  items: IDBObj[],
): Promise<{ worn: IDBObj[]; wielded: IDBObj[]; carrying: IDBObj[] }> {
  let resolved: IGearSlots | null = null;
  for (let i = _resolvers.length - 1; i >= 0; i--) {
    const res = await _resolvers[i](u, actor, target, items);
    if (res != null) {
      resolved = res;
      break;
    }
  }

  const worn = resolved
    ? resolved.worn
    : items.filter((o) => o.state?.worn === true);
  const wornIds = new Set(worn.map((o) => o.id));
  const wielded = (resolved
    ? resolved.wielded
    : items.filter((o) => o.state?.wielded === true))
    .filter((o) => !wornIds.has(o.id));
  const usedIds = new Set([...wornIds, ...wielded.map((o) => o.id)]);
  const carrying = items.filter((o) => !usedIds.has(o.id));

  return { worn, wielded, carrying };
}

function visLen(s: string): number {
  return s.replace(/%c[a-zA-Z]/g, "").length;
}

/** Stack identical display names in order as "Name" or "Name x2". */
export function stackItemNames(
  u: IUrsamuSDK,
  actor: IDBObj,
  items: IDBObj[],
): string[] {
  const map = new Map<string, { label: string; count: number }>();
  for (const item of items) {
    const raw = u.util.displayName
      ? String(u.util.displayName(item, actor) || "").trim()
      : "";
    const label = raw || String(item.state?.name ?? item.name ?? "Unknown");
    const key = label.replace(/%c[a-zA-Z]/g, "").toLowerCase();
    const hit = map.get(key);
    if (hit) hit.count++;
    else map.set(key, { label, count: 1 });
  }
  return [...map.values()].map((e) =>
    e.count > 1 ? `${e.label} x${e.count}` : e.label
  );
}

/** Format "  Label: item1, item2" wrapped at 76 cols with aligned indent. */
export function formatItemLine(
  label: string,
  names: string[],
  colored = true,
): string {
  if (names.length === 0) return "";
  const prefixPlain = `  ${label}: `;
  const contIndent = prefixPlain.length;
  const lines: string[] = [];
  let cur = "";
  let isFirst = true;

  const pushLine = (text: string, first: boolean) => {
    if (!colored) {
      const lead = first ? prefixPlain : " ".repeat(contIndent);
      lines.push(`${lead}${text}`);
      return;
    }
    if (first) {
      lines.push(`  %cr${label}: %cn%ch%cw${text}%cn`);
    } else {
      lines.push(`${" ".repeat(contIndent)}%ch%cw${text}%cn`);
    }
  };

  for (let i = 0; i < names.length; i++) {
    const token = i < names.length - 1 ? `${names[i]},` : names[i];
    const sep = cur ? " " : "";
    const candidate = `${cur}${sep}${token}`;
    if (contIndent + visLen(candidate) <= ITEM_LINE_MAX || !cur) {
      cur = candidate;
    } else {
      pushLine(cur, isFirst);
      isFirst = false;
      cur = token;
    }
  }
  if (cur) pushLine(cur, isFirst);
  return lines.join("\n");
}
