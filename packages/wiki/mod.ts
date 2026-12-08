/**
 * @module @ursamu/wiki
 *
 * File-based markdown wiki for UrsaMU.
 */

export { plugin as default } from "./src/index.ts";
export { wikiHooks } from "./src/hooks.ts";
export type { IWikiHooks, WikiHookMap, WikiPageRef } from "./src/hooks.ts";
export {
  ALLOWED_MEDIA_TYPES,
  findPageFile,
  MAX_UPLOAD_BYTES,
  mimeForPath,
  normalisePath,
  parseFrontmatter,
  readPageFile,
  safePath,
  serializePage,
  walkWiki,
  WIKI_DIR,
} from "./src/fs.ts";
export type { WikiMeta, WikiStub } from "./src/fs.ts";
export {
  extractWikilinks,
  resolveWikilinks,
  scanBacklinks,
} from "./src/backlinks.ts";
export { listHistory, readSnapshot, saveSnapshot } from "./src/history.ts";
export { isPrivateIp, isWebhookUrlSafe } from "./src/url-safety.ts";
export { fireWebhook, loadWebhooks, saveWebhooks } from "./src/webhook.ts";
export {
  assetRelPath,
  ASSETS_DIR,
  deletePageMedia,
  IMAGE_EXTS,
  importRemoteMedia,
  listPageMedia,
  publicAssetUrl,
  resolveImageSrc,
  safeAssetName,
  savePageMedia,
  shortImageMarkdown,
} from "./src/media.ts";
export type { MediaItem } from "./src/media.ts";
// Staff SPA moved to @ursamu/web (/admin/).
// admin-static kept in-tree for reference; not registered.
