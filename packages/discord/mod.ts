/**
 * @module @ursamu/discord
 *
 * Discord bridge for UrsaMU (stable 1.0) — webhooks, two-way
 * channel chat, /help. Stable surface: docs/STABLE.md.
 */

export { default, default as discordPlugin } from "./src/index.ts";
export type { IDiscordBotCredentials, IDiscordConfig } from "./src/config.ts";
export {
  clearChannelLink,
  clearWebhook,
  gameChannelForDiscord,
  getBotCredentials,
  getDiscordConfig,
  getWebhookUrl,
  setChannelLink,
  setPublicUrl,
  setWebhook,
} from "./src/config.ts";
export { postWebhook } from "./src/webhook.ts";
export type { DiscordEmbed, WebhookPayload } from "./src/webhook.ts";
export { clean, COLORS, resolveAvatar } from "./src/helpers.ts";
export {
  formatDiscordChannelBody,
  injectChannelMessage,
  onGameChannelMessage,
} from "./src/channel-bridge.ts";
export type { IChannelMessageEvent } from "./src/channel-bridge.ts";
export {
  embedForEntry,
  embedForIndex,
  embedForSection,
  markdownToDiscord,
  truncateDiscord,
} from "./src/help-embed.ts";
