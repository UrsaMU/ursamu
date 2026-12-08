/** +gear — weapon/armor catalog, equip, and inventory minting.
 * Objects carry cinematic-gear-object/v1 attrs; sheet mirrors slug. */
import { addCmd } from "@ursamu/mush";
import type { IUrsamuSDK } from "@ursamu/mush";
import { armorDef, weaponDef } from "../src/data.ts";
import {
  armorObjectPairs,
  createGearObject,
  equipGearFromCatalog,
  type GearKind,
  weaponObjectPairs,
} from "../src/gear-object.ts";
import {
  formatMigrateReport,
  migrateAllGear,
  migratePlayerGear,
} from "../src/gear-migrate.ts";
import { slugify } from "../src/resolve.ts";
import { showCatalog, showInfo } from "../src/gear-display.ts";
import type { IArmor, IWeapon } from "../src/types.ts";
import { readChar } from "../src/types.ts";
import { saveChar } from "./chargen.ts";
import { isStaff } from "./staff.ts";

/** @deprecated Prefer weaponObjectPairs — kept for tests / legacy mint shape. */
export function weaponAttrs(w: IWeapon): [string, string][] {
  const pairs = weaponObjectPairs(w);
  // Legacy order expected by older tests: dmg, type, skill, range, hands…
  const keys = ["dmg", "type", "skill", "range", "hands", "special"] as const;
  const map = Object.fromEntries(pairs);
  const out: [string, string][] = [];
  for (const k of keys) {
    if (map[k] != null) out.push([k, map[k]]);
  }
  return out;
}

/** @deprecated Prefer armorObjectPairs. */
export function armorAttrs(a: IArmor): [string, string][] {
  const pairs = armorObjectPairs(a);
  const keys = ["bash", "slash", "bullet", "coverage"] as const;
  const map = Object.fromEntries(pairs);
  return keys
    .filter((k) => map[k] != null)
    .map((k) => [k, map[k]] as [string, string]);
}

function resolveKindAndSlug(
  raw: string,
): { kind: GearKind; slug: string } | { error: string } {
  const slug = slugOf(raw);
  if (!slug) return { error: "Usage: +gear/create <slug>" };
  if (armorDef(slug)) return { kind: "armor", slug };
  if (weaponDef(slug)) return { kind: "weapon", slug };
  return { error: `Not found: ${raw}` };
}

async function mintGear(
  u: IUrsamuSDK,
  locationId: string,
  ownerId: string,
  kind: GearKind,
  slug: string,
  whereLabel: string,
): Promise<void> {
  const created = await createGearObject(u, {
    kind,
    slug,
    locationId,
    ownerId,
  });
  if ("error" in created) {
    u.send(`%cr${created.error}%cn`);
    return;
  }
  u.send(
    `%cy${created.name}%cn #${created.id} created ${whereLabel}` +
      ` [${created.pairs.map(([k, v]) => `&${k}=${v}`).join(" ")}]`,
  );
}

async function giveGear(
  u: IUrsamuSDK,
  targetId: string,
  kind: GearKind,
  slug: string,
): Promise<void> {
  await mintGear(u, targetId, targetId, kind, slug, `in ${targetId}`);
}

/** Staff: mint catalog object into inventory (or here=room). */
async function createGearTemplate(
  u: IUrsamuSDK,
  rest: string,
): Promise<void> {
  if (!isStaff(u)) {
    u.send("Permission denied.");
    return;
  }
  // +gear/create <slug>  |  +gear/create <slug>=here  |  +gear/create <slug>=me
  const eq = rest.indexOf("=");
  const slugPart = eq >= 0 ? rest.slice(0, eq).trim() : rest.trim();
  const dest = eq >= 0 ? rest.slice(eq + 1).trim().toLowerCase() : "me";

  const resolved = resolveKindAndSlug(slugPart);
  if ("error" in resolved) {
    u.send(`%cr${resolved.error}%cn`);
    return;
  }

  let locationId = u.me.id;
  let ownerId = u.me.id;
  let whereLabel = "in your inventory";
  if (dest === "here" || dest === "room") {
    locationId = u.here?.id ?? u.me.location ?? u.me.id;
    whereLabel = "here";
  } else if (dest && dest !== "me" && dest !== "self") {
    const target = await u.util.target(u.me, dest, true);
    if (!target) {
      u.send("No such player.");
      return;
    }
    locationId = target.id;
    ownerId = target.id;
    whereLabel = `in ${target.name ?? target.id}`;
  }

  await mintGear(
    u,
    locationId,
    ownerId,
    resolved.kind,
    resolved.slug,
    whereLabel,
  );
}

/** Equip a weapon/armor object from the catalog (creates it if missing). */
export async function wieldOrWear(
  u: IUrsamuSDK,
  kind: GearKind,
  raw: string,
): Promise<void> {
  const slug = slugOf(raw);
  const def = kind === "weapon" ? weaponDef(slug) : armorDef(slug);
  if (!def) {
    u.send(
      kind === "weapon"
        ? `%crUnknown weapon%cn: ${raw}`
        : `%crUnknown armor%cn: ${raw}`,
    );
    return;
  }

  const result = await equipGearFromCatalog(u, {
    kind,
    slug: def.slug,
    holderId: u.me.id,
  });
  if ("error" in result) {
    u.send(`%cr${result.error}%cn`);
    return;
  }

  const c = readChar(u.me.state);
  if (kind === "weapon") c.weapon = result.slug;
  else c.armor = result.slug;
  await saveChar(u, c);

  const verb = kind === "weapon" ? "Wielding" : "Wearing";
  const note = result.created ? " (new)" : "";
  u.send(`${verb} %cy${result.name}%cn${note}.`);
}

export function buildGearCmd() {
  addCmd({
    name: "+gear",
    // Allow +gear/migrate/apply/force (slashes in switch path).
    pattern: /^\+gear(?:\/([\w/-]+))?(?:\s+([\s\S]+))?$/i,
    lock: "connected",
    category: "Cinematic",
    help: `+gear[/<switch>] [<args>]  — Weapons, armor, equipment.

Switches:
  (none)                Weapons catalog.
  /armor                Armor catalog.
  /info <slug>          Details for a weapon or armor.
  /wield <slug>         Legacy alias for +wield.
  /wear <slug>          Equip armor object (create if needed).
  /create <slug>[=me|here|<player>]
                        Staff: mint catalog object. Default=me.
  /give <player>=<slug> Mint into their inventory (admin+).
  /migrate [/apply] [/force] [<player>]
                        Staff: sheet slugs → real objects. Dry-run by
                        default; /apply writes, /force replaces.

Examples:
  +gear
  +gear/armor
  +gear/info sword
  +wield axe
  +gear/wear chain-mail
  +gear/create sword
  +gear/create chain-mail=here
  +gear/give Riley=sword
  +gear/migrate
  +gear/migrate/apply`,
    exec: async (u) => {
      const rawSw = (u.cmd.args[0] ?? "").toLowerCase().trim();
      const rest = u.util.stripSubs(u.cmd.args[1] ?? "").trim();
      // First path segment is the primary switch (migrate/apply → migrate).
      const sw = rawSw.split("/")[0] ?? "";
      switch (sw) {
        case "":
        case "catalog":
          await showCatalog(u, rest.toLowerCase());
          return;
        case "armor":
          await showCatalog(u, "armor");
          return;
        case "info":
          u.send(showInfo(slugOf(rest)));
          return;
        case "wield":
          await wieldOrWear(u, "weapon", rest);
          return;
        case "wear":
          await wieldOrWear(u, "armor", rest);
          return;
        case "create":
          await createGearTemplate(u, rest);
          return;
        case "migrate":
          await runMigrate(u, rawSw, rest);
          return;
        case "give": {
          if (!isStaff(u)) {
            u.send("Permission denied.");
            return;
          }
          const [who, slugPart] = rest.split("=");
          const target = await u.util.target(u.me, who?.trim() ?? "", true);
          if (!target) {
            u.send("No such player.");
            return;
          }
          const resolved = resolveKindAndSlug(slugPart ?? "");
          if ("error" in resolved) {
            u.send(`%cr${resolved.error}%cn`);
            return;
          }
          await giveGear(u, target.id, resolved.kind, resolved.slug);
          return;
        }
        default:
          u.send(`%crUnknown switch%cn: /${sw}`);
          return;
      }
    },
  });
}

function slugOf(s: string): string {
  return slugify(s);
}

/**
 * +gear/migrate [apply] [force] [<player>]
 * Switch may be "migrate" with rest "apply force Name" or pattern
 * only captures first segment — also accept rest tokens.
 */
async function runMigrate(
  u: IUrsamuSDK,
  sw: string,
  rest: string,
): Promise<void> {
  if (!isStaff(u)) {
    u.send("Permission denied.");
    return;
  }

  const tokens = rest.split(/\s+/).map((t) => t.trim()).filter(Boolean);
  const flags = new Set(tokens.map((t) => t.toLowerCase()));
  // Support +gear/migrate/apply via rest starting with apply, or compound sw
  const apply = sw.includes("apply") || flags.has("apply") ||
    flags.has("confirm") || flags.has("run");
  const force = sw.includes("force") || flags.has("force");

  const nameTok = tokens.find((t) =>
    !/^(apply|confirm|run|force|dry-?run|all)$/i.test(t)
  );

  let playerIds: string[] | undefined;
  if (nameTok) {
    const target = await u.util.target(u.me, nameTok, true);
    if (!target) {
      u.send("No such player.");
      return;
    }
    playerIds = [target.id];
    const report = await migratePlayerGear(u, target, {
      dryRun: !apply,
      force,
    }).then((p) => ({
      dryRun: !apply,
      force,
      players: [p],
      summary: {
        scanned: 1,
        changed: p.slots.filter((s) =>
          s.action.startsWith("would-") ||
          s.action === "create-equip" ||
          s.action === "equip-existing"
        ).length,
        skipped: p.slots.filter((s) =>
          s.action.startsWith("skip-") &&
          s.action !== "skip-empty"
        ).length,
        errors: p.errors.length,
      },
    }));
    u.send(formatMigrateReport(report));
    return;
  }

  const report = await migrateAllGear(u, {
    dryRun: !apply,
    force,
    playerIds,
  });
  u.send(formatMigrateReport(report));
}
