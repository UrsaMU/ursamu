/**
 * React to standard get / drop / give (via engine object:moved + object:get).
 *
 * - drop / give / put leaving a player's inventory: clear &equipped and
 *   sheet mirror (state.cinematic.weapon|armor) when the slug matches.
 * - get: no auto-equip (player uses +wield or +gear/wear).
 * - object:get gate: allow cinematic gear (default allow).
 */
import { dbojs, gameHooks, getAttribute } from "@ursamu/mush";
import type { IDBOBJ } from "@ursamu/mush";
import { GEAR_ATTR, type GearKind, parseEquipped } from "./gear-object.ts";
import { blankChar, type ICinChar, readChar } from "./types.ts";

export interface ObjectMovedEvent {
  objectId: string;
  from: string | null;
  to: string | null;
  cause?: string;
  actorId?: string;
}

/** Pre-get gate payload from packages/mush manipulation execGet. */
export interface ObjectGetGate {
  actor: { id: string };
  thing: { id: string; name?: string };
  allow: boolean;
  message: string;
  // deno-lint-ignore no-explicit-any
  u?: any;
}

function flagsHasPlayer(flags: unknown): boolean {
  if (!flags) return false;
  if (flags instanceof Set) return flags.has("player");
  if (typeof flags === "string") {
    return flags.toLowerCase().split(/\s+/).includes("player");
  }
  return false;
}

function playerState(obj: IDBOBJ): Record<string, unknown> {
  return (obj.data ?? {}) as Record<string, unknown>;
}

async function readLocalAttr(
  objectId: string,
  name: string,
): Promise<string | null> {
  const obj = await dbojs.queryOne({ id: objectId });
  if (!obj) return null;
  const a = await getAttribute(obj as IDBOBJ, name);
  return a?.value ?? null;
}

async function writeLocalAttr(
  objectId: string,
  name: string,
  value: string,
): Promise<void> {
  const obj = await dbojs.queryOne({ id: objectId });
  if (!obj) return;
  obj.data ||= {};
  type Attr = {
    name: string;
    value: string;
    type?: string;
    setter?: string;
  };
  const attrs = [
    ...((obj.data.attributes as Attr[] | undefined) ?? []),
  ];
  const want = name.toUpperCase();
  const entry: Attr = {
    name: want,
    value,
    type: "attribute",
    setter: "cinematic",
  };
  const idx = attrs.findIndex((a) => a.name.toUpperCase() === want);
  if (idx >= 0) attrs[idx] = entry;
  else attrs.push(entry);
  await dbojs.modify(
    { id: objectId },
    "$set",
    { "data.attributes": attrs } as never,
  );
}

export interface GearIdentity {
  kind: GearKind;
  slug: string;
  equipped: boolean;
}

/** Resolve cinematic gear identity from object attrs (null if not gear). */
export async function identifyGearObject(
  objectId: string,
): Promise<GearIdentity | null> {
  const kindRaw = (await readLocalAttr(objectId, GEAR_ATTR.kind))
    ?.trim()
    .toLowerCase();
  let kind: GearKind | null = kindRaw === "weapon" || kindRaw === "armor"
    ? kindRaw
    : null;
  if (!kind) {
    const markerW = await readLocalAttr(objectId, GEAR_ATTR.weapon);
    const markerA = await readLocalAttr(objectId, GEAR_ATTR.armor);
    if (markerW === "1") kind = "weapon";
    else if (markerA === "1") kind = "armor";
  }
  if (!kind) {
    // legacy mint without kind: type/dmg vs bash/coverage
    const type = await readLocalAttr(objectId, GEAR_ATTR.type);
    const dmg = await readLocalAttr(objectId, GEAR_ATTR.dmg) ??
      await readLocalAttr(objectId, GEAR_ATTR.damage);
    if (type || dmg) kind = "weapon";
    else {
      const bash = await readLocalAttr(objectId, GEAR_ATTR.bash);
      const cov = await readLocalAttr(objectId, GEAR_ATTR.coverage);
      if (bash || cov) kind = "armor";
    }
  }
  if (!kind) return null;

  const slug = (await readLocalAttr(objectId, GEAR_ATTR.slug))?.trim()
    .toLowerCase() ?? "";
  const equipped = parseEquipped(
    await readLocalAttr(objectId, GEAR_ATTR.equipped),
  );
  return { kind, slug, equipped };
}

async function clearEquippedFlag(objectId: string): Promise<void> {
  await writeLocalAttr(objectId, GEAR_ATTR.equipped, "0");
}

async function clearSheetMirror(
  playerId: string,
  kind: GearKind,
  slug: string,
  wasEquipped: boolean,
): Promise<void> {
  const player = await dbojs.queryOne({ id: playerId });
  if (!player || !flagsHasPlayer(player.flags)) return;
  const state = playerState(player);
  const c = readChar(state);
  const want = slug.toLowerCase();
  let changed = false;
  if (kind === "weapon") {
    const match = want
      ? c.weapon.toLowerCase() === want
      : wasEquipped && !!c.weapon;
    if (match) {
      c.weapon = "";
      changed = true;
    }
  } else {
    const match = want
      ? c.armor.toLowerCase() === want
      : wasEquipped && !!c.armor;
    if (match) {
      c.armor = "";
      changed = true;
    }
  }
  if (!changed) return;
  await dbojs.modify(
    { id: playerId },
    "$set",
    { "data.cinematic": c } as never,
  );
}

/**
 * object:get gate — cinematic gear is always gettable (do not deny).
 * Other plugins may still deny after/before us.
 */
export async function onObjectGet(gate: ObjectGetGate): Promise<void> {
  try {
    if (!gate?.thing?.id) return;
    const id = await identifyGearObject(gate.thing.id);
    if (!id) return;
    // Explicit allow for gear; leave message empty.
    if (gate.allow === false) {
      // Do not override a prior deny from another plugin.
      return;
    }
    gate.allow = true;
  } catch {
    /* non-fatal */
  }
}

/** After a successful get into inventory — do not auto-equip. */
export async function handleGearGet(e: ObjectMovedEvent): Promise<void> {
  try {
    if (!e.objectId || !e.to) return;
    const gear = await identifyGearObject(e.objectId);
    if (!gear) return;
    // Ensure newly picked gear is not left equipped from a prior owner.
    if (gear.equipped) await clearEquippedFlag(e.objectId);
  } catch {
    /* non-fatal */
  }
}

/** Drop / leave inventory: clear equip + sheet mirror on previous holder. */
export async function handleGearDrop(e: ObjectMovedEvent): Promise<void> {
  try {
    if (!e.objectId || !e.from || e.from === e.to) return;
    const prev = await dbojs.queryOne({ id: e.from });
    if (!prev || !flagsHasPlayer(prev.flags)) return;

    const gear = await identifyGearObject(e.objectId);
    if (!gear) return;

    const wasEquipped = gear.equipped;
    if (wasEquipped) await clearEquippedFlag(e.objectId);
    // Sheet mirror: clear when slug matches, or equipped legacy item w/o slug.
    if (wasEquipped || gear.slug) {
      await clearSheetMirror(e.from, gear.kind, gear.slug, wasEquipped);
    }
  } catch {
    /* non-fatal */
  }
}

/** Give to another player: same unequip rules for giver. */
export async function handleGearGive(e: ObjectMovedEvent): Promise<void> {
  await handleGearDrop(e);
}

/** put into container / destroy leaving player — same as drop. */
export async function handleGearLeaveInventory(
  e: ObjectMovedEvent,
): Promise<void> {
  await handleGearDrop(e);
}

/**
 * Router for engine `object:moved` (cause: get | drop | give | put | …).
 */
export async function onObjectMoved(e: ObjectMovedEvent): Promise<void> {
  try {
    const cause = (e.cause ?? "").toLowerCase();
    if (cause === "get") {
      await handleGearGet(e);
      return;
    }
    if (cause === "drop") {
      await handleGearDrop(e);
      return;
    }
    if (cause === "give") {
      await handleGearGive(e);
      return;
    }
    // put / destroy / other: if leaving a player inventory, unequip
    if (e.from && e.from !== e.to) {
      await handleGearLeaveInventory(e);
    }
  } catch {
    /* never break move pipeline */
  }
}

export function registerGearHooks(): void {
  // deno-lint-ignore no-explicit-any
  const hooks = gameHooks as any;
  hooks.on?.("object:get", onObjectGet);
  hooks.on?.("object:moved", onObjectMoved);
}

export function unregisterGearHooks(): void {
  // deno-lint-ignore no-explicit-any
  const hooks = gameHooks as any;
  hooks.off?.("object:get", onObjectGet);
  hooks.off?.("object:moved", onObjectMoved);
}

/** Test helper: blank sheet merge. */
export function emptySheet(): ICinChar {
  return blankChar();
}
