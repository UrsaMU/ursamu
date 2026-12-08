/**
 * Canonical task definitions for UrsaMU game projects.
 *
 * Used by both `create.ts` (initial scaffold) and `update.ts` (task sync on upgrade)
 * so there is a single source of truth for what tasks a game project should have.
 */
const DENO_RUN = "deno run -A --minimum-dependency-age=0 " +
  "--unstable-detect-cjs --unstable-kv --unstable-net";

export const GAME_PROJECT_TASKS: Record<string, string> = {
  "start": "bash ./scripts/run.sh",
  "daemon": "bash ./scripts/daemon.sh",
  "stop": "bash ./scripts/stop.sh",
  "restart": "bash ./scripts/restart.sh",
  "status": "bash ./scripts/status.sh",
  "logs": "tail -f logs/main.log logs/telnet.log",
  "update":
    "deno run -A --minimum-dependency-age=0 jsr:@ursamu/cli@0.1.6/update",
  "safe-update": "bash ./scripts/safe-update.sh",
  "safe-update:reboot": "bash ./scripts/safe-update.sh --reboot",
  "server": `${DENO_RUN} --watch ./src/main.ts`,
  "telnet": `${DENO_RUN} ./src/telnet.ts`,
  "config": "deno run -A ./src/cli/config.ts",
  "test": "deno test --allow-all --unstable-kv --no-check " +
    "--minimum-dependency-age=0",
  "showcase": "deno run -A --minimum-dependency-age=0 ./src/cli/showcase.ts",
};

/** Default plugins.manifest.json written into new projects and restored by update. */
export const DEFAULT_PLUGINS_MANIFEST = {
  plugins: [
    {
      name: "builder",
      url: "https://github.com/UrsaMU/builder-plugin",
      ref: "v1.4.0",
      description:
        "World-building commands (@dig, @open, @link, @describe, @examine, and more) plus REST API.",
      ursamu: ">=1.9.5",
    },
    {
      name: "channel",
      url: "https://github.com/UrsaMU/channel-plugin",
      ref: "v1.0.0",
      description:
        "Channel system — alias dispatch, auto-join on login, @chancreate/@chandestroy/@chanset/@channel, message history.",
      ursamu: ">=1.9.27",
    },
    {
      name: "help",
      url: "https://github.com/UrsaMU/help-plugin",
      ref: "v1.0.2",
      description:
        "API-first help system — aggregates command help, per-plugin help folders, and runtime DB entries.",
      ursamu: ">=1.9.0",
    },
    {
      name: "bbs",
      url: "https://github.com/UrsaMU/bbs-plugin",
      ref: "v1.0.1",
      description:
        "Full-featured Myrddin-style BBS — boards, threading, categories, and more.",
      ursamu: ">=1.9.0",
    },
    {
      name: "mail",
      url: "https://github.com/UrsaMU/mail-plugin",
      ref: "v2.4.0",
      description:
        "In-game mail system — drafts, reply/forward, folders, attachments, quota, expiry.",
      ursamu: ">=2.6.0",
    },
    {
      name: "wiki",
      url: "https://github.com/UrsaMU/wiki-plugin",
      ref: "v1.0.0",
      description:
        "File-based markdown wiki — pages, search, history, access control, backlinks.",
      ursamu: ">=1.9.0",
    },
  ],
};

/**
 * Local-dev variant of the plugins manifest for `ursamu create <name> --local`.
 * Uses the `local` field so `ensurePlugins` symlinks from the monorepo instead
 * of cloning from GitHub. Paths are relative to the game project root.
 */
export const LOCAL_PLUGINS_MANIFEST = {
  plugins: [
    {
      name: "builder",
      url: "https://github.com/UrsaMU/builder-plugin",
      description:
        "World-building commands (@dig, @open, @link, @describe, @examine, and more) plus REST API.",
      ursamu: ">=1.9.5",
      local: "../../packages/builder",
    },
    {
      name: "channel",
      url: "https://github.com/UrsaMU/channel-plugin",
      description:
        "Channel system — alias dispatch, auto-join on login, @chancreate/@chandestroy/@chanset/@channel, message history.",
      ursamu: ">=1.9.27",
      local: "../../packages/channels",
    },
    {
      name: "help",
      url: "https://github.com/UrsaMU/help-plugin",
      description:
        "API-first help system — aggregates command help, per-plugin help folders, and runtime DB entries.",
      ursamu: ">=1.9.0",
      local: "../../packages/help",
    },
    {
      name: "bbs",
      url: "https://github.com/UrsaMU/bbs-plugin",
      description:
        "Full-featured Myrddin-style BBS — boards, threading, categories, and more.",
      ursamu: ">=1.9.0",
      local: "../../packages/bbs",
    },
    {
      name: "mail",
      url: "https://github.com/UrsaMU/mail-plugin",
      description:
        "In-game mail system — drafts, reply/forward, folders, attachments, quota, expiry.",
      ursamu: ">=2.6.0",
      local: "../../packages/mail",
    },
    {
      name: "wiki",
      url: "https://github.com/UrsaMU/wiki-plugin",
      description:
        "File-based markdown wiki — pages, search, history, access control, backlinks.",
      ursamu: ">=1.9.0",
      local: "../../packages/wiki",
    },
  ],
};
