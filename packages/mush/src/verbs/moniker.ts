import { addCmd } from "../commands/addCmd.ts";
import type { IUrsamuSDK } from "../commands/types.ts";
import { isPlayerNameTaken, primaryName } from "../main_utils.ts";

export async function execMoniker(u: IUrsamuSDK): Promise<void> {
  const input = (u.cmd.args[0] || "").trim();
  const eqIdx = input.indexOf("=");
  if (eqIdx === -1) {
    u.send("Usage: @moniker <target>=<moniker>");
    return;
  }

  const name = input.slice(0, eqIdx).trim();
  const moniker = input.slice(eqIdx + 1);

  if (!moniker.trim()) {
    u.send("Usage: @moniker <target>=<moniker>");
    return;
  }

  const isAdmin = u.me.flags.has("admin") || u.me.flags.has("wizard") ||
    u.me.flags.has("superuser");
  if (!isAdmin) {
    u.send("Permission denied.");
    return;
  }

  const tar = await u.util.target(u.me, name);
  if (!tar) {
    u.send("I can't find that.");
    return;
  }

  const stripped = u.util.stripSubs(moniker.trim());
  if (!stripped) {
    u.send("Moniker cannot be empty.");
    return;
  }

  // Plain moniker text must not collide with another player's name
  // (who/look would show two of the same label).
  const isPlayer = tar.flags instanceof Set
    ? tar.flags.has("player")
    : /\bplayer\b/i.test(String(tar.flags ?? ""));
  if (isPlayer) {
    const plain = primaryName(stripped);
    const taken = await isPlayerNameTaken(plain, tar.id);
    if (taken) {
      u.send(
        "That moniker matches another player's name. " +
          "Choose a different display name.",
      );
      return;
    }
  }

  await u.db.modify(tar.id, "$set", { "data.moniker": moniker.trim() });
  u.send(`Set moniker for ${tar.name} to ${moniker.trim()}.`);
}

addCmd({
  name: "@moniker",
  pattern: /^[@+]?moniker\s+(.*)/i,
  lock: "connected admin+",
  category: "Admin",
  help:
    `@moniker <target>=<moniker>  — Set the display name (moniker) for an object.

The moniker is a free-form display name (MUSH codes allowed) shown instead
of the object's real name.

Examples:
  @moniker Alice=%chAlicia%cn
  @moniker #12=The Ancient Sword`,
  exec: execMoniker,
});
