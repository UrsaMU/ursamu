/**
 * @module @ursamu/site
 *
 * Generic UrsaMU public front-end: court-template framing +
 * design.md tokens + swappable CSS skins.
 *
 * Plugin contributions:
 *   registerSiteNav / registerSiteMenuBlock / registerSiteStatic
 */

export { plugin as default } from "./src/index.ts";
export { plugin } from "./src/index.ts";
export {
  applySkinDefaults,
  markNavActive,
  navHrefIsActive,
  normalizeMount,
  normalizeNavPath,
  readSiteConfig,
  resolveSkinHref,
  SITE_ASSET_V,
} from "./src/config.ts";
export type { SiteNavItem, SitePluginConfig } from "./src/config.ts";
export { injectSiteHtml } from "./src/html.ts";
export {
  getSiteRuntime,
  liveSkinHref,
  resolvedSiteNav,
  setSiteRuntime,
  siteConfigResponse,
  siteStaticHandler,
} from "./src/static.ts";

// ── Plugin contribution APIs ─────────────────────────────────────
export {
  clearSiteMenuBlocks,
  DEFAULT_LEFT_MENU,
  expandLeftMenuTemplate,
  listSiteMenuBlocks,
  registerSiteMenuBlock,
  resolvePluginMenuBlocks,
  unregisterSiteMenuBlock,
} from "./src/menu.ts";
export type {
  ExpandMenuOptions,
  SiteMenuBlockContext,
  SiteMenuBlockHandler,
  SiteMenuBlockResult,
  SiteMenuItem,
} from "./src/menu.ts";

export {
  clearSiteNav,
  filterSiteNav,
  listSiteNav,
  mergeSiteNav,
  registerSiteNav,
  siteNavRequireMet,
  unregisterSiteNav,
} from "./src/site-nav.ts";
export type { SiteNavAuthCtx, SiteNavRegistration } from "./src/site-nav.ts";

export {
  clearSiteStatic,
  getSiteStaticRoot,
  isSiteStaticId,
  listSiteStatic,
  registerSiteStatic,
  safeJoinSiteStatic,
  unregisterSiteStatic,
} from "./src/site-static.ts";
export type { SiteStaticRegistration } from "./src/site-static.ts";

export { builtinSkinsDir, listBuiltinSkins, skinCssHref } from "./src/skins.ts";
export {
  clearRegisteredThemes,
  installedThemesRoot,
  installThemeZip,
  isThemeId,
  listAllThemes,
  listBuiltinThemeEntries,
  listRegisteredThemes,
  registerSiteTheme,
  scanInstalledThemes,
  themeToSiteConfig,
  unregisterSiteTheme,
} from "./src/themes.ts";
export type {
  InstallThemeResult,
  SiteThemeManifest,
  ThemeListItem,
} from "./src/themes.ts";
