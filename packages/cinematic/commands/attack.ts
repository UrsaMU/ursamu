/** +attack — attack resolution (base rulessupplement Ch.2). */
import { addCmd } from "@ursamu/mush";
import type { IUrsamuSDK } from "@ursamu/mush";
import { weaponDef } from "../src/data.ts";
import { listInventoryGear } from "../src/gear-object.ts";
import { applyDamage, harmPrompts } from "../src/injury.ts";
import { resolveDamage } from "../src/damage.ts";
import { bestDefenseSkill, successLevels } from "../src/rules.ts";
import { type ICinChar, readChar } from "../src/types.ts";
import {
  bulletDivisor,
  reducedDamageDivisor,
  vulnerabilityMultiplier,
} from "../src/vampire.ts";

const UNARMED = "unarmed";

function d10(): number {
  return 1 + Math.floor(Math.random() * 10);
}

/** The attack skill a weapon uses; unarmed attacks use Kung Fu. */
function attackSkill(slug: string): string {
  if (slug === UNARMED) return "kung-fu";
  return weaponDef(slug)?.skill ?? "kung-fu";
}

/** Armour the target is wearing, if any. */
function armorOf(
  rows: Awaited<ReturnType<typeof listInventoryGear>>,
) {
  for (const g of rows) {
    if (g.stats.kind !== "armor") continue;
    if (!g.stats.equipped) continue;
    return g.stats.protection;
  }
  return undefined;
}

async function doAttack(
  u: IUrsamuSDK,
  c: ICinChar,
  rest: string,
): Promise<void> {
  const [who, spec] = rest.split("=");
  const target = await u.util.target(u.me, (who ?? "").trim(), true);
  if (!target) {
    u.send("No such character.");
    return;
  }
  const [weaponPart, how] = (spec ?? "").trim().split("/");
  const weaponSlug = (weaponPart ?? UNARMED).trim().toLowerCase() || UNARMED;
  if (weaponSlug !== UNARMED && !weaponDef(weaponSlug)) {
    u.send(`%crUnknown weapon%cn: ${weaponSlug}.`);
    return;
  }
  const tc = readChar(target.state);
  const skill = attackSkill(weaponSlug);
  const attackTotal = d10() + (c.attrs.dexterity ?? 0) + (c.skills[skill] ?? 0);
  const defSkill = bestDefenseSkill(tc);
  const defTotal = d10() + (tc.skills[defSkill] ?? 0);
  const name = u.util.displayName(target, u.me);
  const howSlug = (how ?? "").trim().toLowerCase();

  if (attackTotal < 9) {
    u.send(
      `You attack ${name} and miss (${attackTotal} against 9).`,
    );
    return;
  }
  if (defTotal >= attackTotal) {
    u.send(
      `${name} defends (${defTotal} against your ${attackTotal}) — ` +
        `ties go to the defender.`,
    );
    return;
  }

  const sl = successLevels(attackTotal);
  const gear = await listInventoryGear(u, target.id);
  const prot = armorOf(gear);
  const armor = prot
    ? {
      slug: "equipped",
      name: "Armour",
      protection: prot,
      coverage: "",
    }
    : null;
  const weapon = weaponSlug === UNARMED ? "baton" : weaponSlug;
  const damageType = weaponDef(weapon)?.type ?? "Bash";
  const out = resolveDamage({
    weapon,
    strength: c.attrs.strength ?? 0,
    successLevels: sl,
    armor,
    bulletDivisor: bulletDivisor(tc),
    damageType,
    reducedDamageDivisor: reducedDamageDivisor(tc, damageType),
    vulnerabilityMultiplier: vulnerabilityMultiplier(tc, howSlug),
  });

  const r = applyDamage(tc, out.final);
  await u.db.modify(target.id, "$set", { "state.cinematic": { ...tc } });
  u.send(
    `You hit ${name} for %cr${out.final}%cn damage ` +
      `(${attackTotal}, ${sl} SL; ${out.type}). ` +
      `Life Points: %cy${r.rem}%cn / ${r.max}.`,
  );
  const prompts = harmPrompts(tc, r);
  u.send(
    `${name} takes ${out.final} damage and is left at ` +
      `${r.rem} of ${r.max} Life Points.` +
      (prompts.length ? ` ${prompts.join(" ")}` : ""),
    target.id,
  );
}

export function buildAttackCmd() {
  addCmd({
    name: "+attack",
    pattern: /^\+attack(?:\s+(.+))?$/i,
    lock: "connected",
    category: "Cinematic",
    help: `+attack <target>=<weapon>[/<how>]  — Attack someone.

Rolls d10 + Dexterity + the weapon's skill (Kung Fu unarmed, Getting
Medieval for blades, Gun Fu for firearms) against 9. The defender
rolls their best defence skill; ties go to the defender. Damage is
base + Success Levels, minus armour, then the type multiplier.
Vulnerabilities can be exploited: /sunlight, /holy, /stake,
/beheading.

Examples:
  +attack Riley=sword
  +attack Riley=pistol
  +attack Riley=stake/stake`,
    exec: async (u) => {
      const c = readChar(u.me.state);
      await doAttack(
        u,
        c,
        u.util.stripSubs(u.cmd.args[0] ?? "").trim(),
      );
    },
  });
}
