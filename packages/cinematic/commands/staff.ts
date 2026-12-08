/** Staff approval — approve/reject branches of +chargen (admin+). */
import type { IUrsamuSDK } from "@ursamu/mush";
import { conferAll } from "../src/gifts.ts";
import {
  chargenWarnings,
  checkPrereqs,
  checkRequired,
  duplicateWeaknesses,
  staffReviewItems,
  validatePool,
} from "../src/validation.ts";
import { type ICinChar, readChar } from "../src/types.ts";

export function isStaff(u: IUrsamuSDK): boolean {
  return u.me.flags.has("admin") || u.me.flags.has("wizard") ||
    u.me.flags.has("superuser");
}

/**
 * Approval gate (supplement Ch.10).
 *
 * Staff re-validates the sheet rather than trusting the submitter, and
 * items that need staff sign-off must be acknowledged explicitly.
 */
function approvalReport(c: ICinChar): {
  errors: string[];
  review: string[];
  warnings: string[];
} {
  const errors = checkRequired(c);
  for (const e of checkPrereqs(c, "").errors) errors.push(e);
  for (const e of duplicateWeaknesses(c)) errors.push(e);
  return {
    errors,
    review: staffReviewItems(c),
    warnings: chargenWarnings(c),
  };
}

/**
 * Staff audit (supplement Ch.1 pool change).
 *
 * Lists character sheets that no longer pass the current rules. Sheets that
 * only fail the point-pool check are grandfathered onto the legacy pool
 * rule, so characters built under the older supplement keep working.
 */
export async function handleAudit(
  u: IUrsamuSDK,
  rest: string,
): Promise<void> {
  if (!isStaff(u)) {
    u.send("Permission denied.");
    return;
  }
  const apply = /\bapply\b/i.test(rest);
  const players = await u.db.search({ flags: /player/i });
  let flagged = 0;
  for (const p of players) {
    const c = readChar(p.state);
    if (!c.type) continue;
    const pool = validatePool(c);
    const problems = [
      ...checkRequired(c).filter((x) => x !== pool),
      ...checkPrereqs(c, "").errors,
      ...duplicateWeaknesses(c),
    ];
    const poolProblem = pool === true ? [] : [pool];
    if (!problems.length && !poolProblem.length) continue;
    flagged++;
    u.send(
      `${p.name ?? p.id}: ${[...poolProblem, ...problems].join("; ")}`,
    );
    if (apply && !problems.length && poolProblem.length && !c.legacyPools) {
      await u.db.modify(p.id, "$set", {
        "state.cinematic": { ...c, legacyPools: true },
      });
      u.send(`  -> legacy pool rule applied (supplement Ch.1 migration).`);
    }
  }
  u.send(
    flagged
      ? `${flagged} character(s) need attention.` +
        (apply ? "" : " Re-run with /apply to grandfather pool-only sheets.")
      : "All characters pass the current rules.",
  );
}

export async function handleStaff(
  u: IUrsamuSDK,
  sw: string,
  arg: string,
): Promise<void> {
  if (!isStaff(u)) {
    u.send("Permission denied.");
    return;
  }
  const [name, noteRaw] = arg.split("=");
  const confirmed = (noteRaw ?? "").trim().toLowerCase() === "ok";
  const target = await u.util.target(u.me, name.trim(), true);
  if (!target) {
    u.send("No such player.");
    return;
  }
  const c = readChar(target.state);
  if (c.status !== "submitted") {
    u.send("Character is not submitted.");
    return;
  }
  if (sw === "approve") {
    const { errors, review, warnings } = approvalReport(c);
    if (errors.length) {
      u.send(`%crCannot approve%cn — ${errors.join("; ")}`);
      return;
    }
    if (review.length && !confirmed) {
      u.send("%crStaff review required%cn —");
      for (const r of review) u.send(` - ${r}`);
      u.send(`Re-approve with %ch+chargen/approve ${name.trim()}=ok%cn.`);
      return;
    }
    if (warnings.length) {
      u.send("%cyAdvisory:%cn");
      for (const w of warnings) u.send(` - ${w}`);
    }
    c.status = "approved";
    c.reviewedBy = u.me.name ?? "staff";
    const conferred = conferAll(c, c.reviewedBy);
    const next: ICinChar = { ...c };
    await u.db.modify(target.id, "$set", {
      "state.cinematic": next,
    });
    u.send(
      `${target.name} approved.` +
        (conferred.length ? ` Gifts conferred: ${conferred.join(", ")}.` : ""),
    );
    if (review.length) {
      u.send("Approved with staff sign-off: " + review.join("; ") + ".");
    }
    u.send("Your character has been %cgapproved%cn.", target.id);
    return;
  }
  const note = u.util.stripSubs(noteRaw ?? "").trim();
  c.status = "revision";
  c.reviewNote = note;
  await u.db.modify(target.id, "$set", {
    "state.cinematic": { ...c },
  });
  u.send(`${target.name} returned for revision.`);
  u.send(`Character returned: ${note || "see staff"}.`, target.id);
}
