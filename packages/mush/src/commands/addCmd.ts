/**
 * addCmd — register a MUSH command.
 *
 * Wraps each registration with:
 *   1. Pattern match on raw input
 *   2. MUSH lock evaluation (evaluateLock)
 *   3. SDK construction (createNativeSDK)
 *   4. exec(u) call
 *
 * loadDefaultCommands() wires the built-in verb modules; call it from the
 * application entry point (after the DB is ready).
 */
import { addHandler } from "@ursamu/core";
import type { ICoreContext } from "@ursamu/core";
import type { ICmd } from "./types.ts";

export const cmds: ICmd[] = [];

// Script registry: name → softcode source.  Filled by registerScript() and
// read by matchSandboxScript() in the dispatch pipeline.
const _scriptRegistry = new Map<string, string>();

export function addCmd(...toAdd: ICmd[]): void {
  cmds.push(...toAdd);
  ensureHandlersRegistered();
}

export function clearCmds(): void {
  cmds.length = 0;
}

export function registerScript(name: string, content: string): void {
  _scriptRegistry.set(name, content);
}

export function getScript(name: string): string | null {
  return _scriptRegistry.get(name) ?? null;
}

export function scriptRegistry(): Map<string, string> {
  return _scriptRegistry;
}

let _handlersRegistered = false;

/**
 * Wire the command list into core's addHandler dispatch pipeline.
 * Safe to call multiple times — only registers once.
 */
function ensureHandlersRegistered(): void {
  if (_handlersRegistered) return;
  _handlersRegistered = true;

  addHandler({
    name: "mush:commands",
    pattern: /.*/,
    exec: async (ctx: ICoreContext) => {
      const socketId = ctx.socketId;
      const msg = ctx.input;
      if (!msg) return;

      // session.actorId is set by the session:auth hook (JWT decoded → player DB ID).
      // ctx.sessionId is the raw JWT — do not use it as a DB lookup key.
      const { sessions } = await import("@ursamu/core");
      const session = sessions.get(socketId);
      const actorId =
        ((session as unknown as Record<string, unknown>)?.actorId as
          | string
          | undefined) ??
          "";

      const rawMsg = msg.trim();

      const { dbojs, hydrate } = await import("../world/dbobjs.ts");
      const rawActor = actorId ? await dbojs.queryOne({ id: actorId }) : null;
      const actor = rawActor
        ? hydrate(rawActor)
        : { id: "#-1", flags: new Set<string>(), state: {}, contents: [] };

      const {
        parseIntent,
        checkInterceptors,
        runScriptNode,
        matchNativeCmd,
        matchSoftcodePattern,
        matchExits,
      } = await import("./pipeline-stages.ts");

      const { intentName, intent } = parseIntent(rawMsg, actorId);

      // 1. Check AOP interceptors
      const allowed = await checkInterceptors(
        actor.location ?? null,
        actorId,
        intent,
      );
      if (!allowed) return;

      // 2. Run SCRIPT_NODE commands
      if (await runScriptNode(socketId, actorId, intentName)) return;

      // 3. Match native commands (addCmds)
      if (await matchNativeCmd(socketId, actorId, rawMsg, cmds)) return;

      // 4. Match dollar-patterns ($)
      if (await matchSoftcodePattern(socketId, actorId, rawMsg)) return;

      // 5. Match local exits
      if (await matchExits(socketId, actorId, rawMsg)) return;

      // 6. Bare speech → say (after commands / $patterns / exits).
      //    Pose/say shortcuts (":" ";" "\"" "'") and say/pose words already
      //    matched above when registered. Staff-style @ + / stay Huh.
      //    Never rewrite a registered command verb into speech (web UX:
      //    "wield x" must not become 'Alice says, "wield x"' when the
      //    cmd missed lock/pattern — Huh instead).
      if (
        shouldDefaultToSay(rawMsg) &&
        !isRegisteredCmdVerb(rawMsg, cmds)
      ) {
        if (
          await matchNativeCmd(
            socketId,
            actorId,
            `say ${rawMsg}`,
            cmds,
          )
        ) {
          return;
        }
      }

      // 7. Emit command:fail hook and fallback message
      const failEvent = {
        socketId,
        actorId,
        input: rawMsg,
        handled: false,
      };
      const { gameHooks, send } = await import("@ursamu/core");
      await gameHooks.emit("command:fail", failEvent);

      if (!failEvent.handled) {
        // Volund trap: "Huh? Type 'help' for help." is a lie when the
        // @ursamu/help plugin isn't installed — bare `help` would have
        // autosayed above, or Huh-loop here. Give an honest pointer.
        if (isHelpLikeVerb(rawMsg) && !isRegisteredCmdVerb("help", cmds)) {
          send(
            [socketId],
            "Huh? The help system isn't installed on this game. " +
              "Try 'commands' to list built-in commands, or ask staff to add @ursamu/help.",
          );
        } else {
          send([socketId], "Huh?  Type 'help' for help.");
        }
      }
    },
  });
}

/**
 * True when unmatched input should be spoken (say) instead of Huh.
 * Registered cmds / exits / $patterns already ran; this is speech UX.
 *
 * Never autosays help-like verbs (`help`, `+help`, `@help`, `commands`,
 * ...) — even when the @ursamu/help plugin isn't installed. Swallowing
 * `help` into `say "help"` is the Volund trap: the player can never
 * discover help, they just say "help" aloud to the room.
 */
export function shouldDefaultToSay(msg: string): boolean {
  const t = String(msg ?? "").trim();
  if (!t) return false;
  // Help/discovery verbs stay explicit — Huh (with install hint), never say.
  if (isHelpLikeVerb(t)) return false;
  // Already speech/pose forms — if unmatched, do not re-wrap
  if (/^(say|pose)\b/i.test(t)) return false;
  if (/^[:;"']/.test(t)) return false;
  // Staff / channel / path-style commands stay explicit
  if (/^[@+/\\]/.test(t)) return false;
  return true;
}

/**
 * First token is a help/discovery verb (`help`, `+help`, `@help`,
 * `commands`, `+commands`, `@commands`, including `/switch` forms like
 * `help/section`). Used to keep discovery explicit when no handler matched.
 */
export function isHelpLikeVerb(msg: string): boolean {
  const first = String(msg ?? "").trim().split(/\s+/)[0] ?? "";
  if (!first) return false;
  const stripped = first.replace(/^[@+]/, "").toLowerCase();
  const base = stripped.split("/")[0];
  return base === "help" || base === "commands";
}

/**
 * First token matches a registered addCmd name (with or without +).
 * Used so failed/missed commands do not fall through to IC say.
 */
export function isRegisteredCmdVerb(
  msg: string,
  cmdList: ICmd[],
): boolean {
  const first = String(msg ?? "").trim().split(/\s+/)[0] ?? "";
  if (!first) return false;
  const w = first.toLowerCase();
  const bare = w.startsWith("+") ? w.slice(1) : w;
  if (!bare) return false;
  for (const c of cmdList) {
    const n = String(c.name ?? "").toLowerCase();
    if (!n) continue;
    if (n === w || n === bare) return true;
    const nBare = n.startsWith("+") ? n.slice(1) : n;
    if (nBare === bare) return true;
  }
  return false;
}

let _defaultsLoaded = false;

/**
 * Load the built-in MUSH verbs. Idempotent — safe to call multiple times.
 * Calling this at startup ensures look/say/pose/etc. are registered.
 */
export async function loadDefaultCommands(): Promise<void> {
  if (_defaultsLoaded) return;
  _defaultsLoaded = true;

  ensureHandlersRegistered();

  await import("../verbs/look.ts");
  await import("../verbs/views.ts");
  await import("../verbs/say.ts");
  await import("../verbs/ooc.ts");
  await import("../verbs/home.ts");
  await import("../verbs/enter-leave.ts");
  await import("../verbs/social.ts");
  await import("../verbs/manipulation.ts");
  await import("../verbs/admin-reload.ts");
  await import("../verbs/admin.ts");
  await import("../verbs/alias.ts");
  await import("../verbs/assert.ts");
  await import("../verbs/auth-cmds.ts");
  await import("../verbs/auth.ts");
  await import("../verbs/pcreate.ts");
  // Building commands moved to @ursamu/builder — load via builderPlugin.init()
  // Channel commands moved to @ursamu/channels — load via channelsPlugin.init()
  await import("../verbs/emit-exec.ts");
  await import("../verbs/emit.ts");
  await import("../verbs/exits.ts");
  await import("../verbs/locks.ts");
  await import("../verbs/messages.ts");
  await import("../verbs/queue-ps.ts");
  await import("../verbs/queue.ts");
  await import("../verbs/search.ts");
  await import("../verbs/set-flags.ts");
  await import("../verbs/softcode-tools-2.ts");
  await import("../verbs/softcode-tools-3.ts");
  await import("../verbs/softcode-tools-attrs.ts");
  await import("../verbs/softcode-tools.ts");
  await import("../verbs/tags.ts");
  await import("../verbs/world.ts");
  await import("../verbs/world-find.ts");
  await import("../verbs/world-info.ts");
  await import("../verbs/world-sweep.ts");
  await import("../verbs/js-eval.ts");
  await import("../verbs/avatar.ts");
  await import("../verbs/image.ts");
  await import("../verbs/moniker.ts");
  await import("../verbs/gradient.ts");
  await import("../verbs/softcode-trigger.ts");
  await import("../verbs/softcode-wait.ts");
  await import("../verbs/softcode-dolist.ts");
  await import("../verbs/softcode-switch.ts");
  await import("../verbs/softcode-flow.ts");
  // Globals-style social/staff commands (+finger, +staff, …)
  await import("../verbs/globals/mod.ts");
  // Always-available discovery (never conflicts with plugins).
  await import("../verbs/help-fallback.ts");
}
