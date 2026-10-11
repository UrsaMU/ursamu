# UrsaMU — Claude Code Instructions

## Project identity

TypeScript/Deno MUSH-like game server. Current version: **2.0.0** (full TinyMUX 2.x softcode engine).

- **Skill**: Always load `/ursamu-dev` before working on this codebase.
- **API reference**: `/Users/kumakun/.claude/skills/ursamu-dev/references/api-reference.md`
  is authoritative for every type, method, import path, and event
  payload. Read it before writing code. Never guess signatures.
  Stage guidance lives in that skill's `references/stage-0-design.md`
  … `stage-5-docs.md`; the workflow summary below is an index,
  not a substitute.

## Workflow (six stages — non-negotiable order)

Design → Generate → Audit → Refine → Test → Docs. Each stage
feeds the next; the audit assumes design invariants exist, and
remediation assumes tests pass.

- **Reuse first**: before any greenfield plugin, check
  `docs/plugins/official-plugins.md`. If mail, bbs, jobs,
  combat, events, scene, or a TTRPG system covers the request,
  install / configure / extend it — game-system work usually
  means implementing `CombatPorts` on `@ursamu/combat`, not
  rewriting initiative. A new plugin must state why nothing
  fits (`PKG:` line in the design plan).
- **Stage 0 is a confirmation pause**: write the design plan
  (feature, PKG/CMD/DB/HOOKS/REST/INV lines), get it confirmed,
  then write code. Prevents wasted audit cycles.
- **MCP tools when connected** (never invent equivalents):
  `project_info` (snapshot), `list_official_packages`
  (catalog), `lookup_api` (signatures), `scaffold_plugin`
  (`dry_run` first), `audit_scan` / `audit_explain` /
  `audit_fix`, `project_scan`, `stage_*` (design gate).

## Development Constraints
- **Line Length**: Enforce a maximum line width of 78 characters on all
  code/text modifications. Try to make all outputs, layouts, and code fit
  the 78-character space as well as possible. Formatting is key.
- **Deno / TypeScript**: Ensure code passes type checking (`deno task test`
  / `deno check`) and runs cleanly.

---

## Commands

```bash
deno task test          # full suite — must stay green (1451 passed, 0 failed)
deno lint               # must be clean across all files
deno task start         # run server
deno task dev           # dev mode with auto-restart
deno task test:coverage # coverage report
```

## Pre-commit checklist (mirrors CI — all must pass before every commit)

Run these in order before committing:

```bash
deno check --unstable-kv mod.ts                                    # type check
deno lint                                                           # lint
deno test tests/ --allow-all --unstable-kv --no-check              # unit tests
deno test tests/security_*.test.ts --allow-all --unstable-kv --no-check  # security tests
```

All four steps map directly to the CI jobs in `.github/workflows/ci.yml`. A commit is not ready if any step fails.

---

## Repo layout

```
packages/mush/         Engine (verbs in src/verbs/, commands in src/commands/)
packages/core/         Transports, database, plugin loader
packages/<plugin>/    Plugin: index.ts + commands.ts + core/
                         + help/ + README.md
                         (services, systems, site, web — see MAP.md)
unfinished/packages/  Incubating plugins not yet promoted (cofd, sprawl, …)
games/                Local test games (not templates)
docs/                 Docs site source (guides/, plugins/, api/, development/)
tests/                Engine-level Deno tests (per-package tests live in
                       packages/<plugin>/tests/)
```

Full tour: [MAP.md](MAP.md). Game-project layout (scaffolded games):
[docs/guides/project-layout.md](docs/guides/project-layout.md).

---

## Imports — use the right path

```typescript
// Preferred engine import for new code
import { addCmd, DBO, gameHooks, registerPluginRoute } from "jsr:@ursamu/mush";
import type { ICmd, IPlugin, IDBObj, IUrsamuSDK } from "jsr:@ursamu/mush";

// Official feature packages (see docs/plugins/official-plugins.md)
import { registerHelpDir } from "jsr:@ursamu/help";
import { registerCombatPorts } from "jsr:@ursamu/combat";
import { jobHooks } from "jsr:@ursamu/jobs";
import mailPlugin from "jsr:@ursamu/mail";

// Legacy alias still seen in older games / scaffolds
import {
  addCmd, DBO, gameHooks, registerPluginRoute,
} from "jsr:@ursamu/ursamu";
import type {
  ICmd, IPlugin, IDBObj, IUrsamuSDK,
} from "jsr:@ursamu/ursamu";
```

Bare `jsr:@ursamu/*` imports without named bindings are flagged by
`audit_scan` — always import the symbols you use. Never hand-roll
`index.ts` / `commands.ts` boilerplate when the `ursamu-scaffold`
CLI (or MCP `scaffold_plugin`) can emit it.

---

## addCmd skeleton

```typescript
addCmd({
  name: "+example",
  pattern: /^\+example(?:\/(\S+))?\s*(.*)/i,  // args[0]=switch, args[1]=rest
  lock: "connected",
  category: "General",
  help: `+example[/<switch>] <required> [<optional>]  — Brief description.

Switches:
  /switch   What this switch does.

Examples:
  +example Alice           Does the thing.
  +example/switch Alice    Does the other thing.`,
  exec: async (u: IUrsamuSDK) => {
    const sw  = (u.cmd.args[0] ?? "").toLowerCase().trim();
    const arg = u.util.stripSubs(u.cmd.args[1] ?? "").trim();
    // ...
  },
});
```

### Pattern cheat-sheet

| Intent | Pattern | args |
|--------|---------|------|
| No args | `/^inventory$/i` | — |
| One arg | `/^look\s+(.*)/i` | `[0]` |
| Switch + arg | `/^\+cmd(?:\/(\S+))?\s*(.*)/i` | `[0]`=sw, `[1]`=rest |
| Two parts (=) | `/^@name\s+(.+)=(.+)/i` | `[0]`, `[1]` |

### Catch-all switch pattern — critical gotcha

When a command uses the catch-all switch pattern `/^\+cmd(?:\/(\S+))?\s*(.*)/i`,
**any more-specific `addCmd` registered for the same prefix will never match**.
The catch-all pattern consumes `+cmd/anything` before the engine reaches the
specific pattern.

```typescript
// WRONG — +cmd/sub addCmd is DEAD CODE; main +cmd handler matches first
addCmd({ name: "+cmd", pattern: /^\+cmd(?:\/(\S+))?\s*(.*)/i, exec: ... });
addCmd({ name: "+cmd/sub", pattern: /^\+cmd\/sub$/i, exec: ... }); // never reached

// CORRECT — handle sub-commands as switch branches inside the main exec
addCmd({
  name: "+cmd",
  pattern: /^\+cmd(?:\/(\S+))?\s*(.*)/i,
  exec: async (u) => {
    const sw = (u.cmd.args[0] ?? "").toLowerCase().trim();
    if (sw === "sub") { /* handle sub */ return; }
    // ...
  },
});
```

Only use separate `addCmd` registrations when the command prefixes are
**distinct** (e.g. `+jobs` vs `+job` — different command roots).

### Lock levels

| String | Who can use it |
|--------|----------------|
| `""` | Login screen (unauthenticated) |
| `"connected"` | Any logged-in player |
| `"connected builder+"` | Builder flag or higher |
| `"connected admin+"` | Admin flag or higher |
| `"connected wizard"` | Wizard only |

### Lockfunc system

Lock strings support callable functions: `funcname(arg1, arg2)` combined with
`&&`, `||`, `!`, and `()` grouping. Legacy `&` / `|` still work.

**Built-in lockfuncs**

| Lockfunc | Example | Passes when |
|----------|---------|-------------|
| `flag(name)` | `flag(wizard)` | enactor has the named flag |
| `attr(name)` | `attr(tribe)` | enactor.state has own-property `name` |
| `attr(name, val)` | `attr(tribe, glasswaler)` | enactor.state[name] === val |
| `type(name)` | `type(player)` | enactor has the type flag |
| `is(#id)` | `is(#5)` | enactor.id === "5" |
| `holds(#id)` | `holds(#12)` | enactor.contents includes #12 |
| `perm(level)` | `perm(admin)` | enactor passes privilege check |

**Registering a custom lockfunc (plugins)**

```typescript
import { registerLockFunc } from "jsr:@ursamu/mush";

registerLockFunc("tribe", (enactor, _target, args) =>
  String(enactor.state.tribe ?? "").toLowerCase() === args[0]?.toLowerCase()
);

// lock: "tribe(glasswaler)"
// lock: "attr(mortal) || !tribe(glasswaler)"
// lock: "connected && perm(builder)"
```

Built-in names (`flag`, `attr`, `type`, `is`, `holds`, `perm`) are protected
and cannot be overwritten. Locks are fail-closed: unknown func → false,
error → false. Max lock string: 4096 chars / 256 tokens.

---

## Key SDK idioms

```typescript
// Target resolution — always guard null
const target = await u.util.target(u.me, rawName, true); // true = global search
if (!target) { u.send("Not found."); return; }

// Display name (applies monikers)
u.util.displayName(target, u.me)

// Strip MUSH codes BEFORE DB ops or length checks (always)
const clean = u.util.stripSubs(u.cmd.args[0]).trim();

// DB writes — op must be "$set" | "$inc" | "$unset" only
await u.db.modify(target.id, "$set",  { "data.gold": 100 });
await u.db.modify(target.id, "$inc",  { "data.score": 1 });
await u.db.modify(target.id, "$unset",{ "data.tempFlag": "" });

// Permission check (Promise<boolean>)
if (!(await u.canEdit(u.me, target))) { u.send("Permission denied."); return; }

// Admin check
const isStaff = u.me.flags.has("admin") || u.me.flags.has("wizard") || u.me.flags.has("superuser");

// Send to another player
u.send("Message for target.", target.id);
```

### Player-inline state pattern (plugins)

Per-player data lives under `state.<pluginName>`. Always read with a default and
spread on write so sibling namespaces are not overwritten.

```typescript
// Reading — always provide a typed default
const ps = (u.me.state.myplugin ?? {}) as IMyPluginState;

// Writing — always spread to preserve other fields under state.myplugin
await u.db.modify(u.me.id, "$set", {
  "state.myplugin": { ...ps, field: newValue },
});
```

Use `state.<plugin>` for per-character condition (chargen stage, HP, active flags).
Use `new DBO("myplugin.records")` for records that have their own lifecycle
(NPC rosters, job queues, market state).

---

## MUSH color codes

| Code | Effect | Code | Effect |
|------|--------|------|--------|
| `%ch` | Bold | `%cn` | Reset (always close with this) |
| `%cr` | Red | `%cg` | Green |
| `%cb` | Blue | `%cy` | Yellow |
| `%cw` | White | `%cc` | Cyan |
| `%r`  | Newline | `%t` | Tab |

Use the native layout helpers (v2.3.0+) over hand-rolled
`center()` calls:

```typescript
import { header, divider, footer } from "jsr:@ursamu/mush";

u.send(header("Character Sheet"));
u.send(divider("Stats"));
u.send(footer());
```

---

## Mekton Zeta Formatting and Color Standards

For the Mekton Zeta plugin, adhere to these strict visual formatting rules:
- **Sci-Fi Theme Layout**: The headers, dividers, and footers use the custom layout functions (`sciFiHeader`, `sciFiDivider`, `sciFiFooter`) registered in `index.ts`. Always use `u.util.header(...)` and `u.util.footer()` rather than raw border strings.
- **Unified Highlights**: Use standard dark yellow (`%cy`) instead of bold (`%ch` or `%ch%cy`) for all sheet labels, stat names, location names, lifepath fields, rookie template names, profession/career names, command suggestions/names, and step highlights. Do not mix `%ch` with yellow.
- **Layout Width**: Max column width is 78 characters. Use columns of 3 for lists (like skills and professions) with 4-space left indentation and 24-character column width padding to prevent layout wrapping or overflow.
- **Terminal Screen Limit**: Commands whose output would significantly exceed a standard 24-line terminal screen limit must be broken up (e.g., using sub-commands, categories, pagination, or requiring filters like `+chargen/list <topic>` or `+gear/catalog <category>`).

---

## Escaping `[` and `]` in softcode attributes

Square brackets are reserved by the TinyMUX evaluator as function-call
delimiters (`[func(args)]`). Storing literal `[` or `]` inside an attribute
value will be parsed as a function call and either error or produce surprising
output. To embed literal brackets, use `lit([)` / `lit(])`, or `chr(91)` /
`chr(93)`, or pick a different delimiter such as `<>` or `<<…>>`. This bites
format-attr authors most often (`NAMEFORMAT`, `DESCFORMAT`, row templates) —
write `<<%0>>` or `ROW(%0)` rather than `[%0]` when the brackets must appear
in output.

**Plugin slot names**: `FormatSlot` is an open union — plugin authors can pass
any `"UPPERCASE"` slot name (e.g. `"MAILFORMAT"`, `"BBROWFORMAT"`,
`"CHANNELLISTFORMAT"`) directly to `registerFormatHandler` / `resolveFormat` /
`resolveGlobalFormat` without `as FormatSlot` casts. The eight engine-known
literals (NAMEFORMAT, DESCFORMAT, CONFORMAT, EXITFORMAT, WHOFORMAT,
WHOROWFORMAT, PSFORMAT, PSROWFORMAT) still get IDE autocomplete.

---

## Help file standards (non-negotiable)

Help files live in `<plugin>/help/*.md` (`packages/<plugin>/help/`
here, `src/plugins/<name>/help/` in a scaffolded game) and are served
in-game by the help-plugin FileProvider.

### Width and length

- **Maximum line width: 78 characters.** Every line of help text — headers,
  body, examples — must fit within 78 printable characters. Use the native
  layout helpers (v2.3.0+) over hand-rolled `center()` calls.

```typescript
import { header, divider, footer } from "jsr:@ursamu/mush";

u.send(header("Character Sheet"));
u.send(divider("Stats"));
u.send(footer());
```
- **Maximum page length: 22 lines of content** (one terminal screen at 24 lines, leaving room for the prompt). Count blank lines. If a topic needs more space, split it.

### Splitting long topics

When a topic exceeds 22 lines, split into sub-files. Place sub-files in a **subdirectory** named after the topic so they form their own section and stay out of the main help index:

```
help/
├── widget.md            ← overview + quick-ref (≤22 lines); section = "general"
└── widget/
    ├── syntax.md        ← full syntax reference; section = "widget"
    └── examples.md      ← extended examples;    section = "widget"
```

The overview file must end with a `SEE ALSO` line:

```
SEE ALSO: +help widget/syntax, +help widget/examples
```

Every sub-file should start with a one-line back-reference:

```
See also: +help widget (overview)
```

> **Why subdirectory?** The FileProvider exposes every `.md` file in the help listing. Keeping sub-files in a named subdirectory groups them under their own section (e.g., `widget`) instead of flooding the main index alongside top-level topics.

### File format

```
+TOPIC-NAME

One-sentence description of what **+topic-name** does; use `value` for examples.

SYNTAX
  +command[/switch] <required> [<optional>]

SWITCHES
  /switch    What this switch does.

EXAMPLES
  +command foo       Does the thing.
  +command/switch x  Does the other thing.

SEE ALSO: +help related-topic
```

- Title is `+TOPIC-NAME` ALL CAPS, flush left — no decorative border lines.
- Section labels (`SYNTAX`, `SWITCHES`, `EXAMPLES`, `SEE ALSO`) are ALL CAPS, flush left.
- Body text is indented 2 spaces.
- Exactly 1 blank line between sections.
- No line may exceed 78 characters — wrap prose at word boundaries.

### Markdown in body text

Help files are rendered as markdown — use subtle formatting that looks good on the
web and degrades to terminal color decoration via the MUSH renderer:

- `**bold**` → `%ch` — use for key terms, command names, important values.
- `` `backtick` `` → `%ch%cg` — use for inline code, slugs, paths, exact-match strings.
- Keep it subtle: one or two highlights per paragraph, not every noun.
- **Do not use** `_italic_` (terminal rendering is lost), `### headings` inside body
  text (use ALL CAPS section labels instead), HTML, or tables.

### Directory organisation for plugins with many commands

When a plugin has more than ~6 help files, organise into named subdirectories
by functional area rather than a flat list. Group by player-facing function
(reading, posting, social, management, staff) — not internal module names.

```
help/
├── myplugin.md        ← top-level index; TOPICS section lists every group
├── chargen/
│   ├── index.md       ← group index; COMMANDS + SEE ALSO: +help myplugin
│   └── <cmd>.md       ← per-command; SEE ALSO links back to group index
├── rolling/
│   ├── index.md
│   └── <cmd>.md
└── staff/
    ├── index.md
    └── <cmd>.md
```

### Hidden/dark help files

To hide a file from the help index while keeping it reachable by direct path:

- **Single file**: prefix filename with `_` (e.g. `_draft.md`) — hidden from index,
  still reachable via `+help _draft`.
- **Entire section**: prefix folder name with `_` (e.g. `help/_dev/`) — all files
  inside hidden from listing.
- **Frontmatter**: add `dark: true` to a file's YAML front matter — hidden from
  index listing but reachable via `+help <topic>`. Useful for sub-topic files
  that should not appear at the top level.

```markdown
---
dark: true
---
# +market — Black Market

Hidden from the index but reachable via: +help market/black-market
```

### Audit checklist additions

Add to the existing audit checklist:
- [ ] Every help file ≤ 22 content lines
- [ ] Every help file line ≤ 78 characters
- [ ] Multi-page topics linked with `SEE ALSO:`
- [ ] Sub-files open with a back-reference to the parent topic
- [ ] Help file body uses subtle markdown (bold for key terms, backticks for values) — no headings, no HTML
- [ ] Plugins with >6 help files use named subdirectories, not a flat list

---

## Plugin architecture (three phases — non-negotiable)

```
Phase 1 — module load   import "./commands.ts" → addCmd() fires at load time (NOT in init)
Phase 2 — init()        wire gameHooks listeners, registerPluginRoute, seed data → return true
Phase 3 — remove()      gameHooks.off() for every .on() using the SAME named function reference
```

```typescript
// index.ts
import "./commands.ts";                          // Phase 1
import { gameHooks } from "jsr:@ursamu/mush";
import type { IPlugin, SessionEvent } from "jsr:@ursamu/mush";

const onLogin = (e: SessionEvent) => { /* ... */ };  // named ref — required for remove()

export const plugin: IPlugin = {
  name: "myplugin",
  version: "1.0.0",
  description: "One sentence.",
  init:   () => { gameHooks.on("player:login", onLogin); return true; },  // must return true
  remove: () => { gameHooks.off("player:login", onLogin); },
};
```

**DBO namespace rule**: always prefix with `<pluginName>.`:

```typescript
const records = new DBO<IRecord>("myplugin.records");  // correct
const records = new DBO<IRecord>("records");            // wrong — collides
```

### Plugin dependencies

Declare required peer plugins in `IPlugin.dependencies`. The engine refuses to
start the plugin if a declared dependency is missing or below the stated semver.

```typescript
export const plugin: IPlugin = {
  name: "myplugin",
  version: "1.0.0",
  dependencies: [
    { name: "help", version: ">=1.0.0" },
    { name: "jobs", version: ">=1.2.0" },
  ],
  init:   () => { /* ... */ return true; },
  remove: () => { /* ... */ },
};
```

Built-in engine modules (`bbs`, channels) are accessed via `u.bb.*` / `u.chan.*`
and do not need a dependency entry.

### `engine:ready` hook

Use `engine:ready` for deferred one-time initialization (seeding data, registering
help directories, validating JSON tables) that must run *after all plugins load*:

```typescript
const onReady = async () => {
  registerHelpDir(new URL("./help", import.meta.url).pathname, "myplugin");
  // seed boards, validate config, etc.
};

export const plugin: IPlugin = {
  init:   () => { gameHooks.on("engine:ready", onReady); return true; },
  remove: () => { gameHooks.off("engine:ready", onReady); },
};
```

### Soft hooks for optional dependencies

When subscribing to a hook that may not exist (e.g. an optional AI-GM plugin),
wrap defensively to avoid TS errors if the event is not on GameHookMap:

```typescript
// deno-lint-ignore no-explicit-any
(gameHooks as any).on?.("gm:system:register", onGmReg);

// remove() must mirror:
// deno-lint-ignore no-explicit-any
(gameHooks as any).off?.("gm:system:register", onGmReg);
```

### Augmenting GameHookMap for custom events

Plugins with many custom events should extend `GameHookMap` in a dedicated
`game-hooks-augment.ts` file. This enables IDE autocomplete and type-safety
for any plugin that declares a dependency on yours:

```typescript
// src/game-hooks-augment.ts
declare module "jsr:@ursamu/mush" {
  interface GameHookMap {
    "myplugin:action": (e: { actorId: string; at: number }) => void | Promise<void>;
    "myplugin:result": (e: { actorId: string; success: boolean; at: number }) => void | Promise<void>;
  }
}
```

Import this file once (side-effect) in `index.ts`. AI-GM and bridge plugins then
get full type-safe access to your events without importing your internals.

**Decoupling rule**: your plugin must never import from an optional consumer
(e.g. the AI-GM plugin). Coupling is hooks-out only — if the subscriber is absent,
every command still works and the events simply have no listeners.

### Hook handler rules

- Handlers have no socket context: never call `u.send()` inside a
  `gameHooks` handler — use `gameHooks.emit()` or `mu()` instead.
- Always null-check any resolved DB object before acting.
- `removePluginRoute` does not exist: REST routes persist until
  restart — note this in the plugin README.
- `registerCmdMiddleware` is not unregisterable: handlers must
  call `next()` or intentionally short-circuit, and the README
  must note the plugin is not hot-removable.
- `help`, `builder`, and `channel` load by default (v1.9.32+):
  do not redefine `+help`, `@dig`, `@create`, `@destroy`,
  `+channel`, or channel-alias prefixes.
- Every plugin with commands calls
  `registerHelpDir(new URL("./help", import.meta.url).pathname,
  "<name>")` in `init()` and ships a real `help/<name>.md`
  per command — stubs fail the audit.

### REST route versioning

All plugin REST endpoints must be under `/api/v1/<pluginName>/`:

```typescript
registerPluginRoute("/api/v1/myplugin/sheet/:id", handler);
```

Every handler returns 401 *before* any work when `userId` is null. Register routes
in `init()` via `registerPluginRoute` — never at module load time.

Route contract rules: correct status codes (200 GET, 201 POST
create, 204 DELETE, 400 bad input, 401 unauth, 404 not found);
validate and sanitize every body field; never expose internal DB
IDs or stack traces. Document each route with a contract comment
(method, path, auth, response shapes).

---

## Test patterns

### Required boilerplate

```typescript
// All tests that import service layer need this (CmdParser triggers async file reads)
const OPTS = { sanitizeResources: false, sanitizeOps: false };
Deno.test("description", OPTS, async () => { /* ... */ });
```

### mockPlayer / mockU helpers

Define at top of test file (or import from `tests/helpers/mockU.ts` if it exists):

```typescript
import type { IDBObj, IUrsamuSDK } from "../src/@types/UrsamuSDK.ts";

function mockPlayer(overrides: Partial<IDBObj> = {}): IDBObj {
  return {
    id: "test_actor1",                  // prefix IDs to avoid collision
    name: "Tester",
    flags: new Set(["player", "connected"]),
    state: { name: "Tester" },
    location: "test_room1",
    contents: [],
    ...overrides,
  };
}

function mockU(opts: {
  me?: Partial<IDBObj>;
  args?: string[];
  targetResult?: IDBObj | null;
  canEditResult?: boolean;
} = {}) {
  const sent: string[] = [];
  const dbCalls: unknown[][] = [];
  return Object.assign({
    me: mockPlayer(opts.me ?? {}),
    here: {
      id: "test_room1", name: "Room",
      flags: new Set(["room"]), state: {}, location: "", contents: [],
      broadcast: (m: string) => { /* captured elsewhere if needed */ },
    },
    cmd: { name: "", original: "", args: opts.args ?? [], switches: [] },
    send: (m: string) => sent.push(m),
    broadcast: () => {},
    canEdit: async () => opts.canEditResult ?? true,
    db: {
      modify: async (...a: unknown[]) => { dbCalls.push(a); },
      search: async () => [],
      create: async (d: unknown) => ({ ...(d as object), id: "99", flags: new Set(), contents: [] }),
      destroy: async () => {},
    },
    util: {
      target: async () => opts.targetResult ?? null,
      displayName: (o: IDBObj) => o.name ?? "Unknown",
      stripSubs: (s: string) => s.replace(/%c[a-z]/gi, "").replace(/%[rntb]/gi, ""),
      center: (s: string) => s,
      ljust: (s: string, w: number) => s.padEnd(w),
      rjust: (s: string, w: number) => s.padStart(w),
    },
  } as unknown as IUrsamuSDK, { _sent: sent, _dbCalls: dbCalls });
}
```

### DB query quirks

- `dbojs.queryOne()` returns `IDBOBJ | undefined | false` — cast with `as any` in tests when needed
- Close DB in the last test of a file: `await DBO.close()`

### Security test directory

Any security finding gets its own test file in `tests/security/`:

```
tests/
└── security_softcode_injection.test.ts   ← one file per bug; name matches finding
```

Each file: exploit test first (Red — must fail without the fix), then the patch,
then the passing test (Green). This prevents regressions and documents the attack
vector permanently.

### Required test cases for every command

- Happy path — correct output and DB call
- Null target — graceful not-found message, no DB write
- Permission denied — `canEdit` false, no DB write
- DB op is `$set`/`$inc`/`$unset` (assert exact args)
- Admin guard — non-admin rejected (if admin command)
- `stripSubs` called before DB (MUSH codes stripped)

---

## Code style (non-negotiable)

- **Early return** over nested conditions
- **No function longer than 50 lines** — decompose
- **No file longer than 200 lines** — split
- **No bare `catch`** — always `catch (e: unknown)`
- **Library-first** — if the SDK does it, use the SDK
- **No deep nesting** — max 3 levels
- **No comments** unless the WHY is non-obvious (hidden invariant, workaround for a specific bug)

---

## Audit checklist (run mentally before every PR)

Mirrors `stage-2-audit.md` — 19 checks. Report in AAAK notation
(`AUDIT: <feature> | <N>/<TOTAL> PASS`, with `FAIL:` / `PASS:` /
`FIX:` lines); any FAIL blocks the PR.

- [ ] `u.util.stripSubs()` on all user strings before DB ops or length checks
- [ ] `await u.canEdit(u.me, target)` before modifying any object not owned by `u.me`
- [ ] All DB writes use `"$set"` / `"$inc"` / `"$unset"` — never raw object overwrite
- [ ] `u.util.target()` result null-checked before use
- [ ] Admin-only actions check `u.me.flags` explicitly
- [ ] `system/scripts/` files use no Deno APIs, no `fetch`, no non-`u` globals
- [ ] All `%c*` color codes closed with `%cn`
- [ ] Correct import path — `jsr:@ursamu/*` with named bindings
  (no bare imports); no stale relative `services/` paths
- [ ] Every `addCmd` has `help:` with syntax line + Switches section
  (if switches) + ≥2 examples
- [ ] `help/<name>.md` exists per command and `init()` calls
  `registerHelpDir()` (plugins only — stubs fail)
- [ ] `gameHooks.on()` in `init()` paired with `gameHooks.off()` in
  `remove()` — same named reference
- [ ] `addCmd()` calls live in `commands.ts` (module load),
  never inside `init()`
- [ ] DBO collection names prefixed with `<pluginName>.`
- [ ] REST route handlers return 401 before any work when `userId` is null
- [ ] `init()` returns `true`
- [ ] `registerFormatHandler(slot, fn)` paired with
  `unregisterFormatHandler(slot, fn)` — identical reference
- [ ] `registerCmdMiddleware` handlers call `next()` or
  intentionally short-circuit; README notes no hot-remove
- [ ] `registerLockFunc` called once (module load or `init()`),
  never in `remove()`; no reserved-name collision (`flag`,
  `attr`, `type`, `is`, `holds`, `perm`)

---

## PRs and commits

- No Claude/AI attribution in PR titles, commit messages, or code comments.
- Use squash-merge for feature PRs.
- Tag versions after squash-merge: `git tag v<version> && git push --tags`.
- **Before every commit, update `README.md` and `docs/` to match the current code.** Touched a public API, command, config field, script, or scaffold output? Update the corresponding section before staging. A commit that lands behavior changes with stale docs is incomplete.

---

## Plugin data layer — JSON tables

Static game data (weapons, skills, items, rules tables) belongs in `data/*.json`,
not in TypeScript source. Use Deno's JSON import attribute:

```typescript
// src/data.ts
import weapons from "../data/weapons.json" with { type: "json" };
import type { IWeapon } from "./types.ts";

export const WEAPONS: readonly IWeapon[] = weapons as IWeapon[];
```

Rules:
- **One table per file.** No nesting of unrelated tables.
- **Slug-keyed.** Every entry has `slug: string` (lowercase-kebab) as the canonical reference. Sheets, market lookups, and hooks all reference by slug, never by display name.
- **Cite the source.** Every entry includes `book: "p.NN"` so mechanics can be verified against the rulebook.
- **Type in `src/types.ts`.** Each table has a TypeScript interface. Add shape assertions in tests.
- **Include in publish.** `deno.json` `publish.include` must list `"data"` so JSR ships the JSON files.

```json
{
  "slug": "combat-knife",
  "name": "Combat Knife",
  "damage": "1d6",
  "cost": 50,
  "book": "p.42"
}
```

---

## Softcode / system scripts

Scripts in `system/scripts/` run inside the Web Worker sandbox. Rules:
- No `Deno.*`, no `fetch`, no `import` (unless ESM-style export default)
- ESM style preferred: `export default async (u: IUrsamuSDK) => { ... }`
- `export const aliases = ["alt-name"]` for command aliases
- `u.util.stripSubs(str)` — strips `%cX`, `%n/%r/%t/%b/%R`, and raw ANSI escapes

### Import rules for sandbox scripts

Before evaluation the sandbox transpiles the script with sucrase, then
**regex-strips every top-level `import` statement**:

```js
compiled = compiled.replace(/^import\s+.*?;?\s*$/gm, "");
```

Consequences for script authors:

| Import form | Runtime result |
|-------------|----------------|
| `import type { IUrsamuSDK }` | ✅ Safe — type-only, elided at TS→JS compile |
| `import { helper } from "../../helpers.ts"` | ❌ Deleted — `helper` is `undefined` at runtime |
| `import { addCmd } from "jsr:@ursamu/mush"` | ❌ Deleted — same |

**All runtime capabilities come through the injected `u` SDK.** If a helper the
script needs is not on the SDK, add it to the engine SDK first, then consume it as
`u.<namespace>.<helper>`. Scripts cannot share modules with each other — inline
shared code or generate it at install time.

### wrapScript pattern (tests only)

```typescript
// For system scripts in tests — strips imports/exports, runs as legacy block
// For UI-emitting scripts, see tests/scripts_comms.test.ts for the extended pattern
// that captures _sent, _broadcast, and stubs u.ui.layout
```

---

## Showcase Standards

Every plugin package under `packages/` should support in-process interactive showcases to preview commands and flows. To make a showcase function correctly:

- **`showcases/` folder**: Contains one or more JSON flow descriptions (e.g. `chargen-flow.json`).
- **`tools/showcase.ts`**: The showcase execution driver script. Copy the standard runner from `packages/dnd/tools/showcase.ts` or `unfinished/packages/cofd/tools/showcase.ts`. It intercepts `addCmd` and `send` so the commands run in-process against a mock/shim SDK.
- **`tools/ursamu-shim.ts`**: Re-exports core modules and shims `addCmd` and `send` for local runner execution.
- **`showcase.importmap.json`**: An import map that intercepts `"ursamu"` and `"@ursamu/mush"`, mapping them to `./tools/ursamu-shim.ts`.
- **`deno.json` showcase task**: Register the showcase task:
  ```json
  "showcase": "deno run -A --unstable-kv --import-map=showcase.importmap.json tools/showcase.ts"
  ```

