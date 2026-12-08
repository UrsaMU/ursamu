// Soft integrations with sister plugins (channel, mail).
//
// Each helper attempts the integration and swallows any error silently:
// wod20th must keep working even when the optional plugin is absent.
//
// - ensureChargenChannel: creates a "chargen" channel on engine:ready when
//                         @ursamu/channels is installed (idempotent).
// - notifyChargenChannel: broadcasts to a "chargen" channel if it exists.
//                         (Falls back to the bbs "Applications" board if
//                          chargen channel is missing but bbs is loaded.)
// - sendChargenMail:      delivers an in-game mail via @ursamu/mail's mailDb.

import { dbojs, getConfig } from "@ursamu/ursamu";
import { type IMail, mailDb } from "@ursamu/mail";
import { chansDb, deliverChannelPlain, type IChannel } from "@ursamu/channels";

// -- Channel integration --------------------------------------------------

/**
 * Broadcast a one-line note to the "chargen" channel (or "applications" if
 * that's what staff named it). Silent no-op if neither channel exists.
 *
 * Reads go through @ursamu/channels' canonical chansDb (collection from
 * `plugins.channels.db`, default `server.chans`) and delivery through
 * deliverChannelPlain, so message shape matches what +chan and the web
 * client produce.
 */
export async function notifyChargenChannel(text: string): Promise<void> {
  try {
    const db = chansDb();
    const chan =
      (await db.queryOne({ name: "chargen" } as Partial<IChannel>)) ??
        (await db.queryOne({ name: "applications" } as Partial<IChannel>));
    if (!chan) return;
    const header = chan.header || "%ch[Chargen]%cn";
    deliverChannelPlain(chan.name, `${header} ${text}`);
  } catch (_e) {
    // channel plugin not loaded or DBO unavailable -- silent fallback
  }
}

/**
 * Create the "chargen" channel on engine:ready when @ursamu/channels is
 * installed, so notifyChargenChannel has a delivery target without staff
 * hand-tuning. Idempotent: skips when a channel named "chargen" (or
 * "applications", the alternate staff name) already exists.
 *
 * Deliberately inert when @ursamu/channels is not in server.plugins --
 * a stray row would be invisible there and only confuse the engine's own
 * channel seed.
 */
export async function ensureChargenChannel(): Promise<
  "created" | "present" | "skipped"
> {
  try {
    // Same heuristic @ursamu/mush uses before its own seed:
    // only mind channels when the channels plugin is loaded.
    const pluginList = getConfig<string[]>("server.plugins", []) ?? [];
    if (!pluginList.some((p) => /channels/i.test(p))) return "skipped";

    const db = chansDb();
    let existing = await db.queryOne({ name: "chargen" } as Partial<IChannel>);
    if (!existing) {
      existing = await db.queryOne({
        name: "applications",
      } as Partial<IChannel>);
    }
    if (existing) return "present";

    await db.create({
      id: "chargen",
      name: "chargen",
      header: "[CHARGEN]",
      alias: "char",
      lock: "connected",
      hidden: false,
      owner: "",
      announce: false,
    } as IChannel);
    console.log(
      "[wod20th] Created 'chargen' channel (notification target for " +
        "+chargen submissions/approvals).",
    );
    return "created";
  } catch (_e) {
    // channels plugin not usable -- silent fallback
    return "skipped";
  }
}

// -- Mail integration -----------------------------------------------------

/**
 * Send a piece of in-game mail to a player. Returns true on success.
 * Soft-fails (returns false) if the mail plugin isn't installed.
 *
 * Writes go through @ursamu/mail's canonical mailDb, which resolves the
 * collection from `plugins.mail.db` (default `mail.messages`) — same
 * source the +mail commands read.
 *
 * `fromId` / `toId` are bare object ids (no '#'). The mail plugin stores
 * them as "#<id>" dbrefs.
 */
export async function sendChargenMail(
  fromId: string,
  toId: string,
  subject: string,
  body: string,
): Promise<boolean> {
  try {
    // Verify sender and recipient both exist before writing
    const sender = await dbojs.queryOne({ id: fromId });
    const recip = await dbojs.queryOne({ id: toId });
    if (!sender || !recip) return false;

    const rec: IMail = {
      id: crypto.randomUUID(),
      from: `#${fromId}`,
      to: [`#${toId}`],
      subject,
      message: body,
      date: Date.now(),
      read: false,
      folder: "inbox",
    };
    await mailDb.create(rec);
    return true;
  } catch (_e) {
    return false;
  }
}
