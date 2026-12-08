// deno-lint-ignore-file require-await no-control-regex
/**
 * createNativeSDK — build a full IUrsamuSDK from a socket ID, actor ID, and
 * parsed command. This is the MUSH package's equivalent of the engine-level
 * SDK factory; it wires together all the world-model utilities and core
 * services into a single context object passed to addCmd exec handlers.
 */
import type { IDBObj, IGameTime } from "../world/types.ts";
import { gameClock } from "../world/game-clock.ts";
import type { IDBOBJ } from "../world/types.ts";
import type { IUrsamuSDK } from "./types.ts";
import { dbojs, hydrate } from "../world/dbobjs.ts";
import { evaluateLock } from "../world/locks.ts";
import { flags as flagsUtil } from "../world/flags.ts";
import { pickNameMatch } from "../world/name-match.ts";
import {
  attrFlagsOf,
  canEditObject,
  canSeeAttr,
  canSetAttr,
} from "../world/permissions.ts";
import {
  closeSocket,
  DBO,
  gameHooks,
  send,
  sendPayload,
  sessions,
  setConfig,
} from "@ursamu/core";
import "../events/types.ts";
import {
  center,
  divider,
  footer,
  header,
  ljust,
  resolveFormat,
  resolveFormatOr,
  resolveGlobalFormat,
  resolveGlobalFormatOr,
  rjust,
} from "../format/handlers.ts";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const toRaw = (o: IDBObj): IDBOBJ => ({
  id: o.id,
  flags: Array.from(o.flags).join(" "),
  data: { name: o.name, ...o.state },
  location: o.location || "",
} as unknown as IDBOBJ);

/**
 * Map plugin write paths from hydrate-facing `state.*` onto storage `data.*`.
 * Leaves other keys unchanged. Nested plain objects are not rewritten.
 */
export function rewriteStatePaths(data: unknown): unknown {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return data;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
    if (k === "state") {
      out["data"] = v;
    } else if (k.startsWith("state.")) {
      out["data." + k.slice("state.".length)] = v;
    } else {
      out[k] = v;
    }
  }
  return out;
}

/** Strip MUSH %c codes, truecolor <#rrggbb>, and raw ANSI. */
const stripSubs = (s: string) =>
  s
    .replace(/%c[a-zA-Z]/gi, "")
    .replace(/%[nrtbR]/gi, "")
    .replace(/<#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})>/g, "")
    .replace(/\x1b\[[0-9;]*m/g, "");

async function resolveActor(actorId: string): Promise<IDBObj> {
  if (!actorId || actorId === "#-1") {
    return { id: "#-1", flags: new Set<string>(), state: {}, contents: [] };
  }
  const raw = await dbojs.queryOne({ id: actorId });
  if (!raw) {
    return { id: actorId, flags: new Set<string>(), state: {}, contents: [] };
  }

  const actor = hydrate(raw);
  const contents = await dbojs.query({ location: actorId });
  actor.contents = contents.map(hydrate);
  return actor;
}

async function resolveRoom(
  roomId: string | undefined,
): Promise<
  IDBObj & { broadcast(msg: string, opts?: Record<string, unknown>): void }
> {
  const fallback = {
    id: "limbo",
    flags: new Set<string>(["room"]),
    state: {},
    contents: [],
    broadcast: () => {},
  };
  if (!roomId) return fallback;

  const raw = await dbojs.queryOne({ id: roomId });
  if (!raw) return fallback;

  const room = hydrate(raw);
  const contents = await dbojs.query({ location: roomId });
  room.contents = contents.map(hydrate);

  return {
    ...room,
    broadcast: (msg: string, opts?: Record<string, unknown>) => {
      const exclude = (opts?.exclude as string[]) ?? [];
      const reality = opts?.reality as string | undefined;
      /** Structured payload for web clients (e.g. chat bubbles). */
      const data = (opts?.data && typeof opts.data === "object")
        ? opts.data as Record<string, unknown>
        : null;
      const allSessions = sessions.list();
      room.contents
        .filter((o) => {
          if (!o.flags.has("connected") || exclude.includes(o.id)) {
            return false;
          }
          if (reality === undefined) return true;
          const plane = (o.state.reality as string | undefined) ?? "material";
          return plane === reality;
        })
        .forEach((o) => {
          const socketIds = allSessions
            .filter((s) =>
              ((s as unknown as Record<string, unknown>)
                .actorId as string | undefined) === o.id
            )
            .map((s) => s.socketId);
          for (const sid of socketIds) {
            const ct = sessions.get(sid)?.meta?.clientType;
            // Web chat UI: structured data only (no plain msg line)
            if (data && ct === "web") {
              const ui = (data as { ui?: { type?: string } }).ui;
              if (ui?.type === "chat") {
                sendPayload(sid, "", data);
              } else {
                sendPayload(sid, msg, data);
              }
            } else {
              send([sid], msg);
            }
          }
        });
    },
  };
}

async function canEdit(actor: IDBObj, target: IDBObj): Promise<boolean> {
  return canEditObject(actor, target);
}

async function targetFn(
  actor: IDBObj,
  query: string,
  _global?: boolean,
): Promise<IDBObj | undefined> {
  let q = query.trim();
  if (!q) return undefined;

  // TinyMUX *Name — global lookup by player/object name.
  let global = !!_global;
  if (q.startsWith("*")) {
    q = q.slice(1).trim();
    global = true;
    if (!q) return undefined;
  }

  const lowerQ = q.toLowerCase();
  if (lowerQ === "me" || lowerQ === "self") return actor;
  if (lowerQ === "here") {
    if (!actor.location) return undefined;
    return resolveRoom(actor.location);
  }

  // #dbref — numeric or slug object ids
  const hashMatch = q.match(/^#(.+)$/);
  if (hashMatch) {
    const raw = await dbojs.queryOne({ id: hashMatch[1] });
    if (raw) return hydrate(raw);
  }
  const idMatch = q.match(/^#?(\d+)$/);
  if (idMatch) {
    const raw = await dbojs.queryOne({ id: idMatch[1] });
    if (raw) return hydrate(raw);
  }

  // Room contents (players, things, exits — ;aliases on exits)
  const roomContents = actor.location
    ? await dbojs.query({ location: actor.location })
    : [];
  const inRoom = pickNameMatch(roomContents, q);
  if (inRoom) return hydrate(inRoom);

  // Self by moniker / name / alias
  if (
    pickNameMatch([{
      id: actor.id,
      name: actor.name,
      state: actor.state,
    }], q)
  ) {
    return actor;
  }

  // Inventory
  const invContents = await dbojs.query({ location: actor.id });
  const inInv = pickNameMatch(invContents, q);
  if (inInv) return hydrate(inInv);

  // Global: scan for name / ;alias / data.alias
  if (global) {
    const all = await dbojs.query({});
    const hit = pickNameMatch(all, q);
    if (hit) return hydrate(hit);
  }

  return undefined;
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

export async function createNativeSDK(
  socketId: string,
  actorId: string,
  cmd: { name: string; original?: string; args: string[]; switches?: string[] },
): Promise<IUrsamuSDK> {
  const me = await resolveActor(actorId);
  const here = await resolveRoom(me.location);
  const state: Record<string, unknown> = {};
  const sess = sessions.get(socketId);
  const clientType = (sess?.meta?.clientType as string | undefined) || "telnet";
  // Live NAWS overrides DB until persist lands (same session).
  const tw = sess?.meta?.termWidth;
  const th = sess?.meta?.termHeight;
  if (typeof tw === "number" && tw >= 40 && tw <= 250) {
    me.state = { ...me.state, termWidth: Math.trunc(tw) };
  }
  if (typeof th === "number" && th >= 1 && th <= 255) {
    me.state = { ...me.state, termHeight: Math.trunc(th) };
  }

  const u: IUrsamuSDK = {
    state,
    socketId,
    clientType,
    me,
    here,
    target: undefined,

    ui: {
      panel: (options: {
        type?: "header" | "list" | "grid" | "table" | "panel";
        title?: string;
        content: unknown;
        style?: string;
      }) => ({
        type: options.type ?? "panel",
        title: options.title,
        content: options.content,
        style: options.style,
      }),
      render: (tpl: string, data: Record<string, unknown>) =>
        tpl.replace(/\{\{(.+?)\}\}/g, (_, k) => String(data[k.trim()] ?? "")),
      /**
       * Structured UI for the web game client. Sent as WS payload
       * `{ msg, data: { ui } }`. Clients without a layout renderer
       * ignore `data.ui` and show `msg` (if any) as plain text.
       */
      layout: (options: {
        components: unknown[];
        meta?: Record<string, unknown>;
      }) => {
        if (!socketId) return;
        const ui = {
          type: "layout",
          components: options.components ?? [],
          meta: options.meta ?? {},
        };
        sendPayload(socketId, "", { ui });
      },
    },

    util: {
      /**
       * Prefer moniker (with color codes) over plain name for all FE/UI.
       * Order: state/data.moniker → MONIKER attr → name_color+name → name.
       */
      displayName: (obj: IDBObj, _actor: IDBObj) => {
        const bag = {
          ...((obj as { data?: Record<string, unknown> }).data ??
            {}),
          ...(obj.state ?? {}),
        } as Record<string, unknown>;
        let moniker = String(bag.moniker ?? "").trim();
        if (!moniker) {
          const attrs = (bag.attributes as
            | { name?: string; value?: string }[]
            | undefined) ?? [];
          const hit = attrs.find((a) =>
            String(a.name ?? "").toUpperCase() === "MONIKER"
          );
          moniker = String(hit?.value ?? "").trim();
        }
        if (moniker) {
          return moniker.split(";")[0]?.trim() || moniker;
        }
        const rawName = String(
          bag.name ?? obj.name ?? "Unknown",
        );
        const name = rawName.split(";")[0]?.trim() || rawName || "Unknown";
        const nameColor = String(bag.name_color ?? "").trim();
        if (nameColor && name.length > 0) {
          return `${nameColor}${name[0]}%cn%ch%cw${name.slice(1)}%cn`;
        }
        return name;
      },
      target: targetFn,
      center,
      ljust,
      rjust,
      header,
      divider,
      footer,
      template: (tpl: string, data?: Record<string, unknown>) => {
        if (!data) return tpl;
        return tpl.replace(/\{\{(.+?)\}\}/g, (_, k) => {
          const v = data[k.trim()];
          if (typeof v === "string") return v;
          if (Array.isArray(v)) return v.join(", ");
          if (v && typeof v === "object" && "value" in v) {
            return String((v as { value: unknown }).value);
          }
          return String(v ?? "");
        });
      },
      sprintf: (fmt: string, ...args: unknown[]) => {
        let i = 0;
        return fmt.replace(/%(-)?(\d+)?([sdifx%])/g, (_, left, width, type) => {
          if (type === "%") return "%";
          const a = args[i++];
          let val = "";
          if (type === "d" || type === "i") val = String(Math.trunc(Number(a)));
          else if (type === "f") val = String(Number(a));
          else if (type === "x") val = Number(a).toString(16);
          else val = String(a ?? "");

          if (width) {
            const w = parseInt(width, 10);
            const pad = w -
              val.replace(/%c[a-zA-Z]/g, "").replace(/%[nrtbR]/g, "").length;
            if (pad > 0) {
              if (left) val = val + " ".repeat(pad);
              else val = " ".repeat(pad) + val;
            }
          }
          return val;
        });
      },
      stripSubs,
      resolveFormat: async (target: IDBObj, slot: string, defaultArg: string) =>
        resolveFormat(u, target, slot, defaultArg),
      resolveFormatOr: async (
        target: IDBObj,
        slot: string,
        defaultArg: string,
        fallback: string,
      ) => resolveFormatOr(u, target, slot, defaultArg, fallback),
      resolveGlobalFormat: async (slot: string, defaultArg: string) =>
        resolveGlobalFormat(u, slot, defaultArg),
      resolveGlobalFormatOr: async (
        slot: string,
        defaultArg: string,
        fallback: string,
      ) => resolveGlobalFormatOr(u, slot, defaultArg, fallback),
    },

    db: {
      search: async (query: string | Record<string, unknown>) => {
        let q: Record<string, unknown>;
        if (typeof query === "string") {
          const t = query.trim();
          if (!t) return [];
          if (/^#?\d+$/.test(t)) {
            q = { id: t.replace(/^#/, "") };
          } else {
            const rx = new RegExp(
              `^${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
              "i",
            );
            q = { $or: [{ "data.name": rx }, { "data.alias": rx }] };
          }
        } else {
          q = query;
        }
        const results = await dbojs.query(q);
        return results.map(hydrate);
      },
      create: async (template: Partial<IDBObj>) => {
        const counter = await import("../world/dbobjs.ts");
        const rawFlags = Array.from(template.flags || new Set<string>()).join(
          " ",
        );
        const id = await counter.counters.atomicIncrement("objid").then((n) =>
          String(n)
        );
        await dbojs.create({
          id,
          flags: rawFlags,
          location: template.location,
          data: { name: template.name, ...template.state },
        } as IDBOBJ);
        const created = await dbojs.queryOne({ id });
        if (template.location) {
          await (gameHooks as unknown as {
            emit(e: string, p: unknown): Promise<void>;
          }).emit("object:moved", {
            objectId: id,
            from: null,
            to: template.location,
            cause: "create",
            actorId: me.id,
          });
        }
        return created
          ? hydrate(created)
          : { id, flags: new Set<string>(), state: {}, contents: [] };
      },
      destroy: async (id: string) => {
        const prev = await dbojs.queryOne({ id });
        const prevLocation = prev ? (prev.location ?? null) : null;
        await dbojs.delete({ id });
        await (gameHooks as unknown as {
          emit(e: string, p: unknown): Promise<void>;
        }).emit("object:moved", {
          objectId: id,
          from: prevLocation,
          to: null,
          cause: "destroy",
          actorId: me.id,
        });
      },
      modify: async (id: string, op: string, data: unknown) => {
        // Plugins often write "state.foo"; hydrate maps state ← data.
        // Rewrite state.* → data.* so persistence matches reads.
        await dbojs.modify(
          { id },
          op,
          rewriteStatePaths(data) as Partial<IDBOBJ>,
        );
      },
    },

    cmd,

    canEdit,

    send: (
      message: string,
      targetId?: string,
      options?: Record<string, unknown>,
    ) => {
      if (targetId && targetId !== socketId) {
        // targetId is a player DB ID — resolve to socket IDs via session store
        const socketIds = sessions.list()
          .filter((s) =>
            ((s as unknown as Record<string, unknown>).actorId as
              | string
              | undefined) === targetId
          )
          .map((s) => s.socketId);
        const dests = socketIds.length ? socketIds : [targetId];
        if (options && Object.keys(options).length > 0) {
          dests.forEach((d) => sendPayload(d, message, options));
        } else {
          send(dests, message);
        }
      } else {
        const dest = socketId;
        if (options && Object.keys(options).length > 0) {
          sendPayload(dest, message, options);
        } else {
          send([dest], message);
        }
      }
    },

    notify: async (
      actorId: string,
      message: string,
      _opts?: Record<string, unknown>,
    ) => {
      const allSessions = sessions.list();
      const socks = allSessions
        .filter((s) =>
          (s as unknown as Record<string, unknown>).actorId === actorId ||
          s.sessionId === actorId
        )
        .map((s) => s.socketId);
      if (socks.length === 0) return false;
      send(socks, message);
      return true;
    },

    broadcast: (message: string, opts?: Record<string, unknown>) => {
      (async () => {
        const liveActorId =
          ((sessions.get(socketId) as unknown as Record<string, unknown>)
            ?.actorId as string | undefined) ??
            actorId;
        let loc: string | undefined = me.location;
        if (liveActorId && liveActorId !== "#-1" && liveActorId !== actorId) {
          const liveActor = await dbojs.queryOne({ id: liveActorId });
          if (liveActor) loc = liveActor.location;
        }
        const liveRoom = await resolveRoom(loc);
        liveRoom.broadcast(message, opts);
      })().catch(console.error);
    },

    execute: async (command: string) => {
      const { cmds } = await import("./addCmd.ts");
      const rawMsg = command.trim();
      // Re-read actorId from the live session — login() may have updated it
      // after the SDK was constructed (e.g. execCreate / execConnect).
      const liveActorId =
        ((sessions.get(socketId) as unknown as Record<string, unknown>)
          ?.actorId as string | undefined) ??
          actorId;
      const { dbojs: db2, hydrate: hy2 } = await import("../world/dbobjs.ts");
      const rawActor2 = liveActorId
        ? await db2.queryOne({ id: liveActorId })
        : null;
      const actor2 = rawActor2 ? hy2(rawActor2) : me;
      for (const c of cmds) {
        const match = rawMsg.match(c.pattern);
        if (!match) continue;
        const ok = await evaluateLock(c.lock || "", actor2, actor2);
        if (!ok) break;
        const eu = await createNativeSDK(socketId, liveActorId, {
          name: c.name,
          original: command,
          args: match.slice(1),
        });
        await (c.exec(eu) as Promise<void>)?.catch(console.error);
        return;
      }
    },

    force: async (command: string) => {
      const rawMsg = command.trim();
      const { cmds } = await import("./addCmd.ts");
      for (const c of cmds) {
        const match = rawMsg.match(c.pattern);
        if (!match) continue;
        const eu = await createNativeSDK(socketId, actorId, {
          name: c.name,
          original: command,
          args: match.slice(1),
        });
        await (c.exec(eu) as Promise<void>)?.catch(console.error);
        return;
      }
    },

    forceAs: async (targetId: string, command: string) => {
      const { cmds } = await import("./addCmd.ts");
      const rawMsg = command.trim();
      for (const c of cmds) {
        const match = rawMsg.match(c.pattern);
        if (!match) continue;
        const eu = await createNativeSDK(`forceAs:${targetId}`, targetId, {
          name: c.name,
          original: command,
          args: match.slice(1),
        });
        await (c.exec(eu) as Promise<void>)?.catch(console.error);
        return;
      }
    },

    teleport: async (targetStr: string, destination: string) => {
      const { moveObject } = await import("../world/move.ts");
      await moveObject({
        targetId: targetStr,
        destinationId: destination,
        cause: "teleport",
        actorId: me.id,
        look: true,
      });
    },

    checkLock: async (target: string | IDBObj, lock: string) => {
      const targetId = typeof target === "string" ? target : target.id;
      const tarObj = await dbojs.queryOne({ id: targetId });
      if (!tarObj) return false;
      return evaluateLock(lock, me, hydrate(tarObj));
    },

    auth: {
      verify: async (name: string, password: string) => {
        const cleaned = name.trim();
        const esc = cleaned.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const rx = new RegExp(`^${esc}$`, "i");
        const conditions: Record<string, unknown>[] = [
          { "data.name": rx },
          { "data.alias": rx },
        ];
        const dbrefMatch = cleaned.match(/^#?(\d+)$/);
        if (dbrefMatch) {
          conditions.push({ id: dbrefMatch[1] });
        }
        const player = await dbojs.queryOne({
          $and: [
            { flags: /player/i },
            { $or: conditions },
          ],
        });
        if (!player || !player.data?.password) return false;
        const stored = String(player.data.password);
        // bcrypt hashes ($2a$ / $2b$ / $2y$); legacy create used plaintext.
        if (/^\$2[aby]\$/.test(stored)) {
          const bcrypt = await import("bcrypt");
          const compare = bcrypt.compare ??
            (bcrypt as unknown as {
              default: { compare: typeof bcrypt.compare };
            }).default.compare;
          const ok = await compare(password, stored);
          return ok ? hydrate(player) : false;
        }
        if (stored !== password) return false;
        // Upgrade legacy plaintext on successful telnet connect
        try {
          const bcrypt = await import("bcrypt");
          const hashFn = bcrypt.hash ??
            (bcrypt as unknown as {
              default: { hash: typeof bcrypt.hash };
            }).default.hash;
          const hashed = await hashFn(password, 10);
          await dbojs.modify({ id: player.id }, "$set", {
            "data.password": hashed,
          } as Partial<IDBOBJ>);
          player.data.password = hashed;
        } catch {
          /* best-effort */
        }
        return hydrate(player);
      },
      login: async (id: string) => {
        const playerResult = await dbojs.queryOne({ id });
        if (!playerResult) return;
        const session = sessions.get(socketId);
        if (session) {
          // Update session actorId
          ((session as unknown) as Record<string, unknown>).actorId = id;
        }
        const fstr = flagsUtil.set(
          playerResult.flags,
          playerResult.data || {},
          "connected",
        );
        await dbojs.modify({ id }, "$set", {
          flags: fstr.tags,
          "data.lastCommand": Date.now(),
        } as Partial<IDBOBJ>);
        const { hooks } = await import("../events/hooks.ts");
        await hooks.aconnect(playerResult, socketId);
      },
      hash: async (password: string) => {
        const bcrypt = await import("bcrypt");
        const hashFn = bcrypt.hash ??
          (bcrypt as unknown as { default: typeof bcrypt }).default.hash;
        return hashFn(password, 10);
      },
      setPassword: async (id: string, password: string) => {
        const bcrypt = await import("bcrypt");
        const hashFn = bcrypt.hash ??
          (bcrypt as unknown as { default: typeof bcrypt }).default.hash;
        const hashed = await hashFn(password, 10);
        await dbojs.modify(
          { id },
          "$set",
          { "data.password": hashed } as Partial<IDBOBJ>,
        );
      },
    },

    sys: {
      setConfig: async (key: string, value: unknown) => {
        setConfig(key, value);
        await Promise.resolve();
      },
      disconnect: async (id: string) => {
        const session = sessions.get(id);
        if (
          session &&
          typeof ((session as unknown) as Record<string, unknown>).close ===
            "function"
        ) {
          (((session as unknown) as Record<string, unknown>).close as () =>
            void)();
        }
        await Promise.resolve();
      },
      reboot: async (opts?: { update?: boolean; branch?: string }) => {
        const { runCodebaseUpdate } = await import(
          "../sys/codebase-update.ts"
        );
        const withUpdate = opts?.update !== false;
        if (withUpdate) {
          const result = await runCodebaseUpdate({
            branch: opts?.branch ?? "",
          });
          // Only soft-reboot when cache is warm — leave game up
          // on pull/bump/cache failure.
          if (!result.ok || !result.cached) {
            throw new Error(
              "codebase update failed (game left running)",
            );
          }
        }
        // Close PGlite before exit so the next process can open the DB.
        // Exit 75 → main-loop soft reboot; telnet sidecar stays up.
        const { markSoftReboot } = await import("../sys/reboot-flag.ts");
        markSoftReboot();
        setTimeout(async () => {
          try {
            await DBO.close();
          } catch { /* best-effort */ }
          Deno.exit(75);
        }, 500);
        await Promise.resolve();
      },
      shutdown: async () => {
        setTimeout(async () => {
          try {
            await DBO.close();
          } catch { /* best-effort */ }
          Deno.exit(0);
        }, 500);
        await Promise.resolve();
      },
      uptime: () => Promise.resolve(performance.now()),
      update: async (branch?: string) => {
        const { runCodebaseUpdate } = await import(
          "../sys/codebase-update.ts"
        );
        const result = await runCodebaseUpdate({
          branch: branch ?? "",
        });
        if (!result.ok || !result.cached) {
          throw new Error(
            "codebase update failed (game left running)",
          );
        }
        const { markSoftReboot } = await import("../sys/reboot-flag.ts");
        markSoftReboot();
        setTimeout(async () => {
          try {
            await DBO.close();
          } catch { /* best-effort */ }
          Deno.exit(75);
        }, 500);
      },
      gameTime: async () => gameClock.now(),
      setGameTime: async (t: IGameTime) => {
        gameClock.set(t);
      },
    },

    chan: {
      join: async (channelName: string, alias: string) => {
        const { chans, dbojs } = await import("../world/dbobjs.ts");
        const all = await chans.query({});
        const channel = all.find(
          (c) =>
            c.name.toLowerCase() === channelName.toLowerCase() ||
            c.id.toLowerCase() === channelName.toLowerCase(),
        );
        if (!channel) throw new Error(`No channel named "${channelName}".`);

        const playerObj = await dbojs.queryOne({ id: me.id });
        if (!playerObj) return;

        playerObj.data ||= {};
        playerObj.data.channels ||= [];
        const chs = playerObj.data.channels as Array<{
          id: string;
          channel: string;
          alias: string;
          active: boolean;
        }>;

        const existingIdx = chs.findIndex(
          (c) => c.channel.toLowerCase() === channel.name.toLowerCase(),
        );
        const entry = {
          id: channel.id,
          channel: channel.name,
          alias,
          active: true,
        };
        if (existingIdx >= 0) {
          chs[existingIdx] = entry;
        } else {
          chs.push(entry);
        }

        await dbojs.modify(
          { id: me.id },
          "$set",
          { "data.channels": chs } as unknown as Partial<IDBOBJ>,
        );

        const { sessions, rooms } = await import("@ursamu/core");
        const playerSessions = sessions.list().filter(
          (s) => s.sessionId === me.id || (s as any).actorId === me.id,
        );
        for (const s of playerSessions) {
          rooms.join(s.socketId, channel.name);
        }
      },

      leave: async (alias: string) => {
        const { dbojs } = await import("../world/dbobjs.ts");
        const playerObj = await dbojs.queryOne({ id: me.id });
        if (!playerObj || !playerObj.data?.channels) return;

        const chs = playerObj.data.channels as Array<{
          id: string;
          channel: string;
          alias: string;
          active: boolean;
        }>;
        const found = chs.find((c) => c.alias === alias);
        if (!found) return;

        const updated = chs.filter((c) => c.alias !== alias);
        await dbojs.modify(
          { id: me.id },
          "$set",
          { "data.channels": updated } as unknown as Partial<IDBOBJ>,
        );

        const { sessions, rooms } = await import("@ursamu/core");
        const playerSessions = sessions.list().filter(
          (s) => s.sessionId === me.id || (s as any).actorId === me.id,
        );
        for (const s of playerSessions) {
          rooms.leave(s.socketId, found.channel);
        }
      },

      list: async () => {
        const { chans } = await import("../world/dbobjs.ts");
        return chans.query({});
      },

      create: async (
        name: string,
        options?: { header?: string; lock?: string; hidden?: boolean },
      ) => {
        const { chans } = await import("../world/dbobjs.ts");
        const id = name.toLowerCase();
        const existing = await chans.queryOne({ id });
        if (existing) {
          return { error: `Channel "${name}" already exists.` };
        }
        const created = {
          id,
          name,
          header: options?.header || `[${name.toUpperCase()}]`,
          lock: options?.lock || "",
          hidden: !!options?.hidden,
          owner: me.id,
        };
        await chans.create(created);
        return created;
      },

      destroy: async (name: string) => {
        const { chans, dbojs } = await import("../world/dbobjs.ts");
        const id = name.toLowerCase();
        const existing = await chans.queryOne({ id });
        if (!existing) {
          return { error: `Channel "${name}" not found.` };
        }
        await chans.delete({ id });

        // Remove from all players
        const players = await dbojs.query({
          "data.channels": { $exists: true },
        });
        for (const player of players) {
          const chs = (player.data?.channels || []) as Array<{
            channel: string;
          }>;
          const filtered = chs.filter(
            (c) => c.channel.toLowerCase() !== name.toLowerCase(),
          );
          if (filtered.length !== chs.length) {
            await dbojs.modify(
              { id: player.id },
              "$set",
              { "data.channels": filtered } as unknown as Partial<IDBOBJ>,
            );
          }
        }
        return { ok: true };
      },

      set: async (name: string, options: Record<string, unknown>) => {
        const { chans } = await import("../world/dbobjs.ts");
        const id = name.toLowerCase();
        const existing = await chans.queryOne({ id });
        if (!existing) {
          return { error: `Channel "${name}" not found.` };
        }
        const update: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(options)) {
          update[k] = v;
        }
        await chans.modify({ id }, "$set", update);
        return { ok: true };
      },

      history: async (name: string, limit = 20) => {
        const { chanHistory } = await import("../world/dbobjs.ts");
        const all = await chanHistory.query({ chanName: name });
        return all
          .sort((a: any, b: any) => b.timestamp - a.timestamp)
          .slice(0, limit);
      },
    },

    attr: {
      get: async (id: string, name: string): Promise<string | null> => {
        const obj = await dbojs.queryOne({ id });
        if (!obj) return null;
        const fl = attrFlagsOf({ data: obj.data }, name);
        if (!canSeeAttr(me.flags, name, fl)) return null;
        const attrs = (obj.data?.attributes as
          | Array<{ name: string; value: string }>
          | undefined) || [];
        const found = attrs.find(
          (a) => a.name.toUpperCase() === name.toUpperCase(),
        );
        if (found) return found.value ?? null;
        // Flat data.* attrs (builder @set style)
        const flat = obj.data?.[name] ?? obj.data?.[name.toLowerCase()];
        return typeof flat === "string" ? flat : null;
      },
      set: async (
        id: string,
        name: string,
        value: string,
        type = "attribute",
      ): Promise<void> => {
        const obj = await dbojs.queryOne({ id });
        if (!obj) return;
        const tar = hydrate(obj);
        const fl = attrFlagsOf({ data: obj.data }, name);
        if (!(await canEditObject(me, tar))) return;
        if (!canSetAttr(me.flags, name, fl)) return;
        obj.data ||= {};
        const attrs = (obj.data.attributes as Array<{
          name: string;
          value: string;
          type?: string;
          setter?: string;
        }>) || [];
        const idx = attrs.findIndex(
          (a) => a.name.toUpperCase() === name.toUpperCase(),
        );
        const entry = {
          name: name.toUpperCase(),
          value,
          type,
          setter: me.id,
        };
        if (idx >= 0) attrs[idx] = entry;
        else attrs.push(entry);
        await dbojs.modify(
          { id },
          "$set",
          { "data.attributes": attrs } as unknown as Partial<IDBOBJ>,
        );
      },
      clear: async (id: string, name: string): Promise<boolean> => {
        const obj = await dbojs.queryOne({ id });
        if (!obj) return false;
        const tar = hydrate(obj);
        const fl = attrFlagsOf({ data: obj.data }, name);
        if (!(await canEditObject(me, tar))) return false;
        if (!canSetAttr(me.flags, name, fl)) return false;
        const attrs =
          (obj.data?.attributes as Array<{ name: string }> | undefined) ||
          [];
        const filtered = attrs.filter(
          (a) => a.name.toUpperCase() !== name.toUpperCase(),
        );
        if (filtered.length === attrs.length) return false;
        await dbojs.modify(
          { id },
          "$set",
          { "data.attributes": filtered } as unknown as Partial<IDBOBJ>,
        );
        return true;
      },
    },

    setFlags: async (target: string | IDBObj, flagStr: string) => {
      const targetId = typeof target === "string" ? target : target.id;
      const tarObj = await dbojs.queryOne({ id: targetId });
      if (!tarObj) return;
      const result = flagsUtil.set(tarObj.flags, tarObj.data || {}, flagStr);
      await dbojs.modify(
        { id: targetId },
        "$set",
        { flags: result.tags } as Partial<IDBOBJ>,
      );
    },

    trigger: async (targetStr: string, attr: string, args?: string[]) => {
      const tarObj = await dbojs.queryOne({ id: targetStr });
      if (!tarObj) return;
      const { getAttribute } = await import(
        "../world/get-attribute.ts"
      );
      const attrData = await getAttribute(tarObj, attr);
      if (!attrData) return;
      const { runSoftcodeSimple } = await import(
        "../softcode/engine.ts"
      );
      await runSoftcodeSimple(attrData.value, {
        actorId: actorId,
        executorId: tarObj.id,
        args: args || [],
        socketId,
      });
    },

    eval: async (
      targetStr: string,
      attr: string,
      args?: string[],
    ): Promise<string> => {
      let tarObj = await dbojs.queryOne({ id: targetStr });
      if (!tarObj) {
        tarObj = (await dbojs.queryOne({
          "data.name": new RegExp(
            `^${targetStr.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
            "i",
          ),
        })) || undefined;
      }
      if (!tarObj) return "";
      const { getAttribute } = await import(
        "../world/get-attribute.ts"
      );
      const attrData = await getAttribute(tarObj, attr);
      if (!attrData) return "";
      const { runSoftcodeSimple } = await import(
        "../softcode/engine.ts"
      );
      const result = await runSoftcodeSimple(attrData.value, {
        actorId: actorId,
        executorId: tarObj.id,
        args: args || [],
        socketId,
      });
      return result != null ? String(result) : "";
    },

    evalString: async (str: string): Promise<string> => {
      if (!str) return "";
      if (!me.id || me.id === "#-1") return str;
      try {
        const { runSoftcodeSimple } = await import(
          "../softcode/engine.ts"
        );
        return await runSoftcodeSimple(str, {
          actorId: me.id,
          executorId: me.id,
          args: [],
          socketId,
        });
      } catch (e: unknown) {
        console.error("[evalString]", e);
        const { formatEvalError } = await import(
          "../softcode/eval-errors.ts"
        );
        return formatEvalError(e);
      }
    },

    text: {
      read: async (_id: string) => "",
      set: async (_id: string, _content: string) => {},
    },

    events: {
      emit: async (_event: string, _data: unknown) => {
        await Promise.resolve();
      },
      on: (_event: string, _handler: string) => Promise.resolve(""),
    },
  };

  return u;
}

// Wire session:auth → decode JWT → set session.actorId so disconnect/cid
// lookup works. Fail closed: invalid/expired tokens drop the socket with a
// clear message so clients are not left "connected but not logged in".
// This runs once at module-load time (side-effect).
import { verifyToken } from "@ursamu/core";
import { REAUTH_FAIL_MSG } from "../session/reauth.ts";

async function failReauth(socketId: string, reason: string): Promise<void> {
  console.error(`[session:auth] Re-authentication failed: ${reason}`);
  try {
    sendPayload(socketId, REAUTH_FAIL_MSG, { quit: true, auth: false });
  } catch {
    /* socket may already be gone */
  }
  closeSocket(socketId);
}

gameHooks.on("session:auth", async (e) => {
  try {
    const payload = await verifyToken(e.sessionId);
    const userId = payload.id as string;
    if (!userId) {
      await failReauth(e.socketId, "token missing id");
      return;
    }
    const session = sessions.get(e.socketId);
    if (session) {
      ((session as unknown) as Record<string, unknown>).actorId = userId;
    }
    const player = await dbojs.queryOne({ id: userId });
    if (!player) {
      await failReauth(e.socketId, `player ${userId} not found`);
      return;
    }
    const fstr = flagsUtil.set(player.flags, player.data || {}, "connected");
    await dbojs.modify(
      { id: userId },
      "$set",
      { flags: fstr.tags } as Partial<IDBOBJ>,
    );
    // Ensure reconnect marker for presence hooks + index actorId.
    sessions.setActorId(e.socketId, userId);
    const sess = sessions.get(e.socketId) as
      | { meta?: Record<string, unknown> }
      | undefined;
    if (sess) {
      sess.meta = { ...(sess.meta ?? {}), reconnect: true, reauth: true };
    }
    // Mint a fresh long-lived token so the next soft-reboot still reauths.
    let tokenOut: string | undefined;
    try {
      const { createToken } = await import("@ursamu/core");
      tokenOut = await createToken({ id: userId });
    } catch {
      /* keep old token */
    }
    // Tell the client who they are so telnet can restore cid + look.
    sendPayload(e.socketId, "", {
      cid: userId,
      auth: true,
      ...(tokenOut ? { token: tokenOut } : {}),
    });
    const { hooks } = await import("../events/hooks.ts");
    // JWT restore after soft-reboot — not a fresh connect.
    await hooks.aconnect(player, e.socketId, { reauth: true });
  } catch (err) {
    await failReauth(e.socketId, String(err));
  }
});
