/**
 * @module @ursamu/cli
 *
 * UrsaMU command-line tools: project scaffolding, plugin management,
 * engine update, and shell script management.
 *
 * Entry points (run directly with deno run -A):
 *   src/ursamu.ts   — interactive CLI dispatcher
 *   src/create.ts   — project + plugin scaffolding
 *   src/plugin.ts   — plugin install / update / remove / list / info
 *   src/update.ts   — engine version upgrade
 *   src/scripts.ts  — shell script management
 *   src/client.ts   — local dev telnet client
 *
 * Exported for programmatic use:
 */

// Scaffolding functions
export { scaffoldProject } from "./src/create-project.ts";
export { scaffoldPlugin } from "./src/create-plugin.ts";
export type { PluginScaffoldOpts } from "./src/create-plugin.ts";

// Data / templates
export {
  DEFAULT_PLUGINS_MANIFEST,
  GAME_PROJECT_TASKS,
} from "./src/game-project-tasks.ts";
export * as templates from "./src/create-templates.ts";

// Types shared across CLI modules
export type {
  PluginManifest,
  Registry,
  RegistryEntry,
  RemotePluginEntry,
  RemoteRegistry,
} from "./src/types.ts";

// Plugin security guards and git clone helpers
export {
  buildCloneArgs,
  buildCloneSteps,
  isSafePluginName,
  isSafePluginUrl,
  isShaRef,
  runGitStep,
} from "./src/plugin-security.ts";
export type {
  ManifestEntry,
  PluginDep,
  PluginsManifest,
} from "./src/plugin-security.ts";

// Plugin installer errors
export {
  PluginCloneError,
  PluginConflictError,
  PluginDepNameError,
  PluginDepUrlError,
  PluginInstallError,
  PluginRenameError,
  PluginSemverError,
  PluginVersionError,
} from "./src/pluginErrors.ts";

// Semver helpers
export {
  checkSatisfies,
  parseRangeOrThrow,
  parseVersionOrThrow,
} from "./src/pluginSemver.ts";

// Transaction
export { InstallTxn } from "./src/pluginTxn.ts";
export type { TxnDirRecord, TxnRecord, TxnRegRecord } from "./src/pluginTxn.ts";

// Dependency resolver
export {
  makeDefaultCtx,
  readPluginMeta,
  readPluginVersion,
  resolveDeps,
  verifyDepRanges,
} from "./src/pluginDeps.ts";
export type { ResolveDepsCtx } from "./src/pluginDeps.ts";

// Clone / install
export { cloneAndMove } from "./src/pluginDepsInstall.ts";
export type { CloneAndMoveCtx } from "./src/pluginDepsInstall.ts";

// High-level ensure
export { ensurePlugins } from "./src/ensurePlugins.ts";

// Packages JSR Wizard
export { runPackagesWizard } from "./src/packages.ts";
