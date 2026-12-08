/**
 * @module @ursamu/mail
 *
 * In-game mail (stable 2.5 on mush 1.x) — drafts, folders,
 * attachments, quota, and expiry. See docs/STABLE.md.
 */

export { plugin as default, plugin as mailPlugin } from "./src/index.ts";
export type { IMail } from "./src/mailDbo.ts";
export { EXPIRY_SWEEP_MS, MAIL_QUOTA, mailDb } from "./src/mailDbo.ts";
export {
  countPlayerMail,
  getMyMail,
  resolveNames,
  runExpirySweep,
} from "./src/mailHelpers.ts";
export { mailRouteHandler } from "./src/routes.ts";
export {
  getDraft,
  getMailState,
  type MailPlayerState,
  setDraft,
} from "./src/draft.ts";
