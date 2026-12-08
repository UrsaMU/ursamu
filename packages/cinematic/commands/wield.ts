/** +wield — equip a weapon object (created from the catalog if needed). */
import { addCmd } from "@ursamu/mush";
import type { IUrsamuSDK } from "@ursamu/mush";
import { wieldOrWear } from "./gear.ts";

export function buildWieldCmd(): void {
  addCmd({
    name: "+wield",
    pattern: /^\+wield(?:\s+(.*))?$/i,
    lock: "connected",
    category: "Cinematic",
    help: `+wield <slug>  — Wield a weapon (creates the object if needed).

The weapon becomes a real inventory object with &kind=weapon and
&equipped=1, and your sheet mirror updates. Dropping or giving the
weapon away clears &equipped.

Examples:
  +wield sword
  +wield quarterstaff`,
    exec: async (u: IUrsamuSDK) => {
      const raw = u.util.stripSubs(u.cmd.args[0] ?? "").trim();
      if (!raw) {
        u.send("Usage: +wield <slug>");
        return;
      }
      await wieldOrWear(u, "weapon", raw);
    },
  });
}
