/** +chargen — Cinematic Unisystem character generation. */
import { addCmd } from "@ursamu/mush";
import type { IUrsamuSDK } from "@ursamu/mush";
import { charType } from "../src/data.ts";
import { checkRequired, validatePool } from "../src/validation.ts";
import { formatTypes } from "../src/tables.ts";
import { handleAudit, handleStaff } from "./staff.ts";
import {
  blankChar,
  type CharTypeSlug,
  type ICinChar,
  readChar,
} from "../src/types.ts";

export async function saveChar(
  u: IUrsamuSDK,
  c: ICinChar,
): Promise<void> {
  await u.db.modify(u.me.id, "$set", { "state.cinematic": c });
}

export function buildChargenCmd() {
  return addCmd({
    name: "+chargen",
    pattern: /^\+chargen(?:\/(\S+))?(?:\s+(.*))?$/i,
    lock: "connected",
    category: "Cinematic",
    help: `+chargen[/<switch>] [<args>]  — Cinematic Unisystem chargen.

Switches:
  /start            Begin a new cast member (resets draft).
  /type <slug>      Set type: whitehat, hero, experienced.
  /older            Toggle Older Set: +10 skill points.
  /submit           Submit for staff approval.
  /approve <player>[=ok]
                    Approve a submitted sheet (admin+). Staff review
                    items (Attribute over 5, Veteran tier) need =ok.
  /reject <p>=<n>   Return for revision (admin+).
  /audit [/apply]   List sheets that fail the current rules (admin+).
                    /apply grandfathers pool-only sheets.
  /reset            Wipe the character.

Examples:
  +chargen/start
  +chargen/type hero
  +chargen/older
  +chargen/submit
  +chargen/audit
  +chargen/reject Bob=skills over budget`,
    exec: async (u) => {
      const sw = (u.cmd.args[0] ?? "").toLowerCase().trim();
      const arg = u.util.stripSubs(u.cmd.args[1] ?? "").trim();
      let c = readChar(u.me.state);
      if (sw === "start") {
        c = blankChar();
        c.status = "draft";
        await saveChar(u, c);
        u.send(
          "Chargen started. Set your type with " +
            `%ch+chargen/type <whitehat|hero|experienced>%cn.`,
        );
        return;
      }
      if (sw === "type") {
        const t = charType(arg.toLowerCase());
        if (!t) {
          u.send(`%crUnknown type%cn. ${formatTypes()}`);
          return;
        }
        const before = structuredClone(c);
        c.type = t.slug as CharTypeSlug;
        if ((c.dramaSpent ?? 0) === 0) {
          c.dramaPoints = t.dramaPoints;
        }
        const pool = validatePool(c);
        if (pool !== true) {
          Object.assign(c, before);
          u.send(`%cr${pool}%cn`);
          return;
        }
        c.status = "draft";
        await saveChar(u, c);
        u.send(
          `Type set: %cy${t.name}%cn ` +
            `(${t.attrPoints} attr, ${t.qualityPoints} qual, ` +
            `${t.skillPoints} skill, ${t.dramaPoints} drama).`,
        );
        return;
      }
      if (sw === "older") {
        if (c.status === "approved") {
          u.send("Character is locked.");
          return;
        }
        if (c.status === "none") {
          u.send("No character. Use %ch+chargen/start%cn.");
          return;
        }
        c.older = !c.older;
        await saveChar(u, c);
        const t = charType(c.type);
        const budget = (t?.skillPoints ?? 0) + (c.older ? 10 : 0);
        u.send(
          c.older
            ? `%cyOlder Set%cn: +10 skill points (budget now ${budget}).` +
              ` Okay it with your Director at approval.`
            : `Older Set off. Skill budget back to ${budget}.`,
        );
        return;
      }
      if (sw === "submit") {
        if (c.status === "approved") {
          u.send("Character is locked.");
          return;
        }
        const missing = checkRequired(c);
        if (missing.length) {
          u.send(
            `%crCannot submit%cn — missing: ` + missing.join("; "),
          );
          return;
        }
        c.status = "submitted";
        await saveChar(u, c);
        u.send("Character submitted for approval.");
        return;
      }
      if (sw === "approve" || sw === "reject") {
        await handleStaff(u, sw, arg);
        return;
      }
      if (sw === "audit") {
        await handleAudit(u, arg);
        return;
      }
      if (sw === "reset") {
        await u.db.modify(u.me.id, "$unset", {
          "state.cinematic": "",
        });
        u.send("Character wiped.");
        return;
      }
      u.send(
        c.status === "none"
          ? "No character. Use %ch+chargen/start%cn."
          : `%ch+chargen%cn status: ${c.status}`,
      );
    },
  });
}
