# Contributing to UrsaMU

Thanks for landing here. This file is the short GitHub entry point.
The full guide lives in the docs tree.

## Read these first

1. **[MAP.md](MAP.md)** — monorepo tour (there is no root `src/`)
2. **[docs/development/contributing.md](docs/development/contributing.md)**
   — branch, PR, commits, audit checklist
3. **[docs/guides/project-layout.md](docs/guides/project-layout.md)**
   — monorepo vs scaffolded game project

## Setup

```bash
git clone https://github.com/ursamu/ursamu.git
cd ursamu
deno task test   # confirm a clean baseline
```

Need Deno 2.x: <https://deno.land>

This repo is the engine monorepo, not a playable game. To run a
stack against the checkout:

```bash
deno run -A packages/cli/src/create.ts my-game --local
cd my-game && deno task start
```

## Pre-commit (mirrors CI)

```bash
deno check --unstable-kv packages/mush/mod.ts packages/core/mod.ts
deno lint
deno test tests/ --allow-all --unstable-kv --no-check
deno test tests/security_*.test.ts --allow-all --unstable-kv --no-check
```

## Docs stay in sync

If you touch a public API, command, config key, script, scaffold
output, or plugin surface, update `README.md` and the matching page
under `docs/` in the same commit.

## Rules of thumb

- Topic branch off `main`; PRs are squash-merged
- Conventional commits: `feat:`, `fix:`, `docs:`, `chore:`, …
- No AI attribution in commits, PRs, or code comments
- Tests for new commands: `tests/` (engine) or
  `packages/<plugin>/tests/`

## Help

- Issues: <https://github.com/ursamu/ursamu/issues>
- Discord: linked from the project README / docs home
- Docs site (local): `deno task docs` → http://localhost:3001/
