---
layout: layout.vto
title: Project Layout
description: Monorepo vs game project, where plugins go, where commands live, and how to find any command.
---

# Project Layout

Volund-grade orientation: which folder you're standing in, where plugins
go, and where commands actually come from.

## Two checkouts, two jobs

| You want to… | Use | How |
|---|---|---|
| Run or build a game | A **game project** scaffolded by the CLI | `deno run -A jsr:@ursamu/cli/create my-game` |
| Hack on the engine | The **monorepo** (`github.com/UrsaMU/ursamu`) | `git clone …` + `my-game --local` |

The monorepo is **not** a playable game. It holds the engine
(`packages/core`, `packages/mush`), official plugins (`packages/help`,
`packages/channels`, `packages/builder`, …), docs, and tests. Always run
something: scaffold a game first. Running the engine bare (no plugins)
is possible but rough — no help topics, no channels, no building verbs.

Directory-by-directory tour of the monorepo:
[Repo map](../development/repo-map.md) (also root `MAP.md`).
## Game project layout

```
my-game/
├── config/config.json    Ports, game.* settings, server.plugins (JSR list)
├── src/main.ts           Entry point — calls mu() from @ursamu/mush
├── src/plugins/*/       YOUR local plugins (auto-discovered, see below)
├── help/                 Game-level help .md files (served by @ursamu/help)
├── text/                 default_connect.txt and other login text
├── wiki/                 File-based wiki pages
├── scripts/              daemon.sh / stop.sh / restart.sh / status.sh
├── data/                 Database files (git-ignored)
└── deno.json             Tasks (start, daemon, status, stop) + import map
```

## Where plugins go (two kinds)

1. **JSR packages** — listed in `config/config.json` under
   `server.plugins`, e.g. `["@ursamu/help", "@ursamu/channels"]`.
   Loaded at boot from the import map. This is how the default stack
   (help, channels, builder, bbs, mail, wiki, web, site) arrives.
2. **Local folders** — any directory `src/plugins/<name>/` containing an
   `index.ts` that default-exports an `IPlugin` (`init` / `remove`) is
   auto-loaded. Commands must be registered with `addCmd` at **module
   load time** (import `./commands.ts` from `index.ts`), never inside
   `init()`. Scaffold one with `deno run -A jsr:@ursamu/cli plugin
   my-feature` from the game root.

Official plugin catalog:
[official-plugins](../plugins/official-plugins.md).

## Where commands live

| Layer | Location | Example |
|---|---|---|
| Engine verbs | Monorepo `packages/mush/src/verbs/` — wired by `loadDefaultCommands()` in `packages/mush/src/commands/addCmd.ts` | `look`, `say`, `pose`, `@set`, `@dig`-adjacent admin verbs |
| Plugin commands | Monorepo `packages/<plugin>/src/…` or game `src/plugins/<name>/…`, via `addCmd({ name, pattern, lock, help, exec })` | `help` (@ursamu/help), channel aliases, `+bbpost` |
| Softcode | In-DB `$`-patterns, `SCRIPT`/`SCRIPT_NODE` attributes, exits | Custom room/object behaviors |

Dispatch order for every line of input
(`packages/mush/src/commands/`):

1. Interceptors → `SCRIPT_NODE` attrs → **native `addCmd` match**
   (including the `@`/`+`-stripped retry) → `$`-patterns → exits
2. Bare unmatched text → `say` (speech UX) — **except** `help`-like
   verbs, `say`/`pose` forms, and `@`/`+`/`/`-prefixed input, which stay
   explicit and fall to `Huh?`
3. Nothing matched → `command:fail` hook → `Huh? Type 'help' for help.`
   (or an install hint when `@ursamu/help` is absent).

## Finding any command

- **In-game:** `commands` lists everything you can use, grouped by
  category. `help <command>` shows one entry. `help`, `+help`, `@help`
  are the same lookup.
- **Docs:** [Command Reference](./commands.md) for the built-in set;
  each plugin's JSR page for its own commands.
- **Code:** search for `addCmd({` — every in-game command registers
  that way, with its `pattern`, `lock`, `category`, and `help:` text
  inline. Engine verbs: `packages/mush/src/verbs/`. Plugin commands:
  `packages/<plugin>/src/` (monorepo) or `src/plugins/` (your game).

## Why `help` once said itself aloud

Bare-engine runs (no `@ursamu/help`) had no `help` command, so the
speech fallback turned `help` into `say "help"`. That no longer
happens: `help`-like input never autosays, the engine ships a built-in
`help`/`commands` fallback from the live registry, and the full
`@ursamu/help` plugin additionally accepts `+help` / `@help`.
