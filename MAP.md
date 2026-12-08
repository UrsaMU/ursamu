# UrsaMU Repo Map

This checkout is the **monorepo**, not a playable game. Scaffold a
local game before you try to play or smoke-test UI
(`README.md` → Work on the engine).

Use this file when you land in the tree and need to know which
directory owns what.

## Start here

| I want to… | Go to |
|---|---|
| Run a game from this checkout | `README.md` (local scaffold) |
| Understand monorepo vs game | `docs/guides/project-layout.md` |
| Contribute (branch, PR, checks) | `CONTRIBUTING.md` |
| Full contributor workflow | `docs/development/contributing.md` |
| Find a command's code | Grep `addCmd({` under `packages/` |
| Command docs (in-game text) | `packages/<plugin>/help/` |
| Official plugin catalog | `docs/plugins/official-plugins.md` |
| Write a plugin | `docs/plugins/first-plugin.md` |
| API / SDK shapes | `docs/llms.md`, `docs/api/` |
| Agent / AI coding rules | `AGENTS.md` |

## Root directories

| Dir | What it is | Who cares |
|---|---|---|
| `packages/` | Engine + first-party plugins | Everyone |
| `docs/` | Docs source (Lume); `_site/` generated | Writers |
| `tests/` | Engine-level Deno tests | Contributors |
| `unfinished/` | Incubator packages and games | Contributors |
| `games/` | Local test games (not templates) | System devs |
| `system/` | Sandbox script runtime | Engine devs |
| `config/` | Sample server config | Operators |
| `data/` | Local DB files (git-ignored) | Runtime only |
| `logs/` | Local server logs (git-ignored) | Debugging |
| `text/` | Login / connect text | Operators |
| `wiki/` | Seed wiki pages | Operators |
| `help/` | Seed help files | Operators |
| `scripts/` | Ops scripts (`daemon.sh`, …) | Operators |
| `tools/` | Dev tooling (`check-boundaries.ts`) | Contributors |
| `types/` | Shared type shims | Engine devs |

There is **no** root `src/` or root `mod.ts`. Engine code lives under
`packages/mush/` and `packages/core/`.

## `packages/` — engine, services, systems

### Engine and front ends

| Package | Role |
|---|---|
| `core` | Transports, database, plugin loader |
| `mush` | Engine — world, commands, softcode |
| `cli` | `create` / `plugin` / `update` |
| `site` | Public shell, `/play` |
| `web` | Staff console, `/admin/` |

### Services (any game)

`bbs`, `builder`, `channels`, `combat`, `discord`, `events`,
`help`, `jobs`, `lang`, `mail`, `map`, `scene`, `vendor`,
`wiki`, `ai-gm` (monorepo-only agentic GM).

### Game systems

`wod20th`, `dnd`, `cyberpunk`, `cinematic`.
`sw5e` is data/WIP (no full package manifest yet).

### Package shape

```
packages/<name>/
  index.ts or mod.ts   # plugin / package entry
  commands.ts          # addCmd registrations (module load)
  src/ or core/        # logic
  help/                # in-game help .md
  tests/               # package tests
  showcases/           # optional demo flows
  README.md
```

Workspace members are listed in root `deno.json` → `"workspace"`.
Some dirs under `packages/` (for example `web`, `scene`) may exist
on disk and still sit outside that list until promoted.

## Engine internals (where code actually is)

| Need | Path |
|---|---|
| Verbs (`look`, `say`, …) | `packages/mush/src/verbs/` |
| Command pipeline / `addCmd` | `packages/mush/src/commands/` |
| Softcode evaluator | `packages/mush/src/softcode/` |
| Core REST routes | `packages/mush/src/routes/` |
| DB / transports / loader | `packages/core/src/` |
| Sandbox scripts | `system/scripts/` |

## `unfinished/` and `games/`

- `unfinished/packages/` — incubator (`cofd`, `sprawl`, `mekton`,
  `cities`, `theme-studio`, `utopia`). Promote by moving to
  `packages/` with tests, help, and a showcase.
- `unfinished/games/` and `games/` — local test games, not CLI
  templates. Do not treat them as the supported game layout.

## `docs/` map

| Area | Contents |
|---|---|
| `guides/` | Install, play, operate, softcode, SDK |
| `plugins/` | Authoring + official catalog |
| `api/` | SDK, REST |
| `development/` | Contributing, testing, **this map** |
| `configuration/` | `config.json`, secrets |
| `extending/` | Extension patterns |
| `child-games/` | Multi-game notes |
| `_site/` | Generated — never edit by hand |

## Finding anything

```bash
# Command implementation
rg 'addCmd\(\{' packages/

# Engine verbs only
rg 'addCmd\(\{' packages/mush/src/verbs/

# REST routes
rg registerPluginRoute packages/

# Hooks
rg 'gameHooks\.on' packages/

# Per-package docs
ls packages/<name>/README.md
```

In-game: `commands` lists what you can run; `help <topic>` reads
from plugin `help/` files.

## Day-to-day monorepo commands

```bash
deno task test            # engine tests under tests/
deno task packages:test   # packages/*/tests/
deno lint
deno task packages:check  # typecheck core + mush
deno task docs            # docs site at :3001
deno task boundaries      # core must not import mush
```

Pre-commit order mirrors CI (see `CONTRIBUTING.md`).

## Stale traps (do not follow)

| Path | Problem |
|---|---|
| Root `src/` | Does not exist — use `packages/` |
| Root `mod.ts` | Does not exist — use `packages/mush/mod.ts` |
| Bare monorepo start | Scaffold a game, or use server tasks |
