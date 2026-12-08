/**
 * One-time migration: sheet slug gear (c.weapon / c.armor) → real objects.
 *
 * Safety:
 * - Staff-only (enforced by command).
 * - Default dry-run (preview only).
 * - Idempotent: skips when equipped object already matches slug.
 * - Does not override a different already-equipped object (unless force).
 * - Unknown catalog slugs are reported and skipped.
 * - Optional per-player target.
 */
import type { IDBObj, IUrsamuSDK } from "@ursamu/mush";
import { armorDef, weaponDef } from "./data.ts";
import {
  equipGearFromCatalog,
  type GearKind,
  listInventoryGear,
} from "./gear-object.ts";
import { readChar } from "./types.ts";

export type MigrateAction =
  | "skip-empty"
  | "skip-unknown"
  | "skip-already"
  | "skip-conflict"
  | "equip-existing"
  | "create-equip"
  | "would-equip-existing"
  | "would-create-equip";

export interface MigrateSlotResult {
  kind: GearKind;
  slug: string;
  action: MigrateAction;
  detail: string;
  objectId?: string;
}

export interface MigratePlayerResult {
  playerId: string;
  playerName: string;
  slots: MigrateSlotResult[];
  errors: string[];
}

export interface MigrateReport {
  dryRun: boolean;
  force: boolean;
  players: MigratePlayerResult[];
  summary: {
    scanned: number;
    changed: number;
    skipped: number;
    errors: number;
  };
}

export interface MigrateOptions {
  /** Preview only — no db writes. Default true. */
  dryRun?: boolean;
  /** If an other slug is already equipped, replace it. Default false. */
  force?: boolean;
  /** Limit to these player ids (empty = all players from scan). */
  playerIds?: string[];
}

function flagsHasPlayer(flags: unknown): boolean {
  if (!flags) return false;
  if (flags instanceof Set) return flags.has("player");
  if (typeof flags === "string") {
    return flags.toLowerCase().split(/\s+/).includes("player");
  }
  return false;
}

function catalogOk(kind: GearKind, slug: string): boolean {
  return kind === "weapon" ? !!weaponDef(slug) : !!armorDef(slug);
}

async function planSlot(
  u: IUrsamuSDK,
  holderId: string,
  kind: GearKind,
  rawSlug: string,
  opts: { dryRun: boolean; force: boolean },
): Promise<MigrateSlotResult> {
  const slug = rawSlug.trim().toLowerCase();
  if (!slug) {
    return {
      kind,
      slug: "",
      action: "skip-empty",
      detail: "no sheet slug",
    };
  }
  if (!catalogOk(kind, slug)) {
    return {
      kind,
      slug,
      action: "skip-unknown",
      detail: `not in catalog`,
    };
  }

  const inv = await listInventoryGear(u, holderId);
  const equipped = inv.find((g) => g.stats.kind === kind && g.stats.equipped);
  if (equipped) {
    const eqSlug = equipped.stats.slug.toLowerCase();
    if (eqSlug === slug) {
      return {
        kind,
        slug,
        action: "skip-already",
        detail: `already equipped #${equipped.id} ${equipped.name}`,
        objectId: equipped.id,
      };
    }
    if (!opts.force) {
      return {
        kind,
        slug,
        action: "skip-conflict",
        detail: `equipped #${equipped.id} (${
          eqSlug || equipped.name
        }) ≠ sheet ${slug}; use force`,
        objectId: equipped.id,
      };
    }
  }

  const carried = inv.find((g) =>
    g.stats.kind === kind && g.stats.slug.toLowerCase() === slug
  );

  if (opts.dryRun) {
    if (carried) {
      return {
        kind,
        slug,
        action: "would-equip-existing",
        detail: `would equip #${carried.id} ${carried.name}`,
        objectId: carried.id,
      };
    }
    return {
      kind,
      slug,
      action: "would-create-equip",
      detail: `would mint and equip ${slug}`,
    };
  }

  const result = await equipGearFromCatalog(u, {
    kind,
    slug,
    holderId,
  });
  if ("error" in result) {
    return {
      kind,
      slug,
      action: "skip-unknown",
      detail: result.error,
    };
  }
  return {
    kind,
    slug: result.slug,
    action: result.created ? "create-equip" : "equip-existing",
    detail: result.created
      ? `minted #${result.id} ${result.name}`
      : `equipped #${result.id} ${result.name}`,
    objectId: result.id,
  };
}

/**
 * Migrate one character's sheet weapon/armor slugs into inventory objects.
 * When applying, re-saves sheet slugs (normalized) after equip.
 */
export async function migratePlayerGear(
  u: IUrsamuSDK,
  player: IDBObj,
  opts: { dryRun: boolean; force: boolean },
): Promise<MigratePlayerResult> {
  const out: MigratePlayerResult = {
    playerId: player.id,
    playerName: player.name ?? player.id,
    slots: [],
    errors: [],
  };
  try {
    const c = readChar(player.state);
    out.slots.push(
      await planSlot(u, player.id, "weapon", c.weapon ?? "", opts),
    );
    out.slots.push(
      await planSlot(u, player.id, "armor", c.armor ?? "", opts),
    );

    if (!opts.dryRun) {
      // Re-read sheet and normalize slugs from successful equip actions
      let dirty = false;
      const next = readChar(player.state);
      for (const slot of out.slots) {
        if (
          slot.action === "create-equip" ||
          slot.action === "equip-existing"
        ) {
          if (slot.kind === "weapon" && next.weapon !== slot.slug) {
            next.weapon = slot.slug;
            dirty = true;
          }
          if (slot.kind === "armor" && next.armor !== slot.slug) {
            next.armor = slot.slug;
            dirty = true;
          }
        }
      }
      if (dirty) {
        // saveChar always writes u.me — write target directly
        await u.db.modify(player.id, "$set", {
          "state.cinematic": next,
        });
      }
    }
  } catch (e) {
    out.errors.push(e instanceof Error ? e.message : String(e));
  }
  return out;
}

/** List player objects via SDK search. */
export async function listPlayers(u: IUrsamuSDK): Promise<IDBObj[]> {
  const rows = await u.db.search({ flags: /player/i });
  return rows.filter((o) => flagsHasPlayer(o.flags));
}

/**
 * Run migration across all (or selected) players.
 * Uses a temporary actor context for inventory ops: equipGearFromCatalog
 * only needs holderId; u.me is not required for mint location.
 */
export async function migrateAllGear(
  u: IUrsamuSDK,
  options: MigrateOptions = {},
): Promise<MigrateReport> {
  const dryRun = options.dryRun !== false;
  const force = options.force === true;
  const filter = new Set(
    (options.playerIds ?? []).map((id) => id.trim()).filter(Boolean),
  );

  let players = await listPlayers(u);
  if (filter.size > 0) {
    players = players.filter((p) => filter.has(p.id));
  }

  const results: MigratePlayerResult[] = [];
  for (const p of players) {
    // Only touch players who have cinematic state or sheet gear
    const c = readChar(p.state);
    if (!c.weapon && !c.armor && !hasCinematicBlob(p)) {
      continue;
    }
    if (!c.weapon && !c.armor) continue;
    results.push(await migratePlayerGear(u, p, { dryRun, force }));
  }

  return buildReport(dryRun, force, results);
}

function hasCinematicBlob(p: IDBObj): boolean {
  const st = p.state as Record<string, unknown> | undefined;
  return st?.cinematic != null && typeof st.cinematic === "object";
}

function buildReport(
  dryRun: boolean,
  force: boolean,
  players: MigratePlayerResult[],
): MigrateReport {
  let changed = 0;
  let skipped = 0;
  let errors = 0;
  const changeActs = new Set([
    "create-equip",
    "equip-existing",
    "would-create-equip",
    "would-equip-existing",
  ]);
  const skipActs = new Set([
    "skip-empty",
    "skip-unknown",
    "skip-already",
    "skip-conflict",
  ]);
  for (const p of players) {
    errors += p.errors.length;
    for (const s of p.slots) {
      if (changeActs.has(s.action)) changed++;
      else if (skipActs.has(s.action) && s.action !== "skip-empty") {
        skipped++;
      }
    }
  }
  return {
    dryRun,
    force,
    players,
    summary: {
      scanned: players.length,
      changed,
      skipped,
      errors,
    },
  };
}

/** Format report for MUSH send (ANSI-light). */
export function formatMigrateReport(r: MigrateReport): string {
  const lines: string[] = [];
  const mode = r.dryRun ? "%cyDRY-RUN%cn (no writes)" : "%crAPPLY%cn";
  lines.push(
    `%ch+gear/migrate%cn ${mode}` +
      (r.force ? " %crFORCE%cn" : ""),
  );
  lines.push(
    ` Scanned ${r.summary.scanned} player(s) with sheet gear.` +
      ` Changed/planned ${r.summary.changed},` +
      ` skipped ${r.summary.skipped},` +
      ` errors ${r.summary.errors}.`,
  );
  if (r.players.length === 0) {
    lines.push(" No characters with weapon/armor sheet slugs found.");
  }
  for (const p of r.players) {
    lines.push(`%ch${p.playerName}%cn (#${p.playerId})`);
    for (const s of p.slots) {
      if (s.action === "skip-empty") continue;
      lines.push(
        `  ${s.kind} ${s.slug || "—"}: ${s.action} — ${s.detail}`,
      );
    }
    for (const e of p.errors) {
      lines.push(`  %crerror%cn: ${e}`);
    }
  }
  if (r.dryRun && r.summary.changed > 0) {
    lines.push(
      " Re-run with %ch+gear/migrate/apply%cn to write objects." +
        " Add %ch/force%cn to replace conflicting equipped gear.",
    );
  }
  return lines.join("%r");
}
