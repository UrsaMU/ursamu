/**
 * @module @ursamu/core
 *
 * Generic multiplayer text-server infrastructure.
 * No MUSH, no world model, no softcode — just the engine.
 *
 * Layers above this (e.g. @ursamu/mush) supply the game-specific concepts.
 */

// Server / transports
export { createServer } from "./src/server/index.ts";
export {
  applySessionTermSize,
  clampTermHeight,
  clampTermWidth,
  closeSocket,
  handleWebSocketConnection,
  isRateLimitedForAuth,
  listSocketIds,
  sendPayload,
  websocketTransport,
} from "./src/server/websocket.ts";
export {
  accumulateNaws,
  DO,
  DONT,
  IAC,
  NAWS_OPTION,
  parseNawsBytes,
  SB,
  SE,
  stripIacBytes,
  telnetTransport,
  WILL,
  WONT,
} from "./src/server/telnet.ts";
export {
  formatRemoteAddr,
  httpTransport,
  registerFallback,
  registerRoute,
  shouldSkipSecurityRewrap,
} from "./src/server/http.ts";
export type { ICoreServer, ITransport } from "./src/server/types.ts";

// Input dispatch
export { addHandler, removeHandler } from "./src/dispatch/handler.ts";
export {
  addMiddleware,
  clearMiddleware,
  getMiddleware,
  removeMiddleware,
} from "./src/dispatch/middleware.ts";
export { runPipeline } from "./src/dispatch/pipeline.ts";
export type {
  ICoreContext,
  ICoreHandler,
  IMiddlewareFn,
} from "./src/dispatch/types.ts";

// Plugin system
export {
  forceLoadPlugins,
  getPlugin,
  initializePlugins,
  listPlugins,
  loadPlugins,
  registerPlugin,
  unloadPlugin,
} from "./src/plugins/loader.ts";
export type { IPlugin, IPluginDep } from "./src/plugins/types.ts";

// Event bus
export { gameHooks } from "./src/events/hooks.ts";
export type { CoreHookMap } from "./src/events/types.ts";

// Database
export { DBO } from "./src/database/dbo.ts";
export type { Query } from "./src/database/types.ts";
export {
  absolutizeDbPath,
  DEFAULT_DENOKV_DB,
  DEFAULT_TYPEGRAPH_DB,
  ensureTypegraphDataDir,
  pickTypegraphDbRaw,
  resolveDenokvDbPath,
  resolveTypegraphDbPath,
} from "./src/database/path.ts";

// Session
export { sessions } from "./src/session/store.ts";
export { createToken, verifyToken } from "./src/session/jwt.ts";
export type { ISession } from "./src/session/types.ts";

// Broadcast
export {
  broadcastAll,
  notify,
  registerSender,
  resolveWrapWidth,
  send,
  setFormatter,
  shouldWordWrap,
  trackedSockets,
  trackSocket,
  untrackSocket,
  wordWrap,
} from "./src/broadcast/send.ts";
export { rooms } from "./src/broadcast/rooms.ts";

// Queue
export { queue, registerExecutor } from "./src/queue/index.ts";
export type { IQueueEntry, ISemEntry } from "./src/queue/index.ts";

// Config
export {
  getAllConfig,
  getConfig,
  initConfig,
  setConfig,
} from "./src/config/mod.ts";

// Logging
export { log } from "./src/logging/index.ts";
export type { LogLevel } from "./src/logging/types.ts";

// Text assets
export { getText, registerText } from "./src/assets/index.ts";
