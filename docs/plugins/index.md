---
layout: layout.vto
description: Learn how to create plugins to extend UrsaMU
---

# UrsaMU Plugin Development

## Overview

Plugins are the primary way to extend UrsaMU. A plugin can provide any
combination of:

- **In-game commands** — registered with `addCmd`, available to all connected players
- **REST API routes** — registered with `registerPluginRoute`, accessible to custom frontends
- **A private database** — a `DBO<T>` collection namespaced to the plugin
- **Config defaults** — merged into the global config on startup

Plugins are **auto-discovered**. Drop a folder into `src/plugins/` with an
`index.ts` that exports a default `IPlugin` object and the engine loads it on
next start — no registration required. JSR plugin packages (listed in
`config/config.json` under `server.plugins`) load the same way. New here?
Read [Project Layout](../guides/project-layout.md) first — it maps the
monorepo vs your game, both plugin kinds, and where commands live.
---

## Plugin Structure

A full plugin lives in its own subdirectory:

```
src/plugins/my-plugin/
├── index.ts             — entry point (IPlugin, registerPluginRoute)
├── commands.ts          — in-game commands (addCmd)
├── router.ts            — HTTP route handler
├── db.ts                — custom DBO database
└── ursamu.plugin.json   — manifest (required for ursamu plugin install)
```

Only `index.ts` is required. The other files are imported from it.
---

## Quick Scaffold

The fastest way to start is the built-in CLI scaffolder. Run from your game
project root:

```bash
ursamu create plugin my-plugin
```

This generates all four files pre-named and pre-wired. Restart the server and
the plugin loads automatically. You can also copy `src/plugins/example/`
directly — it is a fully working reference implementation.
---

## Plugin Interface

Every plugin implements `IPlugin`:

```typescript
import type { IPlugin } from "ursamu/types";

const myPlugin: IPlugin = {
  name: "my-plugin",        // unique slug — used for logging and config namespacing
  version: "1.0.0",         // semver
  description: "Does a thing",

  // Optional: default config values merged into global config at startup
  config: {
    plugins: {
      "my-plugin": {
        enabled: true,
        maxItems: 50,
      },
    },
  },

  // Called once at startup — register routes here, return false to abort load
  init: async () => {
    console.log("[my-plugin] initialized");
    return true;
  },

  // Called when the plugin is unloaded
  remove: async () => {
    console.log("[my-plugin] removed");
  },
};

export default myPlugin;
```
---

## Adding Commands

Import `addCmd` and call it at module load time (in `commands.ts`, not inside
`init()`). The `exec` function receives a fully populated `IUrsamuSDK` (`u`).

```typescript
import { addCmd } from "ursamu/commands";
import type { IUrsamuSDK } from "ursamu/types";

addCmd({
  name: "+greet",
  pattern: /^\+greet(?:\/(\S+))?\s*(.*)/i,
  lock: "connected",
  exec: async (u: IUrsamuSDK) => {
    const sw  = (u.cmd.args[0] || "").toLowerCase(); // switch after /
    const arg = (u.cmd.args[1] || "").trim();        // rest of input

    if (sw === "all") {
      u.broadcast(`${u.me.name} greets everyone!`);
      return;
    }

    u.send(`Hello, ${arg || "world"}!`);
  },
});
```

Import `commands.ts` from `index.ts` to trigger registration at startup:

```typescript
// index.ts
import "./commands.ts";
```

### The IUrsamuSDK object

| Property | Description |
|----------|-------------|
| `u.me` | The acting player — `id`, `name`, `flags` (Set), `state`, `location` |
| `u.here` | The current room |
| `u.cmd.args` | Regex capture groups from `pattern` |
| `u.send(msg)` | Send a message to the current player |
| `u.broadcast(msg)` | Send a message to everyone in the room |
| `u.db.search(query)` | Query the main object database |
| `u.chan.*` | Channel SDK |
| `u.events.*` | Pub/sub EventsService SDK |
| `u.auth.*` | Auth SDK (hash, setPassword) |
| `u.sys.*` | System SDK (disconnect, setConfig) |
| `u.util.*` | Utility helpers (target, stripSubs, ljust, rjust, …) |
---

## Adding REST Routes

Register a route handler from `init()`:

```typescript
// index.ts
import { registerPluginRoute } from "ursamu/app";
import { myRouteHandler } from "./router.ts";

init: async () => {
  registerPluginRoute("/api/v1/my-plugin", myRouteHandler);
  return true;
},
```

The handler receives the raw `Request` and the authenticated `userId` (or
`null` if unauthenticated — JWT verification is handled by the engine before
your handler is called):

```typescript
// router.ts
const JSON_HEADERS = { "Content-Type": "application/json" };

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

export async function myRouteHandler(
  req: Request,
  userId: string | null
): Promise<Response> {
  if (!userId) return json({ error: "Unauthorized" }, 401);

  const { pathname } = new URL(req.url);

  if (pathname === "/api/v1/my-plugin" && req.method === "GET") {
    return json({ ok: true });
  }

  return json({ error: "Not Found" }, 404);
}
```

All CORS headers are added automatically by the engine.
---

## Custom Database

Create a typed `DBO<T>` collection in `db.ts`:

```typescript
import { DBO } from "ursamu/database";

export interface IMyRecord {
  id: string;
  author: string;
  text: string;
  createdAt: number;
}

export const myRecords = new DBO<IMyRecord>("server.my-plugin-records");
```

`DBO<T>` methods:

| Method | Description |
|--------|-------------|
| `create(record)` | Insert a new record, returns the created object |
| `queryOne(query)` | Find the first match, or `undefined` |
| `find(query)` | Find all matches |
| `update({}, record)` | Replace a record (matches by `id`) |
| `modify(query, "$set", data)` | Partial field update |
| `delete(query)` | Remove matching records |
| `all()` | Return every record in the collection |
---

## Configuration

Plugins declare defaults in the `config` property. Values are read via
`getConfig`:

```typescript
import { getConfig } from "ursamu";

const maxItems = getConfig<number>("plugins.my-plugin.maxItems") ?? 50;
```

Operators override values in `config/config.json` under the same key path.
---

## The Manifest File

Every plugin that will be shared or installed from GitHub **should**
include an `ursamu.plugin.json` at the plugin root. The community
plugin installer reads this file for display and the local registry.
JSR packages declare the same metadata in `deno.json` and their
`IPlugin` export.

```json
{
  "name": "my-plugin",
  "version": "1.0.0",
  "description": "Does something useful",
  "ursamu": ">=2.6.0",
  "author": "Your Name",
  "license": "MIT",
  "main": "index.ts",
  "dependencies": [
    { "name": "jobs", "version": ">=1.0.0" }
  ]
}
```

| Field | Required | Description |
|-------|----------|-------------|
| `name` | yes | Directory-safe slug — install folder / loader name |
| `version` | yes | Semver string |
| `description` | yes | Short human-readable description |
| `ursamu` | yes | Semver range of compatible engine versions |
| `author` | no | Author name or contact |
| `license` | no | SPDX license identifier, e.g. `"MIT"` |
| `main` | no | Entry-point file, defaults to `"index.ts"` |
| `dependencies` | no | Load-order deps — see [dependencies](./dependencies.md) |

### `dependencies` entries

Runtime load order is declared on the `IPlugin` (and mirrored in the
manifest). Each entry needs `name` and a `version` semver range. The
loader topologically sorts plugins, checks that each declared dep is
present and in range, and aborts on mismatch.

Community git installs may still list `url` / `ref` on manifest
entries so `ursamu plugin install` can clone transitive deps. Prefer
JSR imports for official packages.

The `ursamu create plugin <name> --standalone` command generates this
file when scaffolding a new publishable plugin project.
---

## Installing Community Plugins

The plugin manager handles install, update, remove, and inspect operations:

```bash
# Install from a GitHub URL
ursamu plugin install https://github.com/user/my-plugin

# Update to the latest commit
ursamu plugin update my-plugin

# List all installed plugins (with version + source)
ursamu plugin list

# Show manifest and registry details
ursamu plugin info my-plugin

# Remove a plugin
ursamu plugin remove my-plugin
```

The install flow:
1. Clones the repo with `git clone --depth 1`
2. Reads `ursamu.plugin.json` (warns but continues if absent)
3. **Displays the manifest and asks for confirmation** before writing anything
4. Copies the plugin into `src/plugins/`
5. Records the source URL in `src/plugins/.registry.json` so `update` works later

Use `--force` to skip the confirmation prompt in CI/automation:

```bash
ursamu plugin install --force https://github.com/user/my-plugin
```
---

## Real Examples

Scaffold the reference implementation into your game and read it:

```bash
deno run -A jsr:@ursamu/cli plugin my-plugin   # from the game root
```

It demonstrates every capability (commands with switches, REST + staff
permission checks, config defaults). Published examples live in the
monorepo under `packages/` (e.g. `packages/jobs`, `packages/events`).
---

## Plugin Docs Index

| Page | Topic |
|------|-------|
| [basics.md](./basics.md) | `IPlugin` interface, lifecycle, auto-discovery, file layout |
| [first-plugin.md](./first-plugin.md) | Step-by-step walkthrough of a complete plugin |
| [commands.md](./commands.md) | `addCmd` reference, patterns, switches, lockfuncs |
| [database.md](./database.md) | `DBO<T>` collections, queries, namespacing rules |
| [configuration.md](./configuration.md) | Default config values, `getConfig`, env vars for secrets |
| [hooks.md](./hooks.md) | `gameHooks` event bus, scene/wiki/event/chargen hooks, `EventsService` |
| [dependencies.md](./dependencies.md) | Sharing code between plugins, `dependencies` load order |
| [official-plugins.md](./official-plugins.md) | JSR package catalog — engine, services, game systems |
| [chargen.md](./chargen.md) | Bundled chargen plugin — commands, hooks, REST API |
| [events.md](./events.md) | Bundled events plugin — calendar, RSVPs, REST API |
