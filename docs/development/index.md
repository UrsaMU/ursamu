---
layout: layout.vto
description: Contribute to UrsaMU — checks, monorepo layout, workflow.
---

# UrsaMU Development

This section covers contributing to UrsaMU: bugs, commands, plugins,
and docs.

**Orientation first:** the monorepo is not a playable game. Read the
[Repo map](./repo-map.md) before you hunt for `src/` at the root
(there is none).

Published pins (see [official plugins](../plugins/official-plugins.md)):
`@ursamu/mush@1.0.40`, `@ursamu/core@1.0.6`, `@ursamu/cli@0.1.6`.

## Pre-commit gauntlet

Every commit must pass these four steps in order — they mirror
`.github/workflows/ci.yml`:

```bash
deno check --unstable-kv packages/mush/mod.ts packages/core/mod.ts
deno lint
deno test tests/ --allow-all --unstable-kv --no-check
deno test tests/security_*.test.ts --allow-all --unstable-kv --no-check
```

If any step fails, the commit is not ready.

## Day-to-day commands

```bash
deno task test            # engine suite under tests/
deno task packages:test   # packages/*/tests/
deno task test:coverage   # LCOV at coverage/lcov.info
deno task packages:check  # typecheck core + mush
deno lint
deno task docs            # docs site → http://localhost:3001/
deno task boundaries      # core must not import mush
```

To run a full stack against this checkout, scaffold a **local** game
(see root README → Work on the engine).

## Monorepo layout (short)

```
packages/
  core/          @ursamu/core — transport, DB, plugin loader
  mush/          @ursamu/mush — world, softcode, addCmd, verbs
  cli/           create / plugin / update
  site/          public portal + /play
  web/           staff console at /admin/
  <plugin>/      first-party services and game systems
docs/            Lume markdown source
tests/           engine-level Deno tests
system/scripts/  sandbox scripts (no Deno APIs)
unfinished/      incubator packages and games
games/           local test games (not templates)
tools/           check-boundaries.ts and friends
```

Full tour with "how do I find X": [Repo map](./repo-map.md).
Game-project layout (scaffolded games):
[project layout](../guides/project-layout.md).

## Packages

- **`@ursamu/core`** (`packages/core/`) — transport, database
  (TypeGraph/PGlite and Deno KV), plugin lifecycle, event bus.
  No MUSH-specific concepts.
- **`@ursamu/mush`** (`packages/mush/`) — `IDBObj`, flags, locks,
  TinyMUX softcode, `addCmd`, full `IUrsamuSDK`. What plugins and
  game scripts import.

Package tests live next to source:

```
packages/core/tests/
packages/mush/tests/
packages/<plugin>/tests/
```

## Where changes go

| Adding | Location |
|--------|----------|
| Engine verb | `packages/mush/src/verbs/` |

| Plugin command | `packages/<plugin>/` via `addCmd` at module load |
| Local game plugin | Game checkout `src/plugins/<name>/` |
| Core REST endpoint | `packages/mush/src/routes/` |
| Plugin REST endpoint | `registerPluginRoute` in plugin `init()` |
| Sandbox script | `system/scripts/<name>.ts` |
| New hook event | Extend `GameHookMap` (declaration merging) |
| Custom lockfunc | `registerLockFunc` in plugin `init()` |
| Format slot | `registerFormatHandler` / softcode template |
| Docs page | `docs/` (never edit `docs/_site/` by hand) |

## Sub-pages

- [Repo map](./repo-map.md) — directory tour and find-anything
- [Testing](./testing.md) — mock SDK, package tests, boundaries
- [Contributing](./contributing.md) — branching, PRs, commits

## Reference

- API surface: [`docs/llms.md`](../llms.md), [`docs/api/`](../api/)
- Project conventions for agents: root `CLAUDE.md`
- Root clone entry:
  [MAP.md](https://github.com/ursamu/ursamu/blob/main/MAP.md),
  [CONTRIBUTING.md](https://github.com/ursamu/ursamu/blob/main/CONTRIBUTING.md)
