import { addCmd } from "../commands/addCmd.ts";
import type { IDBObj, IUrsamuSDK } from "../commands/types.ts";
import { evaluateLock } from "../world/locks.ts";
import { gameHooks } from "@ursamu/core";
import {
  canAccessContainer,
  findInContainer,
  isDescendantOf,
} from "./container-access.ts";

async function fireFailAttrs(
  u: IUrsamuSDK,
  thing: IDBObj,
  actor: IDBObj,
  defaultMsg: string,
  defaultOmsg: string,
): Promise<void> {
  const actorName = u.util.displayName(actor, actor);
  const fail = await u.eval(thing.id, "FAIL");
  u.send(fail || defaultMsg);
  const ofail = await u.eval(thing.id, "OFAIL");
  u.here.broadcast(
    ofail ? `${actorName} ${ofail}` : defaultOmsg,
    { exclude: [actor.id] } as Record<string, unknown>,
  );
  const afail = await u.eval(thing.id, "AFAIL");
  if (afail && thing.state.owner) u.send(afail, thing.state.owner as string);
}

async function emitMoved(
  objectId: string,
  from: string | null,
  to: string | null,
  cause: string,
  actorId: string,
): Promise<void> {
  await (gameHooks as unknown as {
    emit(e: string, p: unknown): Promise<void>;
  }).emit("object:moved", {
    objectId,
    from,
    to,
    cause,
    actorId,
  });
}

async function checkBasicLock(
  u: IUrsamuSDK,
  actor: IDBObj,
  thing: IDBObj,
): Promise<boolean> {
  const basicLock = (thing.state?.locks as Record<string, string> | undefined)
    ?.basic;
  if (!basicLock) return true;
  const allowed = await evaluateLock(basicLock, actor, thing);
  if (allowed) return true;
  const thingName = u.util.displayName(thing, actor);
  const actorName = u.util.displayName(actor, actor);
  await fireFailAttrs(
    u,
    thing,
    actor,
    `You can't pick up ${thingName}.`,
    `${actorName} tries to pick up ${thingName}, but can't.`,
  );
  return false;
}

async function takeThing(
  u: IUrsamuSDK,
  actor: IDBObj,
  thing: IDBObj,
  cause: string,
  successMsg: string,
  roomMsg: string,
): Promise<void> {
  if (!(await checkBasicLock(u, actor, thing))) return;

  const prevLocation = thing.location ?? null;
  await u.db.modify(thing.id, "$set", { location: actor.id });
  await emitMoved(thing.id, prevLocation, actor.id, cause, actor.id);

  const succ = await u.eval(thing.id, "SUCC");
  u.send(succ || successMsg);

  const actorName = u.util.displayName(actor, actor);
  const osucc = await u.eval(thing.id, "OSUCC");
  u.here.broadcast(
    osucc ? `${actorName} ${osucc}` : roomMsg,
    { exclude: [actor.id] } as Record<string, unknown>,
  );

  const asucc = await u.eval(thing.id, "ASUCC");
  if (asucc && thing.state.owner) {
    u.send(asucc, thing.state.owner as string);
  }
}

export async function execGet(u: IUrsamuSDK): Promise<void> {
  const actor = u.me;
  const arg = u.util.stripSubs(u.cmd.args[0] || "").trim();
  if (!arg) {
    u.send("Get what?");
    return;
  }

  // get <item> from <container>
  const fromMatch = arg.match(/^(.+?)\s+from\s+(.+)$/i);
  if (fromMatch) {
    const itemQ = fromMatch[1].trim();
    const contQ = fromMatch[2].trim();
    const container = await u.util.target(actor, contQ);
    if (!container) {
      u.send("I don't see that container here.");
      return;
    }
    if (!(await canAccessContainer(u, actor, container))) {
      const cName = u.util.displayName(container, actor);
      const aName = u.util.displayName(actor, actor);
      await fireFailAttrs(
        u,
        container,
        actor,
        `You can't get anything from ${cName}.`,
        `${aName} tries to open ${cName}, but can't.`,
      );
      return;
    }
    const thing = await findInContainer(u, container.id, itemQ);
    if (!thing) {
      u.send("I don't see that in there.");
      return;
    }
    const thingName = u.util.displayName(thing, actor);
    const contName = u.util.displayName(container, actor);
    const actorName = u.util.displayName(actor, actor);
    await takeThing(
      u,
      actor,
      thing,
      "get",
      `You take ${thingName} from ${contName}.`,
      `${actorName} takes ${thingName} from ${contName}.`,
    );
    return;
  }

  const thing = await u.util.target(actor, arg);
  if (!thing || thing.location !== actor.location) {
    u.send("I don't see that here.");
    return;
  }
  if (thing.flags.has("player")) {
    u.send("You can't pick up players!");
    return;
  }
  if (thing.flags.has("room") || thing.flags.has("exit")) {
    u.send("You can't pick that up.");
    return;
  }
  if (thing.flags.has("npc")) {
    u.send("You can't pick that up.");
    return;
  }

  // Plugins may deny get and supply a hint (dnd scenery/chests).
  const gate = {
    u,
    actor,
    thing,
    allow: true as boolean,
    message: "" as string,
  };
  try {
    // deno-lint-ignore no-explicit-any
    await (gameHooks as any).emit?.("object:get", gate);
  } catch {
    /* optional */
  }
  if (!gate.allow) {
    u.send(
      gate.message ||
        "You can't pick that up. Look at it for how to use it.",
    );
    return;
  }

  const thingName = u.util.displayName(thing, actor);
  const actorName = u.util.displayName(actor, actor);
  await takeThing(
    u,
    actor,
    thing,
    "get",
    `You pick up ${thingName}.`,
    `${actorName} picks up ${thingName}.`,
  );
}

export async function execPut(u: IUrsamuSDK): Promise<void> {
  const actor = u.me;
  const raw = u.util.stripSubs(u.cmd.args[0] || "").trim();
  if (!raw) {
    u.send("Put what where? (put <item> in <container>)");
    return;
  }

  let itemQ = "";
  let contQ = "";
  const inMatch = raw.match(/^(.+?)\s+(?:in|into)\s+(.+)$/i);
  if (inMatch) {
    itemQ = inMatch[1].trim();
    contQ = inMatch[2].trim();
  } else {
    const eq = raw.indexOf("=");
    if (eq > 0) {
      itemQ = raw.slice(0, eq).trim();
      contQ = raw.slice(eq + 1).trim();
    }
  }
  if (!itemQ || !contQ) {
    u.send("Put what where? (put <item> in <container>)");
    return;
  }

  const thing = await u.util.target(actor, itemQ);
  if (!thing || thing.location !== actor.id) {
    u.send("You aren't carrying that.");
    return;
  }
  if (
    thing.flags.has("player") ||
    thing.flags.has("room") ||
    thing.flags.has("exit")
  ) {
    u.send("You can't put that in a container.");
    return;
  }

  const container = await u.util.target(actor, contQ);
  if (!container) {
    u.send("I don't see that container here.");
    return;
  }
  if (container.id === thing.id) {
    u.send("You can't put something inside itself.");
    return;
  }
  if (await isDescendantOf(u, container.id, thing.id)) {
    u.send("You can't put a container inside its own contents.");
    return;
  }
  if (!(await canAccessContainer(u, actor, container))) {
    const cName = u.util.displayName(container, actor);
    const aName = u.util.displayName(actor, actor);
    await fireFailAttrs(
      u,
      container,
      actor,
      `You can't put anything in ${cName}.`,
      `${aName} tries to put something in ${cName}, but can't.`,
    );
    return;
  }

  const prevLocation = thing.location ?? null;
  await u.db.modify(thing.id, "$set", { location: container.id });
  await emitMoved(
    thing.id,
    prevLocation,
    container.id,
    "put",
    actor.id,
  );

  const thingName = u.util.displayName(thing, actor);
  const contName = u.util.displayName(container, actor);
  const actorName = u.util.displayName(actor, actor);

  const drop = await u.eval(thing.id, "DROP");
  u.send(drop || `You put ${thingName} in ${contName}.`);

  const odrop = await u.eval(thing.id, "ODROP");
  u.here.broadcast(
    odrop
      ? `${actorName} ${odrop}`
      : `${actorName} puts ${thingName} in ${contName}.`,
    { exclude: [actor.id] } as Record<string, unknown>,
  );

  const adrop = await u.eval(thing.id, "ADROP");
  if (adrop && thing.state.owner) {
    u.send(adrop, thing.state.owner as string);
  }
}

export async function execDrop(u: IUrsamuSDK): Promise<void> {
  const actor = u.me;
  const arg = u.util.stripSubs(u.cmd.args[0] || "").trim();
  if (!arg) {
    u.send("Drop what?");
    return;
  }

  const thing = await u.util.target(actor, arg);
  if (!thing || thing.location !== actor.id) {
    u.send("You aren't carrying that.");
    return;
  }

  await u.db.modify(thing.id, "$set", { location: actor.location });
  await (gameHooks as unknown as { emit(e: string, p: unknown): Promise<void> })
    .emit("object:moved", {
      objectId: thing.id,
      from: actor.id,
      to: actor.location ?? null,
      cause: "drop",
      actorId: actor.id,
    });

  const thingName = u.util.displayName(thing, actor);
  const actorName = u.util.displayName(actor, actor);

  const drop = await u.eval(thing.id, "DROP");
  u.send(drop || `You drop ${thingName}.`);

  const odrop = await u.eval(thing.id, "ODROP");
  u.here.broadcast(
    odrop ? `${actorName} ${odrop}` : `${actorName} drops ${thingName}.`,
    { exclude: [actor.id] } as Record<string, unknown>,
  );

  const adrop = await u.eval(thing.id, "ADROP");
  if (adrop && thing.state.owner) u.send(adrop, thing.state.owner as string);
}

export async function execGive(u: IUrsamuSDK): Promise<void> {
  const actor = u.me;
  const [itemArg, receiverArg] = u.cmd.args;
  if (!itemArg || !receiverArg) {
    u.send("Give what to whom?");
    return;
  }

  const receiver = await u.util.target(actor, receiverArg);
  if (!receiver || receiver.location !== actor.location) {
    u.send("They aren't here.");
    return;
  }
  if (!receiver.flags.has("player")) {
    u.send("You can only give things to players.");
    return;
  }

  if (/^\d+$/.test(itemArg.trim())) {
    const amount = parseInt(itemArg.trim(), 10);
    if (amount <= 0 || amount > 999_999_999) {
      u.send("Invalid amount. Must be between 1 and 999,999,999.");
      return;
    }
    const currentMoney = (actor.state.money as number) || 0;
    if (currentMoney < amount) {
      u.send("You don't have that much money.");
      return;
    }
    const receiverMoney = (receiver.state.money as number) || 0;
    await u.db.modify(actor.id, "$set", {
      "data.money": currentMoney - amount,
    });
    await u.db.modify(receiver.id, "$set", {
      "data.money": receiverMoney + amount,
    });
    const actorName = u.util.displayName(actor, actor);
    const receiverName = u.util.displayName(receiver, actor);
    u.send(`You give ${amount} coins to ${receiverName}.`);
    u.send(`${actorName} gives you ${amount} coins.`, receiver.id);
    u.here.broadcast(
      `${actorName} gives ${amount} coins to ${receiverName}.`,
      { exclude: [actor.id, receiver.id] } as Record<string, unknown>,
    );
    return;
  }

  const thing = await u.util.target(actor, itemArg.trim());
  if (!thing || thing.location !== actor.id) {
    u.send("You aren't carrying that.");
    return;
  }

  await u.db.modify(thing.id, "$set", { location: receiver.id });
  await (gameHooks as unknown as { emit(e: string, p: unknown): Promise<void> })
    .emit("object:moved", {
      objectId: thing.id,
      from: actor.id,
      to: receiver.id,
      cause: "give",
      actorId: actor.id,
    });

  const thingName = u.util.displayName(thing, actor);
  const actorName = u.util.displayName(actor, actor);
  const receiverName = u.util.displayName(receiver, actor);

  const succ = await u.eval(thing.id, "SUCC");
  u.send(succ || `You give ${thingName} to ${receiverName}.`);
  u.send(`${actorName} gives you ${thingName}.`, receiver.id);

  const osucc = await u.eval(thing.id, "OSUCC");
  u.here.broadcast(
    osucc
      ? `${actorName} ${osucc}`
      : `${actorName} gives ${thingName} to ${receiverName}.`,
    { exclude: [actor.id, receiver.id] } as Record<string, unknown>,
  );

  const asucc = await u.eval(thing.id, "ASUCC");
  if (asucc && thing.state.owner) u.send(asucc, thing.state.owner as string);
}

/**
 * Shared open/close/use: lock → plugin hook → softcode attrs.
 * Attr pairs: OPEN/AOPEN/OOPEN, CLOSE/ACLOSE/OCLOSE, USE/AUSE/OUSE.
 */
async function execSimpleAction(
  u: IUrsamuSDK,
  opts: {
    verb: string;
    argEmpty: string;
    lockKey: string;
    hook: string;
    attrs: { self: string; room: string; owner: string };
    defaultSelf: (name: string) => string;
    defaultRoom: (actor: string, name: string) => string;
    defaultFail: (name: string) => string;
    defaultOFail: (actor: string, name: string) => string;
  },
): Promise<void> {
  const actor = u.me;
  const arg = u.util.stripSubs(u.cmd.args[0] || "").trim();
  if (!arg) {
    u.send(opts.argEmpty);
    return;
  }

  const thing = await u.util.target(actor, arg);
  if (!thing) {
    u.send("I don't see that here.");
    return;
  }
  // Must be in room or held
  const hereId = actor.location;
  if (
    thing.location !== hereId &&
    thing.location !== actor.id
  ) {
    u.send("I don't see that here.");
    return;
  }

  const thingName = u.util.displayName(thing, actor);
  const actorName = u.util.displayName(actor, actor);

  const lockMap = (thing.state?.locks as Record<string, string>) ??
    {};
  // Only the verb-specific lock (open/use/close) — never fall
  // back to basic (basic is for get / pickup).
  const actionLock = lockMap[opts.lockKey];
  if (actionLock) {
    const allowed = await evaluateLock(actionLock, actor, thing);
    if (!allowed) {
      await fireFailAttrs(
        u,
        thing,
        actor,
        opts.defaultFail(thingName),
        opts.defaultOFail(actorName, thingName),
      );
      return;
    }
  }

  // Plugin hook (e.g. dnd chest open). set handled=true to skip defaults.
  const bag = {
    u,
    actor,
    thing,
    verb: opts.verb,
    handled: false as boolean,
  };
  try {
    await (gameHooks as unknown as {
      emit(e: string, p: unknown): Promise<void>;
    }).emit(opts.hook, bag);
  } catch {
    /* optional */
  }
  if (bag.handled) return;

  const selfMsg = await u.eval(thing.id, opts.attrs.self);
  u.send(selfMsg || opts.defaultSelf(thingName));

  const roomMsg = await u.eval(thing.id, opts.attrs.room);
  u.here.broadcast(
    roomMsg
      ? `${actorName} ${roomMsg}`
      : opts.defaultRoom(actorName, thingName),
    { exclude: [actor.id] } as Record<string, unknown>,
  );

  const ownerMsg = await u.eval(thing.id, opts.attrs.owner);
  if (ownerMsg && thing.state.owner) {
    u.send(ownerMsg, thing.state.owner as string);
  }
}

export async function execUse(u: IUrsamuSDK): Promise<void> {
  await execSimpleAction(u, {
    verb: "use",
    argEmpty: "Use what?",
    lockKey: "use",
    hook: "object:use",
    attrs: { self: "USE", room: "OUSE", owner: "AUSE" },
    defaultSelf: (n) => `You use ${n}.`,
    defaultRoom: (a, n) => `${a} uses ${n}.`,
    defaultFail: (n) => `You can't use ${n}.`,
    defaultOFail: (a, n) => `${a} tries to use ${n}, but can't.`,
  });
}

export async function execOpen(u: IUrsamuSDK): Promise<void> {
  await execSimpleAction(u, {
    verb: "open",
    argEmpty: "Open what?",
    lockKey: "open",
    hook: "object:open",
    attrs: { self: "OPEN", room: "OOPEN", owner: "AOPEN" },
    defaultSelf: (n) => `You open ${n}.`,
    defaultRoom: (a, n) => `${a} opens ${n}.`,
    defaultFail: (n) => `You can't open ${n}.`,
    defaultOFail: (a, n) => `${a} tries to open ${n}, but can't.`,
  });
}

export async function execClose(u: IUrsamuSDK): Promise<void> {
  await execSimpleAction(u, {
    verb: "close",
    argEmpty: "Close what?",
    lockKey: "close",
    hook: "object:close",
    attrs: { self: "CLOSE", room: "OCLOSE", owner: "ACLOSE" },
    defaultSelf: (n) => `You close ${n}.`,
    defaultRoom: (a, n) => `${a} closes ${n}.`,
    defaultFail: (n) => `You can't close ${n}.`,
    defaultOFail: (a, n) => `${a} tries to close ${n}, but can't.`,
  });
}

addCmd({
  name: "get",
  pattern: /^get\s+(.*)/i,
  lock: "connected",
  category: "Object",
  help: `get <object>  — Pick up an object from the room.
get <object> from <container>  — Take an object out of a container.

Containers you hold are always open to you. Room containers need
enter_ok, @lock/enter, or ownership.

Examples:
  get sword
  get #5
  get knife from backpack
  get ammo from locker`,
  exec: execGet,
});

addCmd({
  name: "put",
  pattern: /^put\s+(.*)/i,
  lock: "connected",
  category: "Object",
  help: `put <object> in <container>  — Place a carried object into a container.
put <object>=<container>      — Same (legacy form).

Also accepts "into". You must be carrying the object. The container
must be held by you or nearby with enter_ok / @lock/enter / ownership.

Examples:
  put knife in backpack
  put ammo into locker
  put flashlight=duffel`,
  exec: execPut,
});

addCmd({
  name: "drop",
  pattern: /^drop\s+(.*)/i,
  lock: "connected",
  category: "Object",
  help: `drop <object>  — Drop an object from your inventory into the room.

Examples:
  drop sword
  drop #12`,
  exec: execDrop,
});

addCmd({
  name: "give",
  pattern: /^give\s+(.+)\s*=\s*(.*)/i,
  lock: "connected",
  category: "Object",
  help: `give <item>=<player>    — Give an item to a player.
give <amount>=<player>  — Give coins to a player.

Examples:
  give sword=Alice
  give 50=Bob`,
  exec: execGive,
});

addCmd({
  name: "use",
  pattern: /^use\s+(.*)/i,
  lock: "connected",
  category: "Object",
  help: `use <object>  — Use an object (USE/OUSE/AUSE or plugins).

Examples:
  use lever
  use altar
  use #12`,
  exec: execUse,
});

addCmd({
  name: "open",
  pattern: /^open\s+(.*)/i,
  lock: "connected",
  category: "Object",
  help: `open <object>  — Open something (OPEN/AOPEN/OOPEN).

Chests, doors, containers. Plugins may handle open
(e.g. treasure chests).

Examples:
  open chest
  open iron coffer
  open #12`,
  exec: execOpen,
});

addCmd({
  name: "close",
  pattern: /^close\s+(.*)/i,
  lock: "connected",
  category: "Object",
  help: `close <object>  — Close something (CLOSE/ACLOSE/OCLOSE).

Examples:
  close chest
  close #12`,
  exec: execClose,
});

export async function execCreateObject(u: IUrsamuSDK): Promise<void> {
  const actor = u.me;
  const input = (u.cmd.args[0] || "").trim();
  if (!input) {
    u.send("Usage: @create <name>[=<cost>]");
    return;
  }

  const eqIdx = input.indexOf("=");
  const objName = (eqIdx === -1 ? input : input.slice(0, eqIdx)).trim();
  const objCost = eqIdx === -1
    ? 0
    : parseInt(input.slice(eqIdx + 1).trim(), 10) || 0;

  const isStaff = actor.flags.has("wizard") || actor.flags.has("admin") ||
    actor.flags.has("superuser");
  const quota = (actor.state.quota as number) || 0;
  const cost = 1;

  if (!isStaff && quota < cost) {
    u.send(`You don't have enough quota. Cost: ${cost}, You have: ${quota}.`);
    return;
  }

  const thing = await u.db.create({
    flags: new Set(["thing"]),
    location: actor.id,
    state: { name: objName, owner: actor.id, value: objCost },
  });

  if (!isStaff) {
    await u.db.modify(actor.id, "$set", { "data.quota": quota - cost });
  }

  u.send(`You create ${objName} (#${thing.id}).`);
}

addCmd({
  name: "@create",
  pattern: /^@create\s+(.*)/i,
  lock: "connected",
  category: "Object",
  help: `@create <name>[=<cost>]  — Create a new object.

Objects cost 1 quota. Staff (wizard/admin/superuser) ignore quota.

Examples:
  @create Sword
  @create Magic Orb=5`,
  exec: execCreateObject,
});
