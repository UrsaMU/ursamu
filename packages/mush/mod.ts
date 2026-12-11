/**
 * @module @ursamu/mush
 *
 * MUSH world layer built on @ursamu/core (stable 1.0).
 *
 * Provides: IDBObj world model, flag/lock system, TinyMUX softcode
 * engine, addCmd/IUrsamuSDK command API, format pipeline, configurable
 * layout chrome (game.layout.*), and essential MUSH verbs.
 *
 * Re-exports everything from @ursamu/core so game code only needs one
 * import. Stable vs evolving surface: docs/STABLE.md.
 */

export * from "@ursamu/core";

// World model
export type {
  IAttribute,
  IDBOBJ,
  IDBObj,
  IGameTime,
} from "./src/world/types.ts";
export {
  chanHistory,
  chans,
  counters,
  createObj,
  dbojs,
  Obj,
  playerTags,
  scenes,
  serverTags,
  texts,
  userFuncs,
  zoneMemberships,
} from "./src/world/dbobjs.ts";
export {
  dbrefWithFlags,
  flagCodes,
  flags,
  parseFlagExpr,
  unknownFlagNames,
} from "./src/world/flags.ts";
export {
  callLockFunc,
  evaluateLock,
  registerLockEvaluator,
  registerLockFunc,
  validateLock,
} from "./src/world/locks.ts";
export type { LockFunc } from "./src/world/locks.ts";
export {
  attrFlagsOf,
  canEditAttr,
  canEditObject,
  canSeeAttr,
  canSetAttr,
  isPrivileged,
  isWizardPlus,
  ownerPrivRank,
  privRank,
} from "./src/world/permissions.ts";
export type { FlagSource } from "./src/world/permissions.ts";
export { hydrate } from "./src/world/dbobjs.ts";
export { buildContext } from "./src/world/context.ts";
export type { GameContext } from "./src/world/context.ts";
export { gameClock } from "./src/world/game-clock.ts";
export { InterceptorService } from "./src/world/interceptor-service.ts";
export { intentRegistry } from "./src/world/intent-registry.ts";
export type {
  IntentDefinition,
  IntentRegistry,
} from "./src/world/intent-registry.ts";
export {
  findCaretMatches,
  fireCaretPatterns,
  registerCaretExecutor,
} from "./src/world/caret-patterns.ts";
export type { CaretMatch } from "./src/world/caret-patterns.ts";
export { findDollarPattern, matchGlob } from "./src/world/dollar-patterns.ts";
export type { DollarMatch } from "./src/world/dollar-patterns.ts";
export {
  listNameMatches,
  nameMatches,
  nameMatchesExact,
  nameParts,
  parseNameOrdinal,
  pickNameMatch,
} from "./src/world/name-match.ts";
export type {
  Intent,
  InterceptorCandidate,
} from "./src/world/interceptor-service.ts";
export type {
  ChannelMessageEvent,
  MailReceivedEvent,
  MoveEvent,
  ObjectCreatedEvent,
  ObjectDestroyedEvent,
  ObjectEvent,
  ObjectModifiedEvent,
  ObjectMovedEvent,
  OocEvent,
  PageEvent,
  PoseEvent,
  SayEvent,
  SceneClearEvent,
  SceneCreatedEvent,
  ScenePoseEvent,
  SceneSetEvent,
  SceneTitleEvent,
  SessionEvent,
} from "./src/events/types.ts";

// Softcode
export {
  runSoftcode,
  runSoftcodeSimple,
  softcodeEngine,
} from "./src/softcode/engine.ts";
export {
  isTimedOut,
  isTooDeep,
  makeSubCtx,
  restoreRegisters,
  snapshotRegisters,
  toLibCtx,
} from "./src/softcode/context.ts";
export type {
  EvalContext as SoftcodeEvalContext,
  UrsaEvalContext,
} from "./src/softcode/context.ts";
export type {
  DbAccessor as SoftcodeDbAccessor,
  OutputAccessor as SoftcodeOutputAccessor,
} from "./src/softcode/context.ts";
export { createNoise, resetNoiseState } from "@ursamu/mushcode/eval";
export { entries, lookup, register } from "./src/softcode/stdlib/registry.ts";
export type { StdlibFn } from "./src/softcode/stdlib/registry.ts";
export { lookupSub, registerSub } from "./src/softcode/stdlib/subRegistry.ts";
export {
  SandboxService,
  sandboxService,
  scopedUpdate,
} from "./src/softcode/sandbox.ts";
export type { SandboxRpcHandler } from "./src/softcode/sandbox.ts";
export { SDKService } from "./src/softcode/sdk-service.ts";
export type { SDKContext, SDKObject } from "./src/softcode/sdk-service.ts";

// Command API
export {
  addCmd,
  clearCmds,
  cmds,
  getScript,
  loadDefaultCommands,
  registerScript,
} from "./src/commands/addCmd.ts";
export { createNativeSDK, rewriteStatePaths } from "./src/commands/sdk.ts";
export type {
  DbAccessor,
  FormatSlot,
  ICmd,
  IUrsamuSDK,
  OutputAccessor,
} from "./src/commands/types.ts";
export {
  clearCmdMiddleware,
  listCmdMiddleware,
  registerCmdMiddleware,
  runWithCmdMiddleware,
  unregisterCmdMiddleware,
} from "./src/commands/middleware.ts";
export type {
  CmdMiddleware,
  CmdMiddlewareCtx,
} from "./src/commands/middleware.ts";

// Format pipeline
export {
  _clearFormatHandlers,
  applyLayoutFromConfig,
  center,
  clearLayoutTemplates,
  divider,
  expandLayoutTemplate,
  footer,
  getLayoutTemplates,
  hasLayoutTemplate,
  header,
  ljust,
  markdownToAnsi,
  registerDivider,
  registerFooter,
  registerFormatHandler,
  registerFormatTemplate,
  registerHeader,
  resolveFormat,
  resolveFormatOr,
  resolveGlobalFormat,
  resolveGlobalFormatOr,
  rjust,
  runPluginFormatHandlers,
  setLayoutTemplates,
  unregisterDivider,
  unregisterFooter,
  unregisterFormatHandler,
  unregisterHeader,
} from "./src/format/handlers.ts";
export type {
  FormatHandler,
  LayoutFn,
  LayoutTemplates,
  MarkdownTemplates,
} from "./src/format/handlers.ts";

// Re-export GameHookMap augmentation so consumers get mush event types
export type { MushHookMap } from "./src/events/types.ts";
export { chargenHooks } from "./src/events/chargen.ts";
export type { ChargenHookMap, IChargenApp } from "./src/events/chargen.ts";

// REST routes
export {
  API_RATE_LIMIT,
  API_RATE_WINDOW_MS,
  authenticate,
  authHandler,
  avatarServe,
  configHandler,
  dbObjHandler,
  flagsHandler,
  functionsHandler,
  handleRequest as mushHandleRequest,
  MAX_API_TRACKED_IPS,
  objectsHandler,
  registerMushRoutes,
  sceneHandler,
  setAuthenticator,
} from "./src/routes/index.ts";
export { objectImageServe } from "./src/media/object-image.ts";
export {
  downsampleIfNeeded,
  TARGET_SAVE_BYTES,
} from "./src/media/downsample.ts";
export { execImage } from "./src/verbs/image.ts";
export { registerPluginRoute } from "./src/routes/plugin.ts";
export type { PluginRouteHandler } from "./src/routes/plugin.ts";
export {
  channelHistoryHandler,
  channelsHandler,
  meHandler,
  onlinePlayersHandler,
} from "./src/routes/players.ts";
export { MAX_TRACKED_IPS } from "./src/routes/auth.ts";

// Entrypoints
export { checkAndCreateSuperuser, initializeEngine, mu } from "./src/main.ts";
export { startTelnetServer } from "./src/telnet.ts";
export {
  handleRequest,
  registerUIComponent,
  unregisterUIComponent,
} from "./src/app.ts";
export type { IUIComponent } from "./src/app.ts";

// Verbs barrel — all registered commands (loaded by loadDefaultCommands)
export { setLoadedPlugins } from "./src/verbs/admin-reload.ts";
export { runStartupAttrs } from "./src/world/startup.ts";

// Verb exec functions (re-exported for tests and bridge files)
export {
  execClose,
  execCreateObject,
  execDrop,
  execGet,
  execGive,
  execOpen,
  execPut,
  execUse,
} from "./src/verbs/manipulation.ts";
export {
  type GearResolver,
  type IGearSlots,
  registerGearResolver,
  unregisterGearResolver,
} from "./src/verbs/look-gear.ts";
export {
  defaultConformatHandler,
  execLook,
  renderSingleItemLines,
} from "./src/verbs/look.ts";
export {
  execView,
  execViewsList,
  hasViews,
  viewsAvailableLine,
} from "./src/verbs/views.ts";
export { execHome, execInventory } from "./src/verbs/home.ts";
export {
  actionsComp,
  buildListComponents,
  cmdAction,
  entityListComp,
  getCmdUiTheme,
  headerComp,
  lookAction,
  prefersCmdUi,
  renderListText,
  sendCmdLayout,
  sendListLayout,
  textComp,
} from "./src/verbs/cmd-ui.ts";
export type {
  CmdAction,
  CmdActionItem,
  CmdEntityItem,
  CmdUiComponent,
  CmdUiTheme,
  ListLayoutOpts,
} from "./src/verbs/cmd-ui.ts";
export { enterObject, leaveObject } from "./src/verbs/enter-leave.ts";
export {
  canAccessContainer,
  canEnterObject,
  passesEnterLock,
} from "./src/verbs/container-access.ts";
export {
  execPage,
  execPose,
  execSay,
  execThink,
  execWhisper,
} from "./src/verbs/say.ts";
export {
  execAway,
  execDoing,
  execLast,
  execPoll,
  execScore,
  execWho,
} from "./src/verbs/social.ts";
export {
  execCemit,
  execEmit,
  execFsay,
  execLemit,
  execPemit,
  execRemit,
  execWall,
} from "./src/verbs/emit-exec.ts";
// Channel exec functions now in @ursamu/channels
export type {} from "./src/verbs/channels-exec.ts"; // keep file resolvable for bridge imports
export {
  execBoot,
  execChown,
  execNewpassword,
  execResetToken,
  execShutdown,
  execSite,
  execToad,
} from "./src/verbs/admin.ts";
export { execNuke, execReload } from "./src/verbs/admin-reload.ts";
export { execAlias } from "./src/verbs/alias.ts";
export {
  execConnect,
  execMotd,
  execPassword,
  execQuit,
  execUpdate,
} from "./src/verbs/auth.ts";
export { execPcreate } from "./src/verbs/pcreate.ts";
export { execPs } from "./src/verbs/queue-ps.ts";
export {
  execEntrances,
  execForce,
  execTel,
  execTeleport,
  privLevel,
  REACTIVE_ATTRS,
} from "./src/verbs/world.ts";
export { execSweep } from "./src/verbs/world-sweep.ts";
export { execFind, execFlags } from "./src/verbs/world-find.ts";
export { execStats, execTime } from "./src/verbs/world-info.ts";
export { execJs } from "./src/verbs/js-eval.ts";
export { execAvatar, isPrivateHost } from "./src/verbs/avatar.ts";
export { execReboot } from "./src/verbs/admin-reload.ts";
export { execMoniker } from "./src/verbs/moniker.ts";

// Render utilities
export {
  default as parser,
  resetJsCallCount,
  updateParserSubs,
} from "./src/render/parser.ts";
export { Presenter } from "./src/render/presenter.ts";
export type { IState as IRenderState } from "./src/render/types.ts";

// Event Hooks
export { hooks } from "./src/events/hooks.ts";

// Utilities
export {
  getAttribute,
  isNameTaken,
  isPlayerNameTaken,
  primaryName,
  target,
} from "./src/main_utils.ts";

// Backwards-compat shim — plugins that imported `wsService` before the monorepo split
import { sessions } from "@ursamu/core";
export const wsService: {
  getConnectedSockets(): Array<{ cid: string | undefined; id: string }>;
} = {
  getConnectedSockets(): Array<{ cid: string | undefined; id: string }> {
    return sessions.list().map((s) => ({
      id: s.socketId,
      cid: ((s as unknown as Record<string, unknown>).actorId as
        | string
        | undefined) ?? (s.sessionId || undefined),
    }));
  },
};

/**
 * PluginConfigManager — minimal stub exported for compatibility with
 * external plugins (e.g. ursamu-sgp-plugin) that import this class from
 * `@ursamu/mush`. The real implementation lives inside those plugins;
 * this stub satisfies the named-export requirement so Deno's module loader
 * does not abort on import.
 */
export class PluginConfigManager<
  T extends Record<string, unknown> = Record<string, unknown>,
> {
  private _data: Partial<T>;

  constructor(
    _pluginName: string,
    _defaults: Partial<T> = {},
    _configDir?: string,
  ) {
    this._data = { ..._defaults };
  }

  get<K extends keyof T>(key: K): T[K] | undefined {
    return this._data[key] as T[K] | undefined;
  }

  set<K extends keyof T>(key: K, value: T[K]): void {
    this._data[key] = value;
  }

  getAll(): Partial<T> {
    return { ...this._data };
  }

  async load(): Promise<void> {
    // no-op stub — real persistence lives in the plugin
  }

  async save(): Promise<void> {
    // no-op stub — real persistence lives in the plugin
  }
}
