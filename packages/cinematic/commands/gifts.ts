/** +gift — supernatural gifts: staff conferral and revocation.
 * Purchase buys the quality with points; approval or +gift/grant
 * confers the package (Anita Blake supplement). */
import { addCmd } from "@ursamu/mush";
import { conferGift, isGiftable, revokeGift } from "../src/gifts.ts";
import { traitCost } from "../src/rules.ts";
import { slugify } from "../src/resolve.ts";
import { readChar } from "../src/types.ts";
import { isStaff } from "./staff.ts";

export function buildGiftCmds() {
  addCmd({
    name: "+gift",
    pattern: /^\+gift(?:\/(\S+))?(?:\s+(.*))?$/i,
    lock: "connected",
    category: "Cinematic",
    help: `+gift[/<switch>]  — Supernatural gifts ledger.

Switches:
  (none)               List your conferred gifts.
  /grant <p>=<trait>   Confer a template/power gift (staff+).
  /grant <p>=<t>/free  The same, at no cost (staff+).
  /revoke <p>=<trait>  Revoke a conferred gift (staff+).

A conferred trait still costs its points — the grant waives the
prerequisites, not the price. Use /free for a Director's gift.

Giftable: vampire, werewolf, revenant, animator qualities;
master-vampire and psychic-feeding powers (staff only).

Examples:
  +gift
  +gift/grant Riley=vampire
  +gift/grant Riley=vampire/free
  +gift/revoke Riley=vampire`,
    exec: async (u) => {
      const sw = (u.cmd.args[0] ?? "").toLowerCase().trim();
      const rest = u.util.stripSubs(u.cmd.args[1] ?? "").trim();
      const c = readChar(u.me.state);
      if (!sw) {
        const gifts = c.gifts ?? [];
        u.send(
          gifts.length
            ? `Gifts: ${
              gifts.map((g) =>
                `${g.quality}${g.template ? ` (${g.template})` : ""}` +
                ` by ${g.conferredBy}`
              ).join("; ")
            }.`
            : "No conferred gifts.",
        );
        return;
      }
      if (sw !== "grant" && sw !== "revoke") {
        u.send("Usage: +gift[/grant|/revoke] <player>=<trait>");
        return;
      }
      if (!isStaff(u)) {
        u.send("Permission denied.");
        return;
      }
      const [who, what] = rest.split("=");
      const target = await u.util.target(u.me, (who ?? "").trim(), true);
      const raw = (what ?? "").trim();
      const free = /\/free\b/i.test(raw);
      const slug = slugify(raw.replace(/\/free\b/i, "").trim());
      if (!target || !slug) {
        u.send(`Usage: +gift/${sw} <player>=<trait>`);
        return;
      }
      if (!isGiftable(slug)) {
        u.send(`${slug} is not conferrable as a gift.`);
        return;
      }
      const tc = readChar(target.state);
      if (sw === "grant") {
        const err = conferGift(tc, slug, u.me.name ?? "staff", free);
        if (err) {
          u.send(`%cr${err}%cn`);
          return;
        }
        await u.db.modify(target.id, "$set", {
          "state.cinematic": { ...tc },
        });
        const cost = free
          ? "%cyno cost (Director's gift)%cn"
          : `%cy${traitCost(slug, 1)} Quality point(s) charged%cn`;
        u.send(`${target.name} granted %cy${slug}%cn — ${cost}.`);
        u.send(
          `A gift is conferred upon you: %cy${slug}%cn` +
            ` (by ${u.me.name ?? "staff"}).`,
          target.id,
        );
        return;
      }
      if (!revokeGift(tc, slug)) {
        u.send(`${target.name} does not hold ${slug}.`);
        return;
      }
      await u.db.modify(target.id, "$set", {
        "state.cinematic": { ...tc },
      });
      u.send(`${slug} revoked from ${target.name}.`);
      u.send(`Your gift has been revoked: %cr${slug}%cn.`, target.id);
    },
  });
}
