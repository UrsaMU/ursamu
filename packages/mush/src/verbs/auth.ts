import type { IUrsamuSDK } from "../commands/types.ts";
import { createToken } from "@ursamu/core";
import { getConfig } from "@ursamu/core";

export async function execCreate(u: IUrsamuSDK): Promise<void> {
  const pieces = (u.cmd.args[0] || "").split(" ");
  let name = "";
  let password = "";

  if (pieces.length === 2) {
    [name, password] = pieces;
  } else {
    password = pieces.pop() || "";
    name = pieces.join(" ");
  }

  name = name.trim();
  if (!name || !password) {
    u.send("Usage: create <name> <password>");
    return;
  }
  if (password.length < 5) {
    u.send("Password must be at least 5 characters.");
    return;
  }
  if (/[#=/\s]/.test(name) || name.length > 32) {
    u.send("Invalid character name.");
    return;
  }

  const { isPlayerNameTaken } = await import(
    /* static-friendly */ "../main_utils.ts"
  );
  if (await isPlayerNameTaken(name)) {
    u.send("A character with that name already exists.");
    return;
  }

  const playerStart = getConfig<string>("game.playerStart") || "1";
  const player = await u.db.create({
    name,
    flags: new Set(["player"]),
    location: playerStart,
    contents: [],
    state: { name, password },
  });

  // Grant first-user superuser BEFORE login so player:login hooks
  // (e.g. channel auto-join with admin+ locks) see elevated flags.
  let firstUser = false;
  try {
    const superusers = await u.db.search({ flags: /superuser/ });
    if (!superusers.length) {
      await u.setFlags(player.id, "superuser");
      firstUser = true;
    }
  } catch (e: unknown) {
    console.warn("[create] superuser check failed:", e);
  }

  await u.auth.login(player.id);

  try {
    const token = await createToken({ id: player.id });
    u.send("", undefined, { token });
  } catch (e: unknown) {
    console.warn("[create] Failed to issue session token:", e);
  }

  if (firstUser) {
    u.send("%ch%cyYou are the first user — superuser access granted.%cn");
  }

  u.send(`Welcome, ${name}! Your character has been created.`);

  try {
    const { notifyRoomConnect } = await import(
      "../events/disconnect-notice.ts"
    );
    const { dbojs } = await import("../world/dbobjs.ts");
    const live = await dbojs.queryOne({ id: player.id });
    if (live) await notifyRoomConnect(live);
  } catch (e: unknown) {
    console.error("[auth] create room notice error:", e);
  }

  u.execute("look");
}

export async function execConnect(u: IUrsamuSDK): Promise<void> {
  const pieces = (u.cmd.args[0] || "").split(" ");
  let name = "";
  let password = "";

  if (pieces.length === 2) {
    [name, password] = pieces;
  } else {
    password = pieces.pop() || "";
    name = pieces.join(" ");
  }

  name = name.trim();
  if (!name || !password) {
    u.send("You must provide both a name and password.");
    return;
  }

  const player = await u.auth.verify(name, password);
  if (!player) {
    u.send("I can't find a character by that name!");
    return;
  }

  // Elevate before login so channel auto-join sees staff locks.
  let grantedSuper = false;
  try {
    if (!player.flags.has("superuser")) {
      const superusers = await u.db.search({ flags: /superuser/ });
      if (!superusers.length) {
        await u.setFlags(player.id, "superuser");
        player.flags.add("superuser");
        grantedSuper = true;
      }
    }
  } catch (e: unknown) {
    console.warn("auth: superuser check failed:", e);
  }

  await u.auth.login(player.id);

  try {
    const token = await createToken({ id: player.id });
    u.send("", undefined, { token });
  } catch (e: unknown) {
    console.warn("[auth] Failed to issue session token:", e);
  }

  if (grantedSuper) {
    u.send("%ch%cyYou are the first user — superuser access granted.%cn");
  }

  u.send(`Welcome back, ${u.util.displayName(player, player)}.`);

  const lastLogin = player.state.lastLogin as number | undefined;
  const failedAttempts = player.state.failedAttempts as number | undefined;
  if (lastLogin) u.send(`Last login: ${new Date(lastLogin).toLocaleString()}`);
  if (failedAttempts && failedAttempts > 0) {
    u.send(
      `%ch%cr${failedAttempts} failed login attempt${
        failedAttempts === 1 ? "" : "s"
      } since your last visit.%cn`,
    );
  }

  await u.db.modify(player.id, "$set", {
    "data.lastLogin": Date.now(),
    "data.failedAttempts": 0,
  });

  // Same-room presence (not u.broadcast — pre-login SDK location is wrong).
  try {
    const { notifyRoomConnect } = await import(
      "../events/disconnect-notice.ts"
    );
    const { dbojs } = await import("../world/dbobjs.ts");
    const live = await dbojs.queryOne({ id: player.id });
    if (live) await notifyRoomConnect(live);
  } catch (e: unknown) {
    console.error("[auth] connect room notice error:", e);
  }

  const motd = await u.text.read("motd");
  if (motd) {
    u.send("%ch%cy--- Message of the Day ---%cn");
    u.send(motd);
    u.send("%ch%cy--------------------------%cn");
  }

  u.execute("look");
}

export function execQuit(u: IUrsamuSDK): void {
  u.send("See You, Space Cowboy...", undefined, { quit: true });
}

export async function execMotd(u: IUrsamuSDK): Promise<void> {
  const sw = (u.cmd.args[0] || "").toLowerCase().trim();
  const text = (u.cmd.args[1] || "").trim();
  const isAdmin = u.me.flags.has("admin") || u.me.flags.has("wizard") ||
    u.me.flags.has("superuser");

  if (sw === "set") {
    if (!isAdmin) {
      u.send("Permission denied.");
      return;
    }
    if (!text) {
      u.send("Usage: @motd/set <message of the day>");
      return;
    }
    await u.text.set("motd", text);
    u.send("MOTD updated.");
    return;
  }

  if (sw === "clear") {
    if (!isAdmin) {
      u.send("Permission denied.");
      return;
    }
    await u.text.set("motd", "");
    u.send("MOTD cleared.");
    return;
  }

  const motd = await u.text.read("motd");
  if (!motd) {
    u.send("No message of the day has been set.");
    return;
  }
  u.send("%ch%cy--- Message of the Day ---%cn");
  u.send(motd);
  u.send("%ch%cy--------------------------%cn");
}

export async function execPassword(u: IUrsamuSDK): Promise<void> {
  const actor = u.me;
  const input = (u.cmd.args[0] || "").trim();
  const isStaff = actor.flags.has("superuser") || actor.flags.has("admin") ||
    actor.flags.has("wizard");

  const eqIdx = input.indexOf("=");
  if (eqIdx === -1 || !input) {
    u.send(
      isStaff
        ? "Usage: @password <oldpass>=<newpass>  OR  @password <player>=<newpass>"
        : "Usage: @password <oldpass>=<newpass>",
    );
    return;
  }

  const left = input.slice(0, eqIdx).trim();
  const newPass = input.slice(eqIdx + 1).trim();

  if (!newPass) {
    u.send("New password cannot be empty.");
    return;
  }
  if (newPass.length < 5) {
    u.send("Password must be at least 5 characters.");
    return;
  }

  if (isStaff) {
    const results = await u.db.search(left);
    const target = results.find((obj) => obj.flags.has("player"));
    if (target && target.id !== actor.id) {
      await u.auth.setPassword(target.id, newPass);
      u.send(`Password for ${target.name || target.id} has been changed.`);
      u.send("Your password has been changed by staff.", target.id);
      return;
    }
  }

  const match = await u.auth.verify(actor.state.name as string, left);
  if (!match) {
    u.send("Incorrect old password.");
    return;
  }
  await u.auth.setPassword(actor.id, newPass);
  u.send("Your password has been changed.");
}

export async function execUpdate(u: IUrsamuSDK): Promise<void> {
  const isAdmin = u.me.flags.has("admin") ||
    u.me.flags.has("wizard") ||
    u.me.flags.has("superuser");
  if (!isAdmin) {
    u.send("Permission denied.");
    return;
  }
  const branch = (u.cmd.args[0] || "").trim();
  const who = String(u.me.state.name || u.me.name || u.me.id);
  u.here.broadcast(
    `%chGame>%cn full @restart by %ch${who}%cn.`,
  );
  try {
    const { runCodebaseUpdate } = await import(
      "../sys/codebase-update.ts"
    );
    const result = await runCodebaseUpdate({
      branch,
      log: (line) => u.send(`%chGame>%cn ${line}`),
    });
    if (!result.ok || !result.cached) {
      u.send(
        "%crUpdate failed — game left running " +
          "(no reboot).%cn",
      );
      return;
    }
    await u.sys.reboot({ update: false });
  } catch (e: unknown) {
    const m = e instanceof Error ? e.message : String(e);
    u.send(
      `%crUpdate failed — game left running:%cn ${m}`,
    );
  }
}
