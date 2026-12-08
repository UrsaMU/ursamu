/**
 * Optional helpers — plugins may also dynamic-import @ursamu/site.
 * These re-export the same APIs for a single import path.
 */

export {
  clearSiteMenuBlocks,
  DEFAULT_LEFT_MENU,
  expandLeftMenuTemplate,
  listSiteMenuBlocks,
  registerSiteMenuBlock,
  resolvePluginMenuBlocks,
  unregisterSiteMenuBlock,
} from "./menu.ts";
export type {
  ExpandMenuOptions,
  SiteMenuBlockContext,
  SiteMenuBlockHandler,
  SiteMenuBlockResult,
  SiteMenuItem,
} from "./menu.ts";

export {
  clearSiteNav,
  filterSiteNav,
  listSiteNav,
  mergeSiteNav,
  registerSiteNav,
  siteNavRequireMet,
  unregisterSiteNav,
} from "./site-nav.ts";
export type { SiteNavAuthCtx, SiteNavRegistration } from "./site-nav.ts";
export {
  clearSiteStatic,
  getSiteStaticRoot,
  isSiteStaticId,
  listSiteStatic,
  registerSiteStatic,
  unregisterSiteStatic,
} from "./site-static.ts";
export type { SiteStaticRegistration } from "./site-static.ts";
