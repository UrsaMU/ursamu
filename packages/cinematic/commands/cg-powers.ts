/** +cg tier/template/status/contact handlers. */
import type { IUrsamuSDK } from "@ursamu/mush";
import type { CharTypeSlug, ICinChar } from "../src/types.ts";
import { CHAR_TYPES, TEMPLATES } from "../src/data.ts";
import { SPECIES, speciesDef } from "../src/species.ts";
import { setTemplate } from "../src/template.ts";
import { validatePool } from "../src/validation.ts";
import { addTrait, done } from "./cg-actions.ts";

const TIER_ALIASES: Record<string, CharTypeSlug> = {
  mortal: "whitehat",
  whitehat: "whitehat",
  hero: "hero",
  veteran: "experienced",
  experienced: "experienced",
};

function slug(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, "-");
}

export async function setTier(
  u: IUrsamuSDK,
  c: ICinChar,
  rest: string,
): Promise<void> {
  const ct = TIER_ALIASES[slug(rest)];
  if (!ct) {
    u.send("%crTier must be Mortal, Hero, or Veteran.%cn");
    return;
  }
  const before = structuredClone(c);
  c.type = ct;
  const t = CHAR_TYPES.find((x) => x.slug === ct);
  // supplement Ch.1: the tier sets the starting pools. Only grant the tier's
  // Drama Points while none have been spent — otherwise a tier change
  // would refill the pool.
  if ((c.dramaSpent ?? 0) === 0) {
    c.dramaPoints = t?.dramaPoints ?? 0;
  }
  const pool = validatePool(c);
  if (pool !== true) {
    Object.assign(c, before);
    u.send(`%cr${pool}%cn`);
    return;
  }
  await done(u, c);
}

export async function setType(
  u: IUrsamuSDK,
  c: ICinChar,
  rest: string,
): Promise<void> {
  const before = structuredClone(c);
  const err = setTemplate(c, rest);
  if (err) {
    u.send(
      `%cr${err}%cn. Options: ` +
        TEMPLATES.map((x) => x.name).join(", "),
    );
    return;
  }
  const pool = validatePool(c);
  if (pool !== true) {
    Object.assign(c, before);
    u.send(`%cr${pool}%cn`);
    return;
  }
  await done(u, c);
}

export async function setSpecies(
  u: IUrsamuSDK,
  c: ICinChar,
  rest: string,
): Promise<void> {
  const sp_slug = slug(rest);
  if (!sp_slug || sp_slug === "none") {
    c.species = "";
    await done(u, c);
    u.send("Species cleared.");
    return;
  }
  const sp = speciesDef(sp_slug);
  if (!sp) {
    u.send(
      "%crUnknown species%cn. Options: " +
        SPECIES.map((x) => x.name).join(", "),
    );
    return;
  }
  if (c.template?.toLowerCase() !== "lycanthrope") {
    u.send("%crSpecies requires the Lycanthrope template.%cn");
    return;
  }
  c.species = sp.slug;
  await done(u, c);
  u.send(
    `Species: %cy${sp.name}%cn — ${sp.note ?? ""} No Quality cost.`,
  );
}

export async function setStatus(
  u: IUrsamuSDK,
  c: ICinChar,
  rest: string,
): Promise<void> {
  const [org, lvl] = rest.split("=");
  if (!org.trim()) {
    u.send("Usage: +cg/status=<Organization>=<Rating>");
    return;
  }
  await addTrait(u, c, `status=${lvl || 1}:${org.trim()}`, "quality");
}

export async function setContact(
  u: IUrsamuSDK,
  c: ICinChar,
  rest: string,
): Promise<void> {
  const [group, lvl] = rest.split("=");
  if (!group.trim()) {
    u.send("Usage: +cg/contact=<Group>=<Rating>");
    return;
  }
  await addTrait(
    u,
    c,
    `contacts=${lvl || 1}:${group.trim()}`,
    "quality",
  );
}
