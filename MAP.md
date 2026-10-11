# UrsaMU Repo Map

This checkout is the **monorepo**, not a playable game. To run
something, scaffold a game first (`packages/cli`, or
`docs/guides/installation.md`). This file is the contributor tour:
which directory does what, and how to find anything.

## Start here

| I want to… | Go to |
|---|---|
| Run a game | Scaffold one — this repo won't play bare (`README.md`) |
| Understand a game project | `docs/guides/project-layout.md` |
| Find a command's code | Grep `addCmd({` (how every command registers) |
| Command docs | `packages/<plugin>/help/`, or `help <topic>` |
| Add a plugin to my game | `docs/plugins/official-plugins.md` |
| Write a plugin | `docs/plugins/first-plugin.md`, `docs/plugins/basics.md` |
| Contribute | `docs/development/contributing.md` |

## Root directories

| Dir | What it is | Who cares |
|---|---|---|
| `packages/` | Engine + all first-party plugins | Everyone |
| `docs/` | Docs source (markdown); `_site/` is generated | Writers |
| `tests/` | Engine-level Deno tests | Contributors |
| `unfinished/` | Incubator for unpromoted packages/games | Contributors |
| `games/` | Local test games (bridgetown, cpr, dnd, …) | System devs |
| `system/` | Sandbox script runtime (`system/scripts/`) | Engine devs |
| `config/` | Sample server config (`config.json`, `dev.json`) | Operators |
| `data/` | Local runtime database files (git-ignored) | Nobody (generated) |
| `logs/` | Local server logs (git-ignored) | Debugging |
| `text/` | Login text (`default_connect.txt`) | Operators |
| `wiki/` | Seed wiki pages (fiction, lore, news) | Operators |
| `help/` | Seed help files (building, chargen, mail, …) | Operators |
| `scripts/` | Ops scripts (`daemon.sh`, …) | Operators |
| `tools/` | Dev tooling (`check-boundaries.ts`) | Contributors |
| `types/` | Shared type shims | Engine devs |
| `scratch/` | Empty scratchpad | Nobody |

## `packages/` — engine, services, systems

Engine and frontends:

| Package | Role |
|---|---|
| `core` | Transports, database, plugin loader |
| `mush` | The engine — world, commands, softcode |
| `cli` | `create` / `plugin` / `update` scaffolding |
| `site` | Public shell, `/play` |
| `web` | Staff console, `/admin/` |

Services (work in any game):

`bbs`, `builder`, `channels`, `combat`, `discord`, `events`
(calendar + RSVP), `help`, `jobs`, `lang` (speech garbling),
`mail`, `map`, `scene` (instanced RP rooms), `vendor`
(shops), `wiki`, `ai-gm` (agentic GM, monorepo-only).

Game systems:

`wod20th` (VtM/WtA/Mortal/Kinfolk), `dnd` (5e), `cyberpunk`
(Cyberpunk RED), `cinematic` (Cinematic Unisystem).
`sw5e` has no package manifest yet — data/WIP.

Each package follows the same shape: `index.ts` (plugin entry),
`commands.ts` (`addCmd` registrations), `core/` (logic),
`help/` (in-game docs), `tests/`, `showcases/` (demo flows).

## `unfinished/` and `games/`

`unfinished/packages/` (`cofd`, `sprawl`, `mekton`, `cities`,
`theme-studio`, `utopia`) is the incubator: systems under active
development. Older JSR builds of `cofd`/`sprawl` remain
installable. Promotion = move to `packages/` with passing tests,
help files, and a showcase. `unfinished/games/` and `games/` are
local test games, not templates.

## `docs/` map

`guides/` (install, play, operate, code), `plugins/` (authoring +
official catalog), `api/` (SDK, REST), `development/`
(contributing, testing), `configuration/`, `extending/`,
`child-games/`. `_site/` is generated output — never edit it.

## Finding anything

- Command implementation: `grep -r "addCmd({" packages/<plugin>/`
  Engine verbs live in `packages/mush/src/verbs/`.
- Command docs: `packages/<plugin>/help/` (mirrored in-game).
- REST routes: grep `registerPluginRoute` in `packages/<plugin>/`.
- Hooks: grep `gameHooks.on` in `packages/<plugin>/`.
- Per-package docs: `packages/<plugin>/README.md`.
