/// <reference no-default-lib="true" />
/// <reference lib="deno.worker" />

/**
 * Worker script for the UrsaMU Scripting Engine.
 * Supports ESM-style scripts: export default async (u) => { ... }
 *
 * This file runs inside a Web Worker — NO imports from the main package.
 * All SDK types are declared inline.
 */
interface IDBObj {
  id: string;
  name?: string;
  location?: string;
  flags: Set<string>;
  state: Record<string, unknown>;
  contents: IDBObj[];
}

interface IGameTime {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

interface IMail {
  id?: string;
  from?: string;
  to?: string;
  subject?: string;
  body?: string;
  read?: boolean;
  timestamp?: number;
}

interface SDKDBObj extends IDBObj {
  broadcast?: (message: string, options?: Record<string, unknown>) => void;
}

interface IUrsamuSDK {
  state: Record<string, unknown>;
  me: IDBObj;
  here: IDBObj;
  target?: IDBObj;
  ui: {
    panel(options: unknown): unknown;
    render(template: string, data: Record<string, unknown>): string;
    layout(options: unknown): void;
  };
  util: {
    displayName(obj: IDBObj, actor: IDBObj): string;
    target(actor: IDBObj, query: string): Promise<IDBObj | undefined>;
    renderHeader(title: string, width?: number): Promise<string>;
    renderDivider(label: string | null, width?: number): Promise<string>;
    renderFooter(width?: number): Promise<string>;
    [key: string]: unknown;
  };
  db: {
    search(query: string | Record<string, unknown>): Promise<IDBObj[]>;
    create(template: Partial<IDBObj>): Promise<IDBObj>;
    destroy(id: string): Promise<void>;
    modify(id: string, op: string, data: unknown): Promise<void>;
  };
  cmd: {
    name: string;
    original?: string;
    args: string[];
    switches?: string[];
  };
  canEdit(actor: IDBObj, target: IDBObj): boolean;
  send(
    message: string,
    target?: string,
    options?: Record<string, unknown>,
  ): void;
  notify(
    actorId: string,
    message: string,
    options?: Record<string, unknown>,
  ): Promise<boolean>;
  broadcast(message: string, options?: Record<string, unknown>): void;
  execute(command: string): void;
  force(command: string): void;
  forceAs(targetId: string, command: string): Promise<void>;
  eval(targetStr: string, attr: string, args?: string[]): Promise<string>;
  evalString(str: string): Promise<string>;
  teleport(target: string, destination: string): void;
  checkLock(target: string | IDBObj, lock: string): Promise<boolean>;
  auth: {
    verify(name: string, password: string): Promise<boolean>;
    login(id: string): Promise<void>;
    hash(password: string): Promise<string>;
    setPassword(id: string, password: string): Promise<void>;
  };
  sys: {
    setConfig(key: string, value: unknown): Promise<void>;
    disconnect(id: string): Promise<void>;
    reboot(opts?: { update?: boolean; branch?: string }): Promise<void>;
    shutdown(): Promise<void>;
    uptime(): Promise<number>;
    update(branch?: string): Promise<void>;
    gameTime(): Promise<IGameTime>;
    setGameTime(t: IGameTime): Promise<void>;
  };
  chan: {
    join(channel: string, alias: string): Promise<void>;
    leave(alias: string): Promise<void>;
    list(): Promise<unknown[]>;
    create(
      name: string,
      options?: { header?: string; lock?: string; hidden?: boolean },
    ): Promise<unknown>;
    destroy(name: string): Promise<unknown>;
    set(
      name: string,
      options: {
        header?: string;
        lock?: string;
        hidden?: boolean;
        masking?: boolean;
        logHistory?: boolean;
        historyLimit?: number;
      },
    ): Promise<unknown>;
    history(
      name: string,
      limit?: number,
    ): Promise<
      { id: string; playerName: string; message: string; timestamp: number }[]
    >;
  };
  mail: {
    send(mail: Partial<IMail>): Promise<void>;
    read(query: Record<string, unknown>): Promise<IMail[]>;
    delete(id: string): Promise<void>;
    modify(
      query: Record<string, unknown>,
      operator: string,
      update: Record<string, unknown>,
    ): Promise<void>;
  };
  attr: {
    get(id: string, name: string): Promise<string | null>;
    set(id: string, name: string, value: string, type?: string): Promise<void>;
    clear(id: string, name: string): Promise<boolean>;
  };
  setFlags(target: string | IDBObj, flags: string): Promise<void>;
  trigger(target: string, attr: string, args?: string[]): Promise<void>;
  text: {
    read(id: string): Promise<string>;
    set(id: string, content: string): Promise<void>;
  };
  events: {
    emit(
      event: string,
      data: unknown,
      context?: Record<string, unknown>,
    ): Promise<void>;
    on(event: string, handler: string): Promise<string>;
  };
}

let msgId = 0;
const pending = new Map<number, (value: unknown) => void>();

const request = <T>(
  type: string,
  payload: Record<string, unknown>,
): Promise<T> => {
  const id = msgId++;
  return new Promise((resolve) => {
    pending.set(id, resolve as (value: unknown) => void);
    self.postMessage({ type, msgId: id, ...payload });
  });
};

/** Hydrate a raw DB/SDK object, converting flags strings/arrays to Sets. */
const hydrateSDKObject = (obj: unknown): IDBObj => {
  const raw = obj as Record<string, unknown>;
  if (raw) {
    if (!(raw.flags instanceof Set)) {
      raw.flags = new Set(
        Array.isArray(raw.flags)
          ? (raw.flags as string[])
          : typeof raw.flags === "string"
          ? (raw.flags as string).split(" ").filter(Boolean)
          : [],
      );
    }
    raw.state = (raw.state as Record<string, unknown>) || {};
    if (raw.contents) {
      raw.contents = (raw.contents as unknown[]).map(hydrateSDKObject);
    }
  }
  return raw as unknown as IDBObj;
};

// --- Formatting utilities available via u.util ---

const _padStr = (
  str: string,
  width: number,
  align: string,
  fill = " ",
): string => {
  const s = String(str);
  const len = s.length;
  if (len >= width) return s.slice(0, width);
  const pad = width - len;
  if (align === "right") return fill.repeat(pad) + s;
  if (align === "center") {
    const left = Math.floor(pad / 2);
    const right = pad - left;
    return fill.repeat(left) + s + fill.repeat(right);
  }
  return s + fill.repeat(pad);
};

const _getRawVal = (raw: unknown, idx: number): string => {
  if (Array.isArray(raw)) return idx < raw.length ? String(raw[idx]) : "";
  if (raw && typeof raw === "object" && "value" in raw) {
    const v = (raw as { value: unknown }).value;
    return Array.isArray(v)
      ? (idx < v.length ? String(v[idx]) : "")
      : String(v);
  }
  return raw != null ? String(raw) : "";
};

const _getRawAlign = (raw: unknown): string => {
  if (raw && typeof raw === "object" && !Array.isArray(raw) && "align" in raw) {
    return String((raw as { align: unknown }).align);
  }
  return "left";
};

const ljust = (str = "", width: number, fill = " "): string =>
  _padStr(str, width, "left", fill);
const rjust = (str = "", width: number, fill = " "): string =>
  _padStr(str, width, "right", fill);
const center = (str = "", width: number, fill = " "): string =>
  _padStr(str, width, "center", fill);

// Local fallbacks used only if host RPC is unavailable (should not happen
// in production — util:layout is handled by the main-thread sandbox).
const _localHeader = (str = "", filler = "=", width = 78): string => {
  const rule = filler.repeat(width);
  if (!str) return rule;
  return `${rule}\n${center(`%cy${str}%cn`, width)}\n${rule}`;
};
const _localDivider = (str = "", filler = "-", width = 78): string => {
  const rule = filler.repeat(width);
  if (!str) return rule;
  return `\n%cy${str}%cn\n${rule}`;
};
const _localFooter = (str = "", filler = "=", width = 78): string => {
  const rule = filler.repeat(width);
  if (!str) return rule;
  return `${rule}\n${center(`%cy${str}%cn`, width)}\n${rule}`;
};

/** Strip MUSH %c codes, truecolor <#rrggbb>, and raw ANSI escapes. */
const stripSubs = (str = ""): string =>
  // deno-lint-ignore no-control-regex
  str
    .replace(/%c[a-zA-Z]/g, "")
    .replace(/%[nrtbR]/g, "")
    .replace(/<#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})>/g, "")
    .replace(/\x1b\[[0-9;]*m/g, "");

const sprintf = (fmt: string, ...args: unknown[]): string => {
  let i = 0;
  return fmt.replace(
    /%([+\- ]?)(\d*)(?:\.(\d+))?([sdifebotxX%])/g,
    (_, flag: string, width: string, prec: string, spec: string) => {
      if (spec === "%") return "%";
      const arg = args[i++];
      let s: string;
      switch (spec) {
        case "s":
          s = String(arg ?? "");
          break;
        case "d":
        case "i":
          s = String(Math.trunc(Number(arg)));
          break;
        case "f":
          s = prec !== undefined
            ? Number(arg).toFixed(Number(prec))
            : String(Number(arg));
          break;
        case "e":
          s = prec !== undefined
            ? Number(arg).toExponential(Number(prec))
            : Number(arg).toExponential();
          break;
        case "b":
          s = Number(arg).toString(2);
          break;
        case "o":
          s = Number(arg).toString(8);
          break;
        case "x":
          s = Number(arg).toString(16);
          break;
        case "X":
          s = Number(arg).toString(16).toUpperCase();
          break;
        case "t":
          s = String(Boolean(arg));
          break;
        default:
          s = String(arg ?? "");
      }
      const w = Number(width);
      if (w > s.length) {
        return flag === "-"
          ? s + " ".repeat(w - s.length)
          : " ".repeat(w - s.length) + s;
      }
      return s;
    },
  );
};

const template = (
  str: string,
  data?: Record<
    string,
    string | string[] | {
      value: string | string[];
      align?: "left" | "right" | "center";
    }
  >,
): string => {
  if (!data) return str;
  let maxRows = 1;
  for (const v of Object.values(data)) {
    if (Array.isArray(v)) maxRows = Math.max(maxRows, v.length);
    else if (
      v && typeof v === "object" && "value" in v && Array.isArray(v.value)
    ) {
      maxRows = Math.max(maxRows, v.value.length);
    }
  }
  const processRow = (rowIdx: number) =>
    str.replace(
      /\[([A-Z])\1*\]|\[([a-z])\2*\]|([a-z])\3+/g,
      (
        match: string,
        ucKey: string,
        lcBracketed: string,
        lcNoBracket: string,
      ) => {
        if (ucKey) {
          const width = match.length - 2;
          const raw = data[ucKey];
          return "[" +
            _padStr(_getRawVal(raw, rowIdx), width, _getRawAlign(raw)) + "]";
        } else if (lcBracketed) {
          const width = match.length;
          const raw = data[lcBracketed];
          return _padStr(_getRawVal(raw, rowIdx), width, _getRawAlign(raw));
        } else {
          const width = match.length;
          const raw = data[lcNoBracket];
          return _padStr(_getRawVal(raw, rowIdx), width, _getRawAlign(raw));
        }
      },
    );
  const rows: string[] = [];
  for (let i = 0; i < maxRows; i++) rows.push(processRow(i));
  return rows.join("\n");
};

// --- End formatting utilities ---

const createStateProxy = (
  initialState: Record<string, unknown>,
  onPatch: (prop: string, value: unknown) => void,
) => {
  return new Proxy(initialState || {}, {
    set(target, prop, value) {
      if (typeof prop === "string") {
        target[prop] = value;
        onPatch(prop, value);
        return true;
      }
      return false;
    },
  });
};

self.onmessage = async (e: MessageEvent) => {
  if (!e.data) return;

  if (e.data.type === "response") {
    const resolve = pending.get(e.data.msgId);
    if (resolve) {
      resolve(e.data.data);
      pending.delete(e.data.msgId);
    }
    return;
  }

  const { code, sdk: sdkData = {} } = e.data;

  const u: IUrsamuSDK = {
    state: createStateProxy(
      sdkData.state,
      (p: string, v: unknown) =>
        self.postMessage({ type: "patch", prop: p, value: v }),
    ),
    me: hydrateSDKObject(sdkData.me),
    here: {
      ...(hydrateSDKObject(sdkData.here) as SDKDBObj),
      broadcast: (msg: string, options?: Record<string, unknown>) =>
        self.postMessage({
          type: "room:broadcast",
          room: (sdkData.here as IDBObj)?.id,
          message: msg,
          exclude: options?.exclude,
          data: options,
        }),
    } as IDBObj,
    target: sdkData.target
      ? ({
        ...(hydrateSDKObject(sdkData.target) as SDKDBObj),
        broadcast: (msg: string, options?: Record<string, unknown>) =>
          self.postMessage({
            type: "broadcast",
            message: msg,
            target: (sdkData.target as IDBObj).id,
            data: options,
          }),
      } as IDBObj)
      : undefined,
    ui: {
      panel: (opt: unknown) => opt,
      render: (tpl: string, ctx: Record<string, unknown>) =>
        tpl.replace(/\{\{(.+?)\}\}/g, (_, k) => String(ctx[k.trim()] || "")),
      layout: (opt: unknown) => self.postMessage({ type: "result", data: opt }),
    },
    util: {
      displayName: (o: IDBObj) =>
        (o.state?.moniker as string) || (o.state?.name as string) ||
        (o.name as string) || "Unknown",
      target: async (actor: IDBObj, query: string) => {
        const result = await request<IDBObj | undefined>("util:target", {
          actor: actor.id,
          query,
        });
        return result ? hydrateSDKObject(result) : undefined;
      },
      center,
      ljust,
      rjust,
      // Host-side layout honors game.layout.* mushcode templates.
      header: (
        str = "",
        filler = "=",
        width = 78,
      ): Promise<string> =>
        request<string>("util:layout", {
          slot: "header",
          label: str,
          filler,
          width,
        }).catch(() => _localHeader(str, filler, width)),
      divider: (
        str = "",
        filler = "-",
        width = 78,
      ): Promise<string> =>
        request<string>("util:layout", {
          slot: "divider",
          label: str,
          filler,
          width,
        }).catch(() => _localDivider(str, filler, width)),
      footer: (
        str = "",
        filler = "=",
        width = 78,
      ): Promise<string> =>
        request<string>("util:layout", {
          slot: "footer",
          label: str,
          filler,
          width,
        }).catch(() => _localFooter(str, filler, width)),
      template,
      sprintf,
      stripSubs,
      parseDesc: (desc: string, actor: IDBObj, tgt: IDBObj) => {
        const ser = (o: IDBObj & { broadcast?: unknown }) => {
          const { broadcast: _b, ...rest } = o;
          void _b;
          return rest;
        };
        return request<string>("util:parseDesc", {
          desc,
          actor: ser(actor),
          target: ser(tgt),
        });
      },
      resolveFormat: (tgt: IDBObj, slot: string, defaultArg: string) =>
        request<string | null>("util:resolveFormat", {
          target: { id: tgt.id },
          slot,
          defaultArg: defaultArg ?? "",
          actorId: sdkData.id,
          socketId: sdkData.socketId,
        }),
      resolveFormatOr: (
        tgt: IDBObj,
        slot: string,
        defaultArg: string,
        fallback: string,
      ) =>
        request<string>("util:resolveFormatOr", {
          target: { id: tgt.id },
          slot,
          defaultArg: defaultArg ?? "",
          fallback: fallback ?? "",
          actorId: sdkData.id,
          socketId: sdkData.socketId,
        }),
      resolveGlobalFormat: (slot: string, defaultArg: string) =>
        request<string | null>("util:resolveGlobalFormat", {
          slot,
          defaultArg: defaultArg ?? "",
          actorId: sdkData.id,
          socketId: sdkData.socketId,
        }),
      resolveGlobalFormatOr: (
        slot: string,
        defaultArg: string,
        fallback: string,
      ) =>
        request<string>("util:resolveGlobalFormatOr", {
          slot,
          defaultArg: defaultArg ?? "",
          fallback: fallback ?? "",
          actorId: sdkData.id,
          socketId: sdkData.socketId,
        }),
      renderHeader: (title: string, width?: number) =>
        request<string>("util:renderHeader", { title, width }),
      renderDivider: (label: string | null, width?: number) =>
        request<string>("util:renderDivider", { label, width }),
      renderFooter: (width?: number) =>
        request<string>("util:renderFooter", { width }),
      ...sdkData.util,
    },
    db: {
      search: async (q: string | Record<string, unknown>) => {
        const results = await request<unknown[]>("db:search", { query: q });
        return (results || []).map(hydrateSDKObject);
      },
      create: (tmpl: Partial<IDBObj>) =>
        request<IDBObj>("db:create", { template: tmpl }),
      destroy: (id: string) => request<void>("db:destroy", { id }),
      modify: (id: string, op: string, data: unknown) =>
        request<void>("db:modify", { id, op, data }),
    },
    cmd: sdkData.cmd || { name: "", args: [] },
    canEdit: (_a: IDBObj, t: IDBObj) =>
      (sdkData.permissions?.[t?.id] as boolean) ?? true,
    send: (msg: string, target?: string, options?: Record<string, unknown>) =>
      self.postMessage({ type: "send", message: msg, target, data: options }),
    notify: (actorId: string, msg: string, options?: Record<string, unknown>) =>
      request<boolean>("notify", { actorId, message: msg, data: options }),
    broadcast: (msg: string, options?: Record<string, unknown>) =>
      self.postMessage({ type: "broadcast", message: msg, data: options }),
    execute: (command: string) =>
      self.postMessage({ type: "execute", command }),
    force: (command: string) => self.postMessage({ type: "force", command }),
    forceAs: (targetId: string, command: string) =>
      request<void>("force:as", { targetId, command }),
    eval: (targetStr: string, attr: string, args?: string[]) =>
      request<string>("eval:attr", { targetStr, attr, args: args || [] }),
    evalString: (str: string) => request<string>("eval:string", { code: str }),
    teleport: (target: string, destination: string) =>
      self.postMessage({ type: "teleport", target, destination }),
    checkLock: (target: string | IDBObj, lock: string) =>
      request<boolean>("lock:check", {
        target: typeof target === "string" ? target : target.id,
        lock,
      }),
    auth: {
      verify: (name: string, password: string) =>
        request<boolean>("auth:verify", { name, password }),
      login: (id: string) => request<void>("auth:login", { id }),
      hash: (password: string) => request<string>("auth:hash", { password }),
      setPassword: (id: string, password: string) =>
        request<void>("auth:setPassword", { id, password }),
    },
    sys: {
      setConfig: (key: string, value: unknown) =>
        request<void>("sys:setConfig", { key, value }),
      disconnect: (id: string) => request<void>("sys:disconnect", { id }),
      reboot: (opts?: { update?: boolean; branch?: string }) =>
        request<void>("sys:reboot", {
          update: opts?.update,
          branch: opts?.branch ?? "",
        }),
      shutdown: () => request<void>("sys:shutdown", {}),
      uptime: () => request<number>("sys:uptime", {}),
      update: (branch = "") => request<void>("sys:update", { branch }),
      gameTime: () => request<IGameTime>("sys:gametime", {}),
      setGameTime: (t: IGameTime) => request<void>("sys:setgametime", { t }),
    },
    chan: {
      join: (channel: string, alias: string) =>
        request<void>("chan:join", { channel, alias }),
      leave: (alias: string) => request<void>("chan:leave", { alias }),
      list: () => request<unknown[]>("chan:list", {}),
      create: (
        name: string,
        options?: { header?: string; lock?: string; hidden?: boolean },
      ) => request<unknown>("chan:create", { name, ...options }),
      destroy: (name: string) => request<unknown>("chan:destroy", { name }),
      set: (
        name: string,
        options: {
          header?: string;
          lock?: string;
          hidden?: boolean;
          masking?: boolean;
          logHistory?: boolean;
          historyLimit?: number;
        },
      ) => request<unknown>("chan:set", { name, ...options }),
      history: (name: string, limit = 20) =>
        request<
          {
            id: string;
            playerName: string;
            message: string;
            timestamp: number;
          }[]
        >("chan:history", { name, limit }),
    },
    mail: {
      send: (mail: Partial<IMail>) => request<void>("mail:send", { mail }),
      read: (query: Record<string, unknown>) =>
        request<IMail[]>("mail:read", { query }),
      delete: (id: string) => request<void>("mail:delete", { id }),
      modify: (
        query: Record<string, unknown>,
        operator: string,
        update: Record<string, unknown>,
      ) => request<void>("mail:modify", { query, operator, update }),
    },
    attr: {
      get: (id: string, name: string) =>
        request<string | null>("attr:get", { id, name }),
      set: (id: string, name: string, value: string, type = "attribute") =>
        request<void>("attr:set", { id, name, value, attrType: type }),
      clear: (id: string, name: string) =>
        request<boolean>("attr:clear", { id, name }),
    },
    setFlags: (target: string | IDBObj, flags: string) =>
      request<void>("flags:set", {
        target: typeof target === "string" ? target : target.id,
        flags,
      }),
    trigger: (target: string, attr: string, args?: string[]) =>
      request<void>("trigger:attr", { target, attr, args: args || [] }),
    text: {
      read: (id: string) => request<string>("text:read", { id }),
      set: (id: string, content: string) =>
        request<void>("text:set", { id, content }),
    },
    events: {
      emit: (event: string, data: unknown, context?: Record<string, unknown>) =>
        request<void>("events:emit", { event, data, context }),
      on: (event: string, handler: string) =>
        request<string>("events:subscribe", { event, handler }),
    },
  };

  (self as unknown as { u: IUrsamuSDK }).u = u;

  try {
    if (!code) throw new Error("Empty script.");

    if (code.includes("export ")) {
      // The blob: URL is created from in-memory script code and never uses the
      // import map, so the JSR "unanalyzable-dynamic-import" warning for this
      // line is a false positive — no rewriting is needed or possible here.
      const blob = new Blob([code], { type: "application/javascript" });
      const url = URL.createObjectURL(blob);
      try {
        const module = await import(url);
        const result = await (module.default || module.run || module)(u);
        self.postMessage({ type: "result", data: result ?? null });
      } finally {
        URL.revokeObjectURL(url);
      }
    } else {
      const fn = new Function("u", `return (async () => { ${code} })()`);
      const result = await fn(u);
      self.postMessage({ type: "result", data: result ?? null });
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    self.postMessage({ type: "error", data: message });
  }
};
