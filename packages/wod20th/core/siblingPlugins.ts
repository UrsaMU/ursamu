// core/siblingPlugins.ts -- Soft-dependency sibling plugin detection.
// Init-time only: index.ts warns once per missing sibling at boot.

/** Sibling plugins wod20th soft-depends on (optional host features). */
export const SIBLING_PLUGINS = [
  { id: "@ursamu/mail", impact: "mail notifications sink unavailable" },
  { id: "@ursamu/channels", impact: "bboard/channel hooks unavailable" },
] as const;

export type SiblingPlugin = (typeof SIBLING_PLUGINS)[number];

/** True when a plugins list entry names the given sibling package. */
function listHasSibling(list: string[], id: string): boolean {
  const needle = id.toLowerCase();
  const short = id.replace("@ursamu/", "").toLowerCase();
  return list.some((p) => {
    const s = String(p).toLowerCase();
    return s.includes(needle) || s.includes(`ursamu/${short}`);
  });
}

/** Return siblings not present in server.plugins list. */
export function missingSiblingPlugins(
  plugins: string[] | null | undefined,
): SiblingPlugin[] {
  const list = plugins ?? [];
  return SIBLING_PLUGINS.filter((s) => !listHasSibling(list, s.id));
}
