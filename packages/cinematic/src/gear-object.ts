/**
 * Gear object helpers (cinematic-gear-object/v1).
 *
 * Catalog → minted thing attrs; equip flag; effective stat reads with
 * fallbacks (structured fields → formula → legacy &dmg / packed protection).
 *
 * Storage keys are lowercase (u.attr.set); logical names in schema are UPPER.
 */
import type { IUrsamuSDK } from "@ursamu/mush";
import { armorDef, weaponDef } from "./data.ts";
import type { IArmor, IDmg, IWeapon } from "./types.ts";

export type GearKind = "weapon" | "armor";
export type DmgTypeWeapon = "Bash" | "Slash/stab" | "Bullet";
export type GearRange = "Melee" | "Pistol" | "Rifle";

/** Canonical attr names as stored on objects. */
export const GEAR_ATTR = {
  kind: "kind",
  slug: "slug",
  name: "name",
  special: "special",
  notes: "notes",
  equipped: "equipped",
  // weapon
  damage: "damage",
  dmg: "dmg", // legacy mint
  dmg_mult: "dmg_mult",
  dmg_plus: "dmg_plus",
  dmg_fixed: "dmg_fixed",
  type: "type",
  skill: "skill",
  range: "range",
  hands: "hands",
  weapon: "weapon", // legacy marker
  // armor
  protection: "protection",
  bash: "bash",
  slash: "slash",
  bullet: "bullet",
  coverage: "coverage",
  armor: "armor", // legacy marker
} as const;

const WEAPON_KEYS = [
  GEAR_ATTR.kind,
  GEAR_ATTR.slug,
  GEAR_ATTR.name,
  GEAR_ATTR.special,
  GEAR_ATTR.notes,
  GEAR_ATTR.equipped,
  GEAR_ATTR.damage,
  GEAR_ATTR.dmg,
  GEAR_ATTR.dmg_mult,
  GEAR_ATTR.dmg_plus,
  GEAR_ATTR.dmg_fixed,
  GEAR_ATTR.type,
  GEAR_ATTR.skill,
  GEAR_ATTR.range,
  GEAR_ATTR.hands,
  GEAR_ATTR.weapon,
] as const;

const ARMOR_KEYS = [
  GEAR_ATTR.kind,
  GEAR_ATTR.slug,
  GEAR_ATTR.name,
  GEAR_ATTR.special,
  GEAR_ATTR.notes,
  GEAR_ATTR.equipped,
  GEAR_ATTR.protection,
  GEAR_ATTR.bash,
  GEAR_ATTR.slash,
  GEAR_ATTR.bullet,
  GEAR_ATTR.coverage,
  GEAR_ATTR.armor,
] as const;

export const ALL_GEAR_ATTR_KEYS = [
  ...new Set([...WEAPON_KEYS, ...ARMOR_KEYS]),
] as string[];

export interface WeaponObjectStats {
  kind: "weapon";
  slug: string;
  name: string;
  damage: string;
  dmg: IDmg;
  type: DmgTypeWeapon;
  skill: string;
  range: GearRange;
  hands: 1 | 2;
  special?: string;
  equipped: boolean;
}

export interface ArmorObjectStats {
  kind: "armor";
  slug: string;
  name: string;
  protection: { bash: number; slash: number; bullet: number };
  coverage: string;
  special?: string;
  equipped: boolean;
}

export type GearObjectStats = WeaponObjectStats | ArmorObjectStats;

export type AttrMap = Record<string, string>;

// ─── format / parse ────────────────────────────────────────────────────────

/** Canonical &DAMAGE string from catalog IDmg. */
export function formatDamageFormula(dmg: IDmg): string {
  if (dmg.fixed != null) return String(dmg.fixed);
  const mult = dmg.mult ?? 1;
  const plus = dmg.plus ?? 0;
  if (plus > 0) return `${mult}x(Strength+${plus})`;
  return `${mult}xStrength`;
}

/** Parse fixed / NxStrength / Nx(Strength+P) into IDmg. */
export function parseDamageFormula(raw: string): IDmg | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^\d+$/.test(s)) return { fixed: parseInt(s, 10) };
  let m = /^(\d+)xStrength$/i.exec(s);
  if (m) return { mult: parseInt(m[1], 10), plus: 0 };
  m = /^(\d+)x\(Strength\+(\d+)\)$/i.exec(s);
  if (m) {
    return { mult: parseInt(m[1], 10), plus: parseInt(m[2], 10) };
  }
  // legacy display form "3 x (Strength+1)" / "4 x Strength"
  m = /^(\d+)\s*x\s*\(Strength\+(\d+)\)$/i.exec(s);
  if (m) {
    return { mult: parseInt(m[1], 10), plus: parseInt(m[2], 10) };
  }
  m = /^(\d+)\s*x\s*Strength$/i.exec(s);
  if (m) return { mult: parseInt(m[1], 10), plus: 0 };
  return null;
}

/** Packed protection: bash=n;slash=n;bullet=n */
export function formatProtectionPack(p: {
  bash: number;
  slash: number;
  bullet: number;
}): string {
  return `bash=${p.bash};slash=${p.slash};bullet=${p.bullet}`;
}

export function parseProtectionPack(
  raw: string,
): { bash: number; slash: number; bullet: number } | null {
  const s = raw.trim();
  if (!s) return null;
  const out = { bash: 0, slash: 0, bullet: 0 };
  let hit = false;
  for (const part of s.split(/[;,\s]+/)) {
    if (!part) continue;
    const m = /^(bash|slash|bullet)\s*=\s*(-?\d+)$/i.exec(part);
    if (!m) continue;
    hit = true;
    const key = m[1].toLowerCase() as "bash" | "slash" | "bullet";
    out[key] = parseInt(m[2], 10);
  }
  return hit ? out : null;
}

export function parseEquipped(raw: string | undefined | null): boolean {
  if (raw == null) return false;
  const v = String(raw).trim().toLowerCase();
  return v === "1" || v === "true" || v === "yes";
}

export function equippedValue(on: boolean): "0" | "1" {
  return on ? "1" : "0";
}

function attrGet(attrs: AttrMap, key: string): string {
  const v = attrs[key] ?? attrs[key.toLowerCase()] ?? attrs[key.toUpperCase()];
  return v == null ? "" : String(v).trim();
}

function intOr(raw: string, fallback = 0): number {
  if (!raw) return fallback;
  const n = parseInt(raw, 10);
  return Number.isFinite(n) ? n : fallback;
}

// ─── catalog → attr pairs ──────────────────────────────────────────────────

/** Attr pairs for a catalog weapon (v1 schema + structured DMG_*). */
export function weaponObjectPairs(w: IWeapon): [string, string][] {
  const damage = formatDamageFormula(w.dmg);
  const pairs: [string, string][] = [
    [GEAR_ATTR.kind, "weapon"],
    [GEAR_ATTR.slug, w.slug],
    [GEAR_ATTR.damage, damage],
    [GEAR_ATTR.type, w.type],
    [GEAR_ATTR.skill, w.skill],
    [GEAR_ATTR.range, w.range],
    [GEAR_ATTR.hands, String(w.hands)],
    [GEAR_ATTR.equipped, "0"],
  ];
  if (w.dmg.fixed != null) {
    pairs.push([GEAR_ATTR.dmg_fixed, String(w.dmg.fixed)]);
  } else {
    pairs.push([GEAR_ATTR.dmg_mult, String(w.dmg.mult ?? 1)]);
    if ((w.dmg.plus ?? 0) > 0) {
      pairs.push([GEAR_ATTR.dmg_plus, String(w.dmg.plus)]);
    }
  }
  if (w.special) pairs.push([GEAR_ATTR.special, w.special]);
  // legacy mint compat
  pairs.push([GEAR_ATTR.dmg, damage]);
  return pairs;
}

/** Attr pairs for a catalog armor. */
export function armorObjectPairs(a: IArmor): [string, string][] {
  return [
    [GEAR_ATTR.kind, "armor"],
    [GEAR_ATTR.slug, a.slug],
    [GEAR_ATTR.bash, String(a.protection.bash)],
    [GEAR_ATTR.slash, String(a.protection.slash)],
    [GEAR_ATTR.bullet, String(a.protection.bullet)],
    [GEAR_ATTR.protection, formatProtectionPack(a.protection)],
    [GEAR_ATTR.coverage, a.coverage],
    [GEAR_ATTR.equipped, "0"],
  ];
}

export function gearObjectPairs(
  kind: GearKind,
  def: IWeapon | IArmor,
): [string, string][] {
  return kind === "weapon"
    ? weaponObjectPairs(def as IWeapon)
    : armorObjectPairs(def as IArmor);
}

// ─── read effective stats ──────────────────────────────────────────────────

function resolveDmg(attrs: AttrMap): IDmg | null {
  const fixedRaw = attrGet(attrs, GEAR_ATTR.dmg_fixed);
  if (fixedRaw) return { fixed: intOr(fixedRaw) };

  const multRaw = attrGet(attrs, GEAR_ATTR.dmg_mult);
  if (multRaw) {
    return {
      mult: intOr(multRaw, 1),
      plus: intOr(attrGet(attrs, GEAR_ATTR.dmg_plus), 0),
    };
  }

  const formula = attrGet(attrs, GEAR_ATTR.damage) ||
    attrGet(attrs, GEAR_ATTR.dmg);
  return formula ? parseDamageFormula(formula) : null;
}

function resolveKind(attrs: AttrMap): GearKind | null {
  const k = attrGet(attrs, GEAR_ATTR.kind).toLowerCase();
  if (k === "weapon" || k === "armor") return k;
  if (attrGet(attrs, GEAR_ATTR.weapon) === "1") return "weapon";
  if (attrGet(attrs, GEAR_ATTR.armor) === "1") return "armor";
  // heuristic: damage/type vs bash/coverage
  if (
    attrGet(attrs, GEAR_ATTR.type) || attrGet(attrs, GEAR_ATTR.damage) ||
    attrGet(attrs, GEAR_ATTR.dmg)
  ) {
    return "weapon";
  }
  if (
    attrGet(attrs, GEAR_ATTR.bash) || attrGet(attrs, GEAR_ATTR.slash) ||
    attrGet(attrs, GEAR_ATTR.bullet) || attrGet(attrs, GEAR_ATTR.coverage)
  ) {
    return "armor";
  }
  return null;
}

const TYPES: readonly DmgTypeWeapon[] = ["Bash", "Slash/stab", "Bullet"];
const RANGES: readonly GearRange[] = ["Melee", "Pistol", "Rifle"];

function asType(raw: string): DmgTypeWeapon | null {
  const t = TYPES.find((x) => x.toLowerCase() === raw.toLowerCase());
  return t ?? null;
}

function asRange(raw: string): GearRange | null {
  const t = RANGES.find((x) => x.toLowerCase() === raw.toLowerCase());
  return t ?? null;
}

/**
 * Read weapon stats from an attr map.
 * Fallback order for damage: DMG_* → &damage → legacy &dmg → catalog by &slug.
 */
export function readWeaponStats(
  attrs: AttrMap,
  opts: { fallbackName?: string; useCatalogFallback?: boolean } = {},
): WeaponObjectStats | null {
  const kind = resolveKind(attrs);
  if (kind && kind !== "weapon") return null;

  let slug = attrGet(attrs, GEAR_ATTR.slug);
  let dmg = resolveDmg(attrs);
  let type = asType(attrGet(attrs, GEAR_ATTR.type));
  let skill = attrGet(attrs, GEAR_ATTR.skill);
  let range = asRange(attrGet(attrs, GEAR_ATTR.range));
  let handsRaw = attrGet(attrs, GEAR_ATTR.hands);
  let special = attrGet(attrs, GEAR_ATTR.special) || undefined;
  let name = attrGet(attrs, GEAR_ATTR.name) || opts.fallbackName || "";

  const useCat = opts.useCatalogFallback !== false;
  if (useCat && slug) {
    const cat = weaponDef(slug);
    if (cat) {
      if (!dmg) dmg = { ...cat.dmg };
      if (!type) type = cat.type;
      if (!skill) skill = cat.skill;
      if (!range) range = cat.range;
      if (!handsRaw) handsRaw = String(cat.hands);
      if (!special && cat.special) special = cat.special;
      if (!name) name = cat.name;
    }
  }

  // legacy mint without slug: still need type + damage
  if (!slug && useCat) {
    // cannot catalog-fallback without slug
  }

  if (!dmg || !type || !skill || !range) return null;
  const hands = handsRaw === "2" ? 2 : 1;
  if (!slug) slug = "";
  if (!name) name = slug || "weapon";

  return {
    kind: "weapon",
    slug,
    name,
    damage: formatDamageFormula(dmg),
    dmg,
    type,
    skill,
    range,
    hands,
    special,
    equipped: parseEquipped(attrGet(attrs, GEAR_ATTR.equipped)),
  };
}

/**
 * Read armor stats. Protection: split BASH/SLASH/BULLET → &protection pack
 * → catalog by slug.
 */
export function readArmorStats(
  attrs: AttrMap,
  opts: { fallbackName?: string; useCatalogFallback?: boolean } = {},
): ArmorObjectStats | null {
  const kind = resolveKind(attrs);
  if (kind && kind !== "armor") return null;

  let slug = attrGet(attrs, GEAR_ATTR.slug);
  let bash = attrGet(attrs, GEAR_ATTR.bash);
  let slash = attrGet(attrs, GEAR_ATTR.slash);
  let bullet = attrGet(attrs, GEAR_ATTR.bullet);
  let coverage = attrGet(attrs, GEAR_ATTR.coverage);
  let special = attrGet(attrs, GEAR_ATTR.special) || undefined;
  let name = attrGet(attrs, GEAR_ATTR.name) || opts.fallbackName || "";

  let protection: { bash: number; slash: number; bullet: number } | null = null;
  if (bash || slash || bullet) {
    protection = {
      bash: intOr(bash),
      slash: intOr(slash),
      bullet: intOr(bullet),
    };
  } else {
    protection = parseProtectionPack(attrGet(attrs, GEAR_ATTR.protection));
  }

  const useCat = opts.useCatalogFallback !== false;
  if (useCat && slug) {
    const cat = armorDef(slug);
    if (cat) {
      if (!protection) protection = { ...cat.protection };
      if (!coverage) coverage = cat.coverage;
      if (!name) name = cat.name;
    }
  }

  if (!protection) return null;
  if (!coverage) coverage = "";
  if (!slug) slug = "";
  if (!name) name = slug || "armor";

  return {
    kind: "armor",
    slug,
    name,
    protection,
    coverage,
    special,
    equipped: parseEquipped(attrGet(attrs, GEAR_ATTR.equipped)),
  };
}

/** Discriminate and read effective gear stats from attrs. */
export function readGearStats(
  attrs: AttrMap,
  opts?: { fallbackName?: string; useCatalogFallback?: boolean },
): GearObjectStats | null {
  const kind = resolveKind(attrs);
  if (kind === "armor") return readArmorStats(attrs, opts);
  if (kind === "weapon") return readWeaponStats(attrs, opts);
  return readWeaponStats(attrs, opts) ?? readArmorStats(attrs, opts);
}

/** Map object weapon stats to IWeapon for damage.ts. */
export function toIWeapon(s: WeaponObjectStats): IWeapon {
  return {
    slug: s.slug,
    name: s.name,
    dmg: { ...s.dmg },
    type: s.type,
    skill: s.skill,
    range: s.range,
    hands: s.hands,
    special: s.special,
  };
}

/** Map object armor stats to IArmor for damage.ts. */
export function toIArmor(s: ArmorObjectStats): IArmor {
  return {
    slug: s.slug,
    name: s.name,
    protection: { ...s.protection },
    coverage: s.coverage,
  };
}

// ─── SDK helpers ───────────────────────────────────────────────────────────

export async function loadGearAttrs(
  u: IUrsamuSDK,
  objectId: string,
): Promise<AttrMap> {
  const out: AttrMap = {};
  for (const key of ALL_GEAR_ATTR_KEYS) {
    const v = await u.attr.get(objectId, key);
    if (v != null && String(v).length) out[key] = String(v);
  }
  return out;
}

export interface CreateGearResult {
  id: string;
  name: string;
  kind: GearKind;
  slug: string;
  pairs: [string, string][];
}

export interface CreateGearError {
  error: string;
}

/**
 * Create a gear object from catalog data at `locationId` (usually player id).
 *
 * `ownerId` is written to &owner so the holder keeps edit rights on the
 * thing — without it the engine rejects u.attr.set() and the gear never
 * gets its &kind / &slug / &equipped attributes.
 */
export async function createGearObject(
  u: IUrsamuSDK,
  opts: {
    kind: GearKind;
    slug: string;
    locationId: string;
    name?: string;
    ownerId?: string;
  },
): Promise<CreateGearResult | CreateGearError> {
  const slug = opts.slug.trim().toLowerCase();
  const def = opts.kind === "weapon" ? weaponDef(slug) : armorDef(slug);
  if (!def) {
    return { error: `Not found: ${slug}` };
  }
  const name = opts.name?.trim() || def.name;
  const pairs = gearObjectPairs(opts.kind, def);
  const obj = await u.db.create({
    name,
    location: opts.locationId,
    flags: new Set(["thing"]),
    state: { name, owner: opts.ownerId ?? opts.locationId },
  });
  for (const [key, value] of pairs) {
    await u.attr.set(obj.id, key, value);
  }
  return {
    id: obj.id,
    name,
    kind: opts.kind,
    slug: def.slug,
    pairs,
  };
}

/**
 * Create from slug alone (armor preferred if both match — same as old mint).
 */
export async function createGearObjectFromSlug(
  u: IUrsamuSDK,
  slug: string,
  locationId: string,
): Promise<CreateGearResult | CreateGearError> {
  const s = slug.trim().toLowerCase();
  if (armorDef(s)) {
    return createGearObject(u, { kind: "armor", slug: s, locationId });
  }
  if (weaponDef(s)) {
    return createGearObject(u, { kind: "weapon", slug: s, locationId });
  }
  return { error: `Not found: ${s}` };
}

/** Set &equipped to 0|1 on an object. */
export async function setEquipped(
  u: IUrsamuSDK,
  objectId: string,
  equipped: boolean,
): Promise<void> {
  await u.attr.set(objectId, GEAR_ATTR.equipped, equippedValue(equipped));
}

/**
 * Read effective stats from a live object (attrs + optional catalog fallback).
 */
export async function readEffectiveStats(
  u: IUrsamuSDK,
  objectId: string,
  opts?: { fallbackName?: string; useCatalogFallback?: boolean },
): Promise<GearObjectStats | null> {
  const attrs = await loadGearAttrs(u, objectId);
  return readGearStats(attrs, opts);
}

// ─── inventory / equip ─────────────────────────────────────────────────────

export interface FoundGear {
  id: string;
  name: string;
  location?: string;
  stats: GearObjectStats;
}

/** Objects currently in a holder's inventory (location === holderId). */
export async function listInventoryGear(
  u: IUrsamuSDK,
  holderId: string,
): Promise<FoundGear[]> {
  const rows = await u.db.search({ location: holderId });
  const out: FoundGear[] = [];
  for (const obj of rows) {
    if (obj.id === holderId) continue;
    const stats = await readEffectiveStats(u, obj.id, {
      fallbackName: obj.name,
    });
    if (!stats) continue;
    out.push({
      id: obj.id,
      name: obj.name ?? stats.name,
      location: obj.location,
      stats,
    });
  }
  return out;
}

/**
 * Find a gear object of `kind`+`slug` already carried by holder.
 * Prefer an already-equipped match, else first match.
 */
export async function findCarriedGear(
  u: IUrsamuSDK,
  holderId: string,
  kind: GearKind,
  slug: string,
): Promise<FoundGear | null> {
  const want = slug.trim().toLowerCase();
  const inv = await listInventoryGear(u, holderId);
  const matches = inv.filter(
    (g) => g.stats.kind === kind && g.stats.slug.toLowerCase() === want,
  );
  if (!matches.length) return null;
  return matches.find((g) => g.stats.equipped) ?? matches[0];
}

/** Move object into holder's inventory if not already there. */
export async function ensureInInventory(
  u: IUrsamuSDK,
  objectId: string,
  holderId: string,
): Promise<void> {
  const rows = await u.db.search({ id: objectId });
  const obj = rows[0];
  if (!obj) return;
  if (obj.location === holderId) return;
  await u.db.modify(objectId, "$set", { location: holderId });
}

/**
 * Make the holder the thing's owner.
 *
 * The engine rejects u.attr.set() on objects the actor does not own, so a
 * gear thing picked up from a room (or minted by staff for someone else)
 * can never get &equipped until the holder claims it.
 */
export async function claimOwnership(
  u: IUrsamuSDK,
  objectId: string,
  holderId: string,
): Promise<void> {
  const rows = await u.db.search({ id: objectId });
  const obj = rows[0];
  if (!obj) return;
  const owner = obj.state?.owner;
  if (typeof owner === "string" && owner === holderId) return;
  await u.db.modify(objectId, "$set", { "state.owner": holderId });
}

/** Clear &equipped on all other gear of the same kind in inventory. */
export async function clearEquippedOfKind(
  u: IUrsamuSDK,
  holderId: string,
  kind: GearKind,
  exceptId?: string,
): Promise<void> {
  const inv = await listInventoryGear(u, holderId);
  for (const g of inv) {
    if (g.stats.kind !== kind) continue;
    if (exceptId && g.id === exceptId) continue;
    if (!g.stats.equipped) continue;
    await claimOwnership(u, g.id, holderId);
    await setEquipped(u, g.id, false);
  }
}

/**
 * Ensure holder has a gear object for catalog slug: reuse carried, else mint.
 * Does not equip.
 */
export async function ensureGearObject(
  u: IUrsamuSDK,
  opts: { kind: GearKind; slug: string; holderId: string },
): Promise<
  CreateGearResult | CreateGearError | (CreateGearResult & { reused: true })
> {
  const slug = opts.slug.trim().toLowerCase();
  const existing = await findCarriedGear(u, opts.holderId, opts.kind, slug);
  if (existing) {
    return {
      id: existing.id,
      name: existing.name,
      kind: opts.kind,
      slug: existing.stats.slug || slug,
      pairs: [],
      reused: true,
    };
  }
  return createGearObject(u, {
    kind: opts.kind,
    slug,
    locationId: opts.holderId,
    ownerId: opts.holderId,
  });
}

export interface EquipGearResult {
  id: string;
  name: string;
  kind: GearKind;
  slug: string;
  created: boolean;
}

/**
 * Equip catalog gear: find-or-create in inventory, move if needed,
 * clear other same-kind equipped, set &equipped=1.
 */
export async function equipGearFromCatalog(
  u: IUrsamuSDK,
  opts: { kind: GearKind; slug: string; holderId: string },
): Promise<EquipGearResult | CreateGearError> {
  const ensured = await ensureGearObject(u, opts);
  if ("error" in ensured) return ensured;
  await ensureInInventory(u, ensured.id, opts.holderId);
  await claimOwnership(u, ensured.id, opts.holderId);
  await clearEquippedOfKind(u, opts.holderId, opts.kind, ensured.id);
  await setEquipped(u, ensured.id, true);
  return {
    id: ensured.id,
    name: ensured.name,
    kind: ensured.kind,
    slug: ensured.slug,
    created: !("reused" in ensured && ensured.reused),
  };
}

// ─── sheet / display resolution ────────────────────────────────────────────

export type GearDisplaySource = "object" | "sheet";

export interface SheetWeaponLine {
  name: string;
  slug: string;
  detail: string;
  source: GearDisplaySource;
  objectId?: string;
}

export interface SheetArmorLine {
  name: string;
  slug: string;
  detail: string;
  source: GearDisplaySource;
  objectId?: string;
}

export interface SheetGearView {
  weapon: SheetWeaponLine | null;
  armor: SheetArmorLine | null;
}

function weaponDetail(s: WeaponObjectStats | IWeapon): string {
  const dmg = "damage" in s && typeof s.damage === "string"
    ? s.damage
    : formatDamageFormula(s.dmg);
  const hands = s.hands === 2 ? " 2H" : "";
  return `${dmg} ${s.type}${hands}`;
}

function armorDetail(
  s: ArmorObjectStats | IArmor,
): string {
  const p = s.protection;
  const cov = s.coverage ? ` (${s.coverage})` : "";
  return `B${p.bash}/S${p.slash}/Bu${p.bullet}${cov}`;
}

function weaponLineFromStats(
  s: WeaponObjectStats,
  source: GearDisplaySource,
  objectId?: string,
): SheetWeaponLine {
  return {
    name: s.name,
    slug: s.slug,
    detail: weaponDetail(s),
    source,
    objectId,
  };
}

function armorLineFromStats(
  s: ArmorObjectStats,
  source: GearDisplaySource,
  objectId?: string,
): SheetArmorLine {
  return {
    name: s.name,
    slug: s.slug,
    detail: armorDetail(s),
    source,
    objectId,
  };
}

function weaponFromSheetSlug(slug: string): SheetWeaponLine | null {
  const s = slug.trim().toLowerCase();
  if (!s) return null;
  const cat = weaponDef(s);
  if (!cat) {
    return {
      name: s,
      slug: s,
      detail: "(unknown catalog entry)",
      source: "sheet",
    };
  }
  return {
    name: cat.name,
    slug: cat.slug,
    detail: weaponDetail(cat),
    source: "sheet",
  };
}

function armorFromSheetSlug(slug: string): SheetArmorLine | null {
  const s = slug.trim().toLowerCase();
  if (!s) return null;
  const cat = armorDef(s);
  if (!cat) {
    return {
      name: s,
      slug: s,
      detail: "(unknown catalog entry)",
      source: "sheet",
    };
  }
  return {
    name: cat.name,
    slug: cat.slug,
    detail: armorDetail(cat),
    source: "sheet",
  };
}

/**
 * Prefer equipped inventory objects; fall back to sheet slug → catalog.
 * Sheet slugs alone never override a live equipped object of that kind.
 */
export async function resolveSheetGear(
  u: IUrsamuSDK,
  holderId: string,
  sheet?: { weapon?: string; armor?: string },
): Promise<SheetGearView> {
  const inv = await listInventoryGear(u, holderId);
  const eqW = inv.find((g) => g.stats.kind === "weapon" && g.stats.equipped);
  const eqA = inv.find((g) => g.stats.kind === "armor" && g.stats.equipped);

  let weapon: SheetWeaponLine | null = null;
  if (eqW && eqW.stats.kind === "weapon") {
    weapon = weaponLineFromStats(eqW.stats, "object", eqW.id);
  } else if (sheet?.weapon) {
    weapon = weaponFromSheetSlug(sheet.weapon);
  }

  let armor: SheetArmorLine | null = null;
  if (eqA && eqA.stats.kind === "armor") {
    armor = armorLineFromStats(eqA.stats, "object", eqA.id);
  } else if (sheet?.armor) {
    armor = armorFromSheetSlug(sheet.armor);
  }

  return { weapon, armor };
}
