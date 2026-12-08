# UrsaMU — Agent Instructions

TypeScript/Deno MUSH server (`@ursamu/mush@1.0.40`, `@ursamu/core@1.0.6`,
TinyMUX-style softcode). Repo tour: [MAP.md](MAP.md).

## Workflow

Design -> Generate -> Audit -> Refine -> Test -> Docs.

- **Reuse first**: before writing a new plugin, check
  `docs/plugins/official-plugins.md`. If mail, bbs, jobs, combat, events,
  scene, or an existing TTRPG system covers the request, extend or configure
  it (game-system work usually implements `CombatPorts` on `@ursamu/combat`).
  New plugins must state why existing packages do not fit.
- **Confirm the design before coding**: write the design plan (feature,
  `PKG`/`CMD`/`DB`/`HOOKS`/`REST`/`INV` lines) and get confirmation first.
- **Use `/ursamu-dev`** if installed, and prefer connected MCP tools
  (`project_info`, `list_official_packages`, `lookup_api`, `scaffold_plugin`
  with `dry_run` first, `audit_scan` / `audit_explain` / `audit_fix`,
  `project_scan`, `stage_*`) over guessing signatures.

## Constraints

- **Line width**: max 78 characters for code, help text, and terminal output.
- **Typecheck & lint**: all changes must pass `deno check`, `deno lint`,
  and `deno task test`.

## Commands

```bash
deno task test          # full engine suite
deno lint               # lint all files
deno task start         # run server
deno task dev           # dev mode with auto-restart
deno task test:coverage # coverage report
```

## Pre-commit (mirrors CI)

Run in order before committing:

```bash
deno check --unstable-kv packages/mush/mod.ts packages/core/mod.ts
deno lint
deno test tests/ --allow-all --unstable-kv --no-check
deno test tests/security_*.test.ts --allow-all --unstable-kv --no-check
```

## Repo layout

```
packages/mush/      Engine (verbs in src/verbs/, commands in src/commands/)
packages/core/      Transports, database, plugin loader
packages/<plugin>/  Plugin: index.ts + commands.ts + core/ + help/ + README.md
docs/               Docs site source (guides/, plugins/, api/, development/)
tests/              Engine-level Deno tests (plugin tests: packages/<plugin>/tests/)
```

Full tour: [MAP.md](MAP.md). Scaffolded game layout:
[docs/guides/project-layout.md](docs/guides/project-layout.md).

## Imports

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

Always use named bindings on `jsr:@ursamu/*` imports; bare imports fail
`audit_scan`. Generate `index.ts` and `commands.ts` boilerplate with
`ursamu-scaffold` or `scaffold_plugin` instead of writing it by hand.

## addCmd skeleton

```typescript
addCmd({
  name: "+example",
  pattern: /^\+example(?:\/(\S+))?\s*(.*)/i, // args[0]=switch, args[1]=rest
  lock: "connected",
  category: "General",
  help: `+example[/<switch>] <required> [<optional>]  - Brief description.

Switches:
  /switch   What this switch does.

Examples:
  +example Alice           Does the thing.
  +example/switch Alice    Does the other thing.`,
  exec: async (u: IUrsamuSDK) => {
    const sw = (u.cmd.args[0] ?? "").toLowerCase().trim();
    const arg = u.util.stripSubs(u.cmd.args[1] ?? "").trim();
    // ...
  },
});
```

### Pattern cheat-sheet

| Intent | Pattern | args |
|--------|---------|------|
| No args | `/^inventory$/i` | - |
| One arg | `/^look\s+(.*)/i` | `[0]` |
| Switch + arg | `/^\+cmd(?:\/(\S+))?\s*(.*)/i` | `[0]`=sw, `[1]`=rest |
| Two parts (=) | `/^@name\s+(.+)=(.+)/i` | `[0]`, `[1]` |

### Catch-all switch pattern

When a command uses `/^\+cmd(?:\/(\S+))?\s*(.*)/i`, any more-specific
`addCmd` registered for the same prefix will never match because the catch-all
consumes `+cmd/anything` first. Branch on `sw` inside `exec` instead, and only
register separate `addCmd` entries for distinct command roots (e.g. `+jobs`
vs `+job`).

### Lock levels

| String | Who can use it |
|--------|----------------|
| `""` | Login screen (unauthenticated) |
| `"connected"` | Any logged-in player |
| `"connected builder+"` | Builder flag or higher |
| `"connected admin+"` | Admin flag or higher |
| `"connected wizard"` | Wizard only |

### Lockfunc system

Lock strings support `funcname(arg1, arg2)` combined with `&&`, `||`, `!`, and
`()` grouping. Legacy `&` and `|` still work.

Built-in lockfuncs:

| Lockfunc | Example | Passes when |
|----------|---------|-------------|
| `flag(name)` | `flag(wizard)` | enactor has the named flag |
| `attr(name)` | `attr(tribe)` | `enactor.state` has own-property `name` |
| `attr(name, val)` | `attr(tribe, glasswaler)` | `enactor.state[name] === val` |
| `type(name)` | `type(player)` | enactor has the type flag |
| `is(#id)` | `is(#5)` | `enactor.id === "5"` |
| `holds(#id)` | `holds(#12)` | `enactor.contents` includes `#12` |
| `perm(level)` | `perm(admin)` | enactor passes privilege check |

Custom lockfunc registration:

```typescript
import { registerLockFunc } from "jsr:@ursamu/mush";

registerLockFunc("tribe", (enactor, _target, args) =>
  String(enactor.state.tribe ?? "").toLowerCase() === args[0]?.toLowerCase()
);
```

Built-in names (`flag`, `attr`, `type`, `is`, `holds`, `perm`) cannot be
overwritten. Locks fail closed (unknown func or error -> `false`). Max lock
string: 4096 chars / 256 tokens.

## SDK idioms

```typescript
// Target resolution: always guard null
const target = await u.util.target(u.me, rawName, true); // true = global
if (!target) { u.send("Not found."); return; }

// Display name (applies monikers)
u.util.displayName(target, u.me);

// Strip MUSH codes before DB ops or length checks
const clean = u.util.stripSubs(u.cmd.args[0]).trim();

// DB writes: op must be "$set" | "$inc" | "$unset" only
await u.db.modify(target.id, "$set", { "data.gold": 100 });
await u.db.modify(target.id, "$inc", { "data.score": 1 });
await u.db.modify(target.id, "$unset", { "data.tempFlag": "" });

// Permission check
if (!(await u.canEdit(u.me, target))) { u.send("Permission denied."); return; }

// Admin check
const isStaff = u.me.flags.has("admin") ||
  u.me.flags.has("wizard") ||
  u.me.flags.has("superuser");

// Send to another player
u.send("Message for target.", target.id);
```

### Player-inline state (plugins)

Per-player plugin state lives under `state.<pluginName>`. Read with a default
and spread on write so sibling fields are preserved:

```typescript
const ps = (u.me.state.myplugin ?? {}) as IMyPluginState;

await u.db.modify(u.me.id, "$set", {
  "state.myplugin": { ...ps, field: newValue },
});
```

Use `state.<plugin>` for per-character state (chargen stage, HP, flags) and
`new DBO("myplugin.records")` for standalone records (NPC rosters, queues,
market state).

## MUSH color codes and layout

| Code | Effect | Code | Effect |
|------|--------|------|--------|
| `%ch` | Bold | `%cn` | Reset (always close with this) |
| `%cr` | Red | `%cg` | Green |
| `%cb` | Blue | `%cy` | Yellow |
| `%cw` | White | `%cc` | Cyan |
| `%r` | Newline | `%t` | Tab |

Use the layout helpers instead of hand-rolled `center()` calls:

```typescript
import { header, divider, footer } from "jsr:@ursamu/mush";

u.send(header("Character Sheet"));
u.send(divider("Stats"));
u.send(footer());
```

## Escaping `[` and `]` in softcode attributes

Square brackets are function-call delimiters (`[func(args)]`) in TinyMUX
softcode. Literal `[` or `]` in an attribute value will be evaluated as a
function call. Use `lit([)` / `lit(])`, `chr(91)` / `chr(93)`, or a different
delimiter like `<<%0>>` or `ROW(%0)` in `NAMEFORMAT`, `DESCFORMAT`, and row
templates.

`FormatSlot` is an open union: plugins can pass any `"UPPERCASE"` slot name
(such as `"MAILFORMAT"`, `"BBROWFORMAT"`, `"CHANNELLISTFORMAT"`) directly to
`registerFormatHandler`, `resolveFormat`, and `resolveGlobalFormat` without
type casts.

## Help files

Help files live in `<plugin>/help/*.md` (`packages/<plugin>/help/` in the
monorepo, `src/plugins/<name>/help/` in a scaffolded game) and are served by
the help-plugin `FileProvider`.

### Width, length, and splitting

- Max 78 characters per line.
- Max 22 content lines per file (including blank lines).
- Split longer topics into a subdirectory named after the topic so sub-files
  form their own section instead of crowding the main index:

```
help/
├── widget.md            # overview + quick-ref (<=22 lines); section = "general"
└── widget/
    ├── syntax.md        # full syntax reference; section = "widget"
    └── examples.md      # extended examples; section = "widget"
```

Overview files end with `SEE ALSO: +help widget/syntax, +help widget/examples`.
Sub-files open with `See also: +help widget (overview)`.

### Format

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

- Title is `+TOPIC-NAME` in ALL CAPS, flush left, with no border lines.
- Section labels (`SYNTAX`, `SWITCHES`, `EXAMPLES`, `SEE ALSO`) are ALL CAPS,
  flush left.
- Body text is indented 2 spaces, with 1 blank line between sections.
- In body text, use `**bold**` (`%ch`) for key terms/commands and
  `` `backtick` `` (`%ch%cg`) for inline code/values. Do not use `_italic_`,
  `### headings`, HTML, or markdown tables.

### Organizing large help sets and dark topics

Plugins with more than ~6 help files should group them into subdirectories by
player-facing function (`chargen/`, `rolling/`, `staff/`), with an `index.md`
in each group linking back to the plugin root.

To hide a file from the help index while keeping `+help <topic>` working:
- Prefix the filename with `_` (`_draft.md`),
- Prefix a folder with `_` (`help/_dev/`), or
- Add `dark: true` to YAML frontmatter.

## Plugin lifecycle

1. **Module load**: `import "./commands.ts"` registers `addCmd()` at load time
   (never inside `init()`).
2. **`init()`**: wire `gameHooks.on()`, call `registerPluginRoute()`, seed
   data, and return `true`.
3. **`remove()`**: call `gameHooks.off()` for every `.on()` using the same
   named function reference.

```typescript
// index.ts
import "./commands.ts";
import { gameHooks } from "jsr:@ursamu/mush";
import type { IPlugin, SessionEvent } from "jsr:@ursamu/mush";

const onLogin = (e: SessionEvent) => { /* ... */ };

export const plugin: IPlugin = {
  name: "myplugin",
  version: "1.0.0",
  description: "One sentence.",
  init: () => { gameHooks.on("player:login", onLogin); return true; },
  remove: () => { gameHooks.off("player:login", onLogin); },
};
```

### Rules

- **DBO namespace**: always prefix collections with `<pluginName>.`
  (`new DBO<IRecord>("myplugin.records")`).
- **Dependencies**: declare peer plugins in `IPlugin.dependencies`. Built-in
  modules (`bbs`, `channels`) are accessed via `u.bb.*` / `u.chan.*` and need
  no dependency entry.
- **Deferred setup**: use `gameHooks.on("engine:ready", onReady)` for
  one-time setup that runs after all plugins load (`registerHelpDir`, seeding).
- **Optional hooks**: guard optional external hooks with
  `(gameHooks as any).on?.(...)` and mirror in `remove()`.
- **Custom events**: extend `GameHookMap` in `src/game-hooks-augment.ts` and
  side-effect import it in `index.ts`. Never import optional consumers (such
  as `ai-gm`); coupling is hooks-out only.
- **No socket in hooks**: never call `u.send()` inside a `gameHooks`
  handler; use `gameHooks.emit()` or `mu()`.
- **Defaults & middleware**: do not redefine `+help`, `@dig`, `@create`,
  `@destroy`, `+channel`, or channel-alias prefixes. `registerPluginRoute` and
  `registerCmdMiddleware` cannot be unregistered; document non-hot-removable
  plugins in the plugin `README.md`, and always call `next()` or intentionally
  short-circuit in middleware.
- **Help registration**: plugins with commands must call
  `registerHelpDir(new URL("./help", import.meta.url).pathname, "<name>")` in
  `init()` and ship real `help/<name>.md` files.

### REST routes

Prefix all plugin routes with `/api/v1/<pluginName>/` and register them in
`init()` via `registerPluginRoute`. Every handler must return `401` before any
work when `userId` is null, validate and sanitize all body fields, return
standard status codes (`200`, `201`, `204`, `400`, `401`, `404`), never leak
internal DB IDs or stack traces, and document its method, path, auth, and
response shapes in a comment.

## Tests

```typescript
// Needed when importing service layer (CmdParser triggers async file reads)
const OPTS = { sanitizeResources: false, sanitizeOps: false };
Deno.test("description", OPTS, async () => { /* ... */ });
```

- Prefix mock IDs (`test_actor1`, `test_room1`) to avoid collisions across
  tests.
- `dbojs.queryOne()` returns `IDBOBJ | undefined | false`; cast when needed.
- Close the DB in the final test of a file with `await DBO.close()`.
- Security fixes get a dedicated regression test file in `tests/` named
  `tests/security_<finding>.test.ts` (write the failing exploit test first,
  then fix).
- Every command needs tests for: happy path, null target, `canEdit` false,
  exact `$set`/`$inc`/`$unset` DB args, admin guard (if applicable), and
  `stripSubs` stripping MUSH codes before DB writes.

## Code style

- Early returns over nested conditions; max 3 nesting levels.
- Max 50 lines per function; max 200 lines per file.
- Type caught errors as `catch (e: unknown)`.
- Use SDK helpers (`u.util.*`, `u.db.*`) over custom reimplementations.
- Comment only non-obvious invariants or workarounds.

## Audit checklist (before PR)

- [ ] `u.util.stripSubs()` on user strings before DB ops or length checks
- [ ] `await u.canEdit(u.me, target)` before modifying another object
- [ ] DB writes use `"$set"` / `"$inc"` / `"$unset"` only
- [ ] `u.util.target()` null-checked before use
- [ ] Admin commands check `u.me.flags` explicitly
- [ ] `system/scripts/` files use no Deno APIs, `fetch`, or non-`u` globals
- [ ] All `%c*` color codes closed with `%cn`
- [ ] Named imports from `jsr:@ursamu/*` (no bare imports or stale `services/` paths)
- [ ] Every `addCmd` has `help:` with syntax, Switches (if any), and >=2 examples
- [ ] `help/<name>.md` (<=22 lines, <=78 chars/line) per command + `registerHelpDir()` in `init()`
- [ ] `gameHooks.on()` in `init()` paired with `gameHooks.off()` in `remove()` using the same named function
- [ ] `addCmd()` calls in `commands.ts` at module load, never in `init()`
- [ ] DBO collection names prefixed with `<pluginName>.`
- [ ] REST handlers return `401` before any work when `userId` is null
- [ ] `init()` returns `true`
- [ ] `registerFormatHandler(slot, fn)` paired with `unregisterFormatHandler(slot, fn)` using the same function reference
- [ ] `registerCmdMiddleware` calls `next()` or short-circuits intentionally; README notes no hot-remove
- [ ] `registerLockFunc` called once (not in `remove()`); no collision with `flag`, `attr`, `type`, `is`, `holds`, `perm`

## PRs and commits

- No AI attribution in PR titles, commit messages, or code comments.
- Squash-merge feature PRs; tag releases after merge (`git tag v<version> && git push --tags`).
- Update `README.md` and `docs/` in the same commit whenever public APIs,
  commands, config keys, scripts, or scaffold output change.

## Plugin data layer (JSON tables)

Store static game tables (weapons, skills, items) in `data/*.json` using JSON
import attributes (`import weapons from "../data/weapons.json" with { type: "json" }`).
Keep one table per file, key entries by lowercase-kebab `slug`, include
`book: "p.NN"`, type each table in `src/types.ts`, and include `"data"` in
`deno.json` `publish.include`.

## Sandbox scripts (`system/scripts/`)

Scripts run in a Web Worker sandbox:
- No `Deno.*`, no `fetch`, and no runtime `import` statements (sucrase
  transpiles and strips all top-level `import` lines; `import type` is safe).
- Export `export default async (u: IUrsamuSDK) => { ... }` and optional
  `export const aliases = ["alt-name"]`.
- All runtime capabilities come from the injected `u` SDK; inline any shared
  helpers.

## Showcases

Each package under `packages/` should support an in-process showcase:
- `showcases/*.json` for flow definitions
- `tools/showcase.ts` and `tools/ursamu-shim.ts` (copy the runner from
  `packages/dnd/tools/showcase.ts`)
- `showcase.importmap.json` mapping `"ursamu"` and `"@ursamu/mush"` to
  `./tools/ursamu-shim.ts`
- `"showcase"` task in `deno.json`:
  `deno run -A --unstable-kv --import-map=showcase.importmap.json tools/showcase.ts`
