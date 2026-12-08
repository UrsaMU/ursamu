// Phase 1 -- Module load: imports fire addCmd() and SplatRegistry.register().
import "./commands.ts";
import "./hooks.ts";
// Splat registrations (order does not matter)
import "./splats/wta/index.ts";
import "./splats/mortal/index.ts";
import "./splats/kinfolk/index.ts";

import {
  gameHooks,
  registerFormatHandler,
  registerPluginRoute,
  send,
  unregisterFormatHandler,
} from "@ursamu/mush";
import * as ursamu from "@ursamu/mush";
import type { IPlugin, SessionEvent } from "@ursamu/mush";
import { getConfig } from "@ursamu/ursamu";
import { wod20thRouteHandler } from "./router.ts";
import { wod20thStatSystem } from "./statSystem.ts";
import { findByPlayer } from "./db/charDb.ts";
import { ensureChargenChannel } from "./integrations.ts";
import { wod20thGlobalsOverlay } from "./core/globalsTheme.ts";
import { wodNameFormat } from "./core/nameFormat.ts";
import { wodConformatHandler } from "./core/lookConformat.ts";
import {
  registerPoseTracker,
  unregisterPoseTracker,
} from "./core/poseTracker.ts";
import { missingSiblingPlugins } from "./core/siblingPlugins.ts";

// -- player:login handler --------------------------------------------------

async function onLogin(e: SessionEvent): Promise<void> {
  try {
    const char = await findByPlayer(e.actorId);
    if (!char) return;
    if (char.status !== "submitted" && char.status !== "draft") return;

    const msg = char.status === "submitted"
      ? "%ch[WoD20th]%cn Your character is pending staff approval. " +
        "Type %ch+sheet%cn to review it."
      : `%ch[WoD20th]%cn You have a character in progress ` +
        `(step ${char.chargenStep}/6). Type %ch+chargen%cn to continue.`;

    send([e.actorId], msg);
  } catch (_err) {
    // Non-fatal -- don't crash login if charDb is unavailable
  }
}

/**
 * engine:ready -- create the chargen channel if @ursamu/channels is
 * installed and no "chargen"/"applications" channel exists yet. Runs
 * after locally-installed plugin seeds (init order) so we don't fight
 * the channels plugin's own defaults.
 */
function onEngineReady(): void {
  void ensureChargenChannel().catch(() => {
    /* silent -- channels plugin absent or DBO unavailable */
  });
}

/**
 * Optional sgp theme -- resolved only if the host import-maps
 * `@ursamu/globals`. Never a static/JSR dependency.
 */
async function trySetTheme(): Promise<void> {
  try {
    const spec = ["@", "ursamu", "/", "globals"].join("");
    const g = await import(/* @vite-ignore */ spec);
    await g.setTheme?.(wod20thGlobalsOverlay);
  } catch {
    /* sgp not loaded */
  }
}

async function tryResetTheme(): Promise<void> {
  try {
    const spec = ["@", "ursamu", "/", "globals"].join("");
    const g = await import(/* @vite-ignore */ spec);
    await g.resetTheme?.();
  } catch {
    /* sgp not loaded */
  }
}

// -- Plugin lifecycle ------------------------------------------------------

export const plugin: IPlugin = {
  name: "wod20th",
  version: "1.1.1",
  description:
    "WoD20th chargen for vampire, werewolf, mortal, and kinfolk, alongside the " +
    "ghoul vitae lifecycle, with step-based guidance, budget feedback, and hooks.",

  init: () => {
    const registerStatSystem =
      (ursamu as { registerStatSystem?: unknown }).registerStatSystem;
    if (typeof registerStatSystem === "function") {
      registerStatSystem(wod20thStatSystem);
    }
    const plugins = getConfig<string[]>("server.plugins", []) ?? [];
    for (const miss of missingSiblingPlugins(plugins)) {
      console.warn(
        `[wod20th] missing sibling plugin '${miss.id}' -- ${miss.impact}`,
      );
    }
    registerPluginRoute("/api/v1/wod20th", wod20thRouteHandler);
    gameHooks.on("player:login", onLogin);
    gameHooks.on("engine:ready", onEngineReady);
    trySetTheme();
    registerFormatHandler("NAMEFORMAT", wodNameFormat);
    registerFormatHandler(
      "CONFORMAT",
      wodConformatHandler,
      { prepend: true },
    );
    registerPoseTracker();

    console.log(
      "[wod20th] Plugin initialized -- +chargen, +sheet, +stat, +xp.",
    );
    return true;
  },

  remove: () => {
    gameHooks.off("player:login", onLogin);
    gameHooks.off("engine:ready", onEngineReady);
    unregisterFormatHandler("NAMEFORMAT", wodNameFormat);
    unregisterFormatHandler("CONFORMAT", wodConformatHandler);
    unregisterPoseTracker();
    tryResetTheme();
    console.log("[wod20th] Plugin removed.");
  },
};

export { wod20thStatSystem } from "./statSystem.ts";
export default plugin;
