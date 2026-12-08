---
layout: layout.vto
title: About UrsaMU
description: What is UrsaMU, how it works, and what makes it different from other MU* servers.
---

# About UrsaMU

UrsaMU is an open-source, high-performance **MU\* (MUSH/MUX/MOO-style) game server** built from the ground up with modern tools — TypeScript and Deno — instead of the decades-old C codebases that traditional text-based game servers rely on.

It is designed for **game operators and developers** who want to run text-based collaborative fiction worlds without fighting ancient technology.

## What is a MUSH?

MUSH stands for **Multi-User Shared Hallucination** — a genre of text-based online games where players create characters, inhabit virtual rooms, communicate with each other, and together build persistent interactive stories.

Unlike MMORPGs with graphics and combat systems, a MUSH is:

- **Text-based**: all interaction happens through typed commands
- **Collaborative**: players write scenes, roleplay stories, and build worlds together
- **Scriptable**: the game world itself can be programmed using in-game languages
- **Social**: designed around conversation, storytelling, and community

MUSH-style games have existed since the late 1980s and remain active communities today for tabletop RPG adaptation, fan fiction, original fiction, and creative writing.

## Why UrsaMU?

Existing MU* servers (TinyMUSH, PennMUSH, RhostMUSH, MUX2) are written in C, first authored in the 1990s, and carry decades of technical debt. They are difficult to extend, deploy, and maintain.

UrsaMU takes a fresh approach:

| Traditional MU* | UrsaMU |
|----------------|--------|
| Written in C | Written in TypeScript / Deno |
| No standard package system | JSR packages (`@ursamu/mush`, plugins) |
| Telnet-only | WS hub + HTTP portal + Telnet sidecar |
| No first-class web UI | `@ursamu/site` (public) + `@ursamu/web` (staff) |
| Embedded scripting in MUSHcode | Softcode + sandboxed TS Web Workers |
| Modify core to extend | Plugin architecture (`addCmd`, hooks, routes) |
| Manual compile & deploy | `jsr:@ursamu/cli` scaffold → `deno task start` |

## Core Features

### Portal + WebSocket-native protocol

Scaffolded games ship a **public site** (`@ursamu/site`) and **staff
console** (`@ursamu/web`) on the HTTP port, plus a WebSocket game hub:

- Browser play client at `/play` (sign-in required)
- Staff tools at `/admin/` (wiki, DB, settings, plugin pages)
- Structured JSON over WS for custom clients
- Telnet sidecar for classic MU* clients

```javascript
const socket = new WebSocket("ws://yourgame.example.com:4202");

socket.send(JSON.stringify({ msg: "look", data: {} }));
socket.send(JSON.stringify({ msg: "connect PlayerName Password", data: {} }));
```

### Sandboxed Script Engine

Game scripts (for commands, objects, and automation) run in **Web Workers**, completely isolated from the host process. Scripts:

- Cannot crash the server
- Cannot access the filesystem or network directly
- Communicate through a typed SDK message protocol
- Support ESM `import` syntax for library reuse

```typescript
// A sample script that greets the room
const here = await u.db.get(en.location);
u.emit.send(`${en.name} waves hello to ${here.name}.`);
u.emit.broadcast(here.id, `${en.name} waves hello!`);
```

### Plugin Architecture

Everything in UrsaMU is extensible via plugins:

```typescript
import { addCmd } from "jsr:@ursamu/mush";
import type { IPlugin, IUrsamuSDK } from "jsr:@ursamu/mush";

const myPlugin: IPlugin = {
  name: "my-game-plugin",
  version: "1.0.0",
  init: async () => {
    addCmd({
      name: "greet",
      pattern: /^greet\s*(.*)/i,
      lock: "connected",
      exec: (u: IUrsamuSDK) => u.send(`Hello, ${u.cmd.args[0]?.trim() ?? "world"}!`),
    });
    return true;
  },
};

export default myPlugin;
```

### Discord Integration

An optional built-in Discord bridge relays game communication to Discord channels and back. Features exponential-backoff reconnection and idempotent initialization — no duplicate event listeners on restart.

### Scene Tracking & Export

UrsaMU tracks **roleplay scenes** — collaborative writing sessions between players. Scenes can be archived via the REST API:

```bash
# Export a scene as formatted Markdown
GET /api/v1/scenes/:id/export?format=markdown

# Export as raw JSON
GET /api/v1/scenes/:id/export?format=json
```

### Rate Limiting

The WebSocket hub enforces **10 commands per second** per connection. Excess commands are silently dropped and logged — protecting the server from runaway clients.

## Architecture Overview

```
┌──────────────────────────────────────────────────────────────────┐
│  Clients                                                          │
│  Browser WebSocket  ─┐                                           │
│  MU* Client (Telnet) ─┤── Telnet Sidecar ─┐                     │
│  Discord ─────────────┘                   │                     │
└───────────────────────────────────────────┼─────────────────────┘
                                            │
┌───────────────────────────────────────────▼─────────────────────┐
│  UrsaMU Hub (Deno process)                                       │
│                                                                   │
│  ┌────────────┐  ┌──────────────┐  ┌────────────────────────┐  │
│  │ WebSocket  │  │  HTTP REST   │  │  Discord Bridge        │  │
│  │ Service    │  │  (Hono/Oak)  │  │  (Gateway reconnect)   │  │
│  └─────┬──────┘  └──────┬───────┘  └────────────────────────┘  │
│        │                │                                         │
│  ┌─────▼────────────────▼──────────────────────────┐            │
│  │  Command Parser / Middleware Pipeline            │            │
│  └─────────────────────────┬───────────────────────┘            │
│                             │                                     │
│  ┌──────────────────────────▼──────────────────────┐            │
│  │  Sandbox Service                                 │            │
│  │  ┌──────────────────────────────────────────┐   │            │
│  │  │  Web Worker (script runtime)              │   │            │
│  │  │  SDK: db • emit • move • chan • ui • sys  │   │            │
│  │  └──────────────────────────────────────────┘   │            │
│  └──────────────────────────────────────────────────┘            │
│                                                                   │
│  ┌──────────────────────────────────────────────────┐            │
│  │  Database Layer (dbojs)                          │            │
│  │  objects • channels • mail • bboard • counters  │            │
│  └──────────────────────────────────────────────────┘            │
└──────────────────────────────────────────────────────────────────┘
```

## Technology Stack

| Layer | Technology |
|-------|-----------|
| Runtime | Deno (TypeScript, ESM) |
| Primary transport | WebSocket |
| Secondary transport | Telnet (sidecar) |
| Web framework | Hono / Oak |
| Database | dbojs (embedded, file-backed) |
| Scripting | Web Workers (sandboxed ESM) |
| Testing | `deno test` (must stay green on `main`) |
| Docs | Lume (static site generator) |
| CI | GitHub Actions |

## Comparison with Other MU* Servers

| Feature | PennMUSH | TinyMUSH | MUX2 | **UrsaMU** |
|---------|---------|---------|------|----------|
| Language | C | C | C | **TypeScript** |
| Protocol | Telnet | Telnet | Telnet | **WebSocket** |
| Scripting | MUSHcode | MUSHcode | MUSHcode | **Sandboxed ESM** |
| Plugin system | No | No | No | **Yes** |
| Web client | No | No | No | **Via plugins** |
| Discord | No | No | No | **Built-in** |
| Package manager | No | No | No | **Deno/JSR** |
| Containerization | Manual | Manual | Manual | **Game-level** |
| License | Penn (custom) | TinyMUSH | Artistic | **MIT** |

## Project Status

Published engine pin: **`@ursamu/mush@1.0.40`** on
**`@ursamu/core@1.0.6`** (CLI `@ursamu/cli@0.1.6`). Package versions
live in each `packages/*/deno.json` and the
[official plugins](./plugins/official-plugins.md) catalog.

- **Test suite**: `deno task test` must stay green on `main`
- **Core systems**: native verbs, TinyMUX-style softcode (250+
  functions), sandbox, WebSocket, Telnet sidecar, Discord bridge,
  scenes, channels, format-handler pipeline, security hardening
- **Plugin system**: atomic fail-fast installs with semver checks and
  rollback; typed `IPlugin` lifecycle and `gameHooks` merging
- **Stdlib**: Noise, PRNG, physics, spatial, interpolation, vector
  primitives re-exported from `@ursamu/mush`
- **Status**: actively maintained on JSR under `@ursamu/*`

The project is open-source under the MIT License. Contributions are
welcome!
---

## Architecture

UrsaMU uses independent processes so each component can restart without affecting the others:

- **Hub** — game logic, Deno KV persistence, HTTP REST API, and WebSocket connections (single port, default `4203`)
- **Telnet Sidecar** — proxies classic Telnet connections to the Hub via WebSockets (`4201`)

The hub handles everything through a single port: WebSocket upgrades for browser/telnet clients, REST API calls for frontends and integrations, and static file serving for the optional web client.

### Storage

All persistence uses **Deno KV** — a built-in key-value store with ACID transactions, no external database required. Collections are namespaced by plugin (e.g. `server.chans`, `mail.messages`, `jobs.tickets`).

### Plugin system

Plugins are auto-discovered at startup: any `src/plugins/*/index.ts` file is loaded. The exported `plugin` object handles lifecycle (`init`/`remove`), while commands and scripts register as module-load side effects. Plugins can extend the engine via:

- `addCmd` — register command patterns
- `registerScript` — provide or override system scripts
- `registerCmdMiddleware` — inject command pipeline steps
- `registerPluginRoute` — add REST endpoints
- `gameHooks` — subscribe to engine lifecycle events
- `DBO<T>` — private namespaced storage
