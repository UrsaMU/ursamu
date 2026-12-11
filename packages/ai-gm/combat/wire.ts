/**
 * Wire @ursamu/ai-gm into @ursamu/combat's `combat:decide` gameHook.
 */
import { gameHooks } from "@ursamu/mush";
import {
  type CombatActionLike,
  type CombatBrainCtxLike,
  decideCombatAction,
  type DecideCombatOptions,
  isLlmCombatKey,
} from "./decide.ts";

export interface CombatDecideHookPayload extends CombatBrainCtxLike {
  handled: boolean;
  action: CombatActionLike | null;
}

// deno-lint-ignore no-explicit-any
const hooks = gameHooks as any;

let _listener: ((ctx: CombatDecideHookPayload) => Promise<void>) | null = null;

export function initAiGmCombat(opts: DecideCombatOptions = {}): void {
  if (_listener) hooks.off?.("combat:decide", _listener);
  _listener = async (ctx: CombatDecideHookPayload) => {
    if (ctx.handled) return;
    if (!isLlmCombatKey(ctx.selfView?.aiKey)) return;
    ctx.action = await decideCombatAction(ctx, opts);
    ctx.handled = true;
  };
  hooks.on?.("combat:decide", _listener);
}

export function removeAiGmCombat(): void {
  if (_listener) {
    hooks.off?.("combat:decide", _listener);
    _listener = null;
  }
}
