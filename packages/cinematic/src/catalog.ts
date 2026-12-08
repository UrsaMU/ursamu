/** Catalog renderers for +cg/catalog / +skills / +powers / etc. */
import {
  POWERS,
  QUALITIES,
  SKILLS,
  templateDef,
  templateForQuality,
  traitDef,
} from "./data.ts";
import type { IPrereq } from "./types.ts";

/**
 * Detail view for one trait: its price, rules, package, and the powers
 * that go with it.
 */
export function traitInfo(slug: string): string {
  const q = traitDef(slug);
  if (!q) return `%crNot found%cn: ${slug}`;
  const out: string[] = [];
  out.push(`%ch${q.name}%cn`);
  const kind = "kind" in q ? q.kind : "power";
  const rated = "perLevel" in q && q.perLevel;
  const max = "max" in q ? q.max : undefined;
  const levels = "levelCosts" in q ? q.levelCosts : undefined;
  const shape = levels?.length ? "tiers" : rated ? "a rating" : "bought once";
  out.push(
    `  ${cap(kind)}   Cost: ${q.cost}${rated ? "/level" : ""}` +
      `${max && max > 1 ? `   Max: ${max}` : ""}`,
  );
  out.push(`  Set with: +cg/quality ${slug}=<level>  (${shape})`);
  if (levels?.length) {
    out.push(
      `  Tiers: ${levels.map((c, i) => `L${i + 1} ${c}`).join(", ")}` +
        ` points`,
    );
  } else if (!rated) {
    out.push(`  Price: ${q.cost} Quality point(s), bought once`);
  } else {
    out.push(`  Price: ${q.cost} Quality point(s) per level`);
  }
  if (q.desc) {
    for (const line of wrap(q.desc, 72)) out.push(`  ${line}`);
  }
  const tpl = templateForQuality(slug);
  if (tpl) {
    const t = templateDef(tpl);
    if (t) {
      const bonus = Object.entries(t.attrBonus ?? {})
        .map(([k, v]) => `${cap(k)} +${v}`).join(", ");
      if (bonus) out.push(`  Package: ${bonus}`);
      if (t.weaknesses) out.push(`  Weaknesses: ${t.weaknesses}`);
      const inc = (t.includes ?? [])
        .map((i) => `${traitDef(i.slug)?.name ?? i.slug} ${i.level}`).join(
          ", ",
        );
      if (inc) out.push(`  Grants: ${inc}`);
    }
  }
  if (q.prereq) {
    out.push(`  Needs: ${describePrereq(q.prereq)}`);
  }
  if (q.approval) {
    for (const line of wrap(`Staff approval: ${q.approval}`, 72)) {
      out.push(`  ${line}`);
    }
  }
  const assoc = q.associated ?? [];
  if (assoc.length) {
    out.push(`  Powers:`);
    for (const a of assoc) {
      const def = traitDef(a);
      if (!def) continue;
      const bits = [
        def.name.padEnd(20),
        String(def.cost).padStart(3) +
        ("perLevel" in def && def.perLevel ? "/lvl" : ""),
      ];
      if (def.prereq) bits.push(`needs ${describePrereq(def.prereq)}`);
      if (def.approval) bits.push("staff approval");
      out.push(`    ${bits.join("  ")}`);
    }
  }
  if (q.source) out.push(`  Source: ${q.source}`);
  return out.join("%r");
}

/** Human-readable prerequisite summary. */
function describePrereq(p: IPrereq): string {
  const parts: string[] = [];
  if (p.q) parts.push(p.q);
  if (p.qLevel) parts.push(`${p.qLevel[0]} ${p.qLevel[1]}+`);
  if (p.qCount) parts.push(`${p.qCount[1]} ${p.qCount[0]} powers`);
  if (p.age) parts.push(`age ${p.age}+`);
  if (p.attr) parts.push(`${p.attr[0]} ${p.attr[1]}+`);
  if (p.skill) parts.push(`${p.skill[0]} ${p.skill[1]}+`);
  if (p.tier) parts.push(`tier ${p.tier}`);
  if (p.any) {
    parts.push(
      "any of " + p.any.map((a) => describePrereq(a)).join(" / "),
    );
  }
  return parts.join(", ") || "none";
}

/** Wrap prose to a column width. */
function wrap(text: string, width: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    if (line && line.length + 1 + w.length > width) {
      lines.push(line);
      line = w;
    } else {
      line = line ? `${line} ${w}` : w;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function catalog(what: string): string {
  const head = `%ch${"NAME".padEnd(34)}COST  RATED  MAX%cn`;
  const rule = "-".repeat(78);
  if (what === "powers") {
    const lines = [
      `%ch${"POWER".padEnd(30)}${"COST".padStart(5)}` +
      `  LVLD  MAX  PREREQ%cn`,
      rule,
    ];
    for (const pw of POWERS) {
      lines.push(
        ` ${pw.name.padEnd(29)} ${String(pw.cost).padStart(5)}` +
          `${pw.perLevel ? "  yes" : "   no"}` +
          `${pw.max ? String(pw.max).padStart(5) : "    --"}` +
          `  ${pw.prereq ? "yes" : "--"}`,
      );
    }
    lines.push("");
    lines.push(
      ` Prerequisites are enforced at purchase; approval notes show` +
        ` on +cg/next review.`,
    );
    return lines.join("%r");
  }
  if (what === "skills") {
    const lines = [`%ch${"SKILL".padEnd(24)}LINKED ATTR%cn`, rule];
    for (const s of SKILLS) {
      lines.push(` ${s.name.padEnd(23)} ${s.attr}`);
    }
    return lines.join("%r");
  }
  const kind = what === "drawbacks" ? "drawback" : "quality";
  const lines = [head, rule];
  for (
    const q of QUALITIES.filter((x) => x.kind === kind || x.kind === "either")
  ) {
    lines.push(
      ` ${q.name.padEnd(33)} ${String(q.cost).padStart(4)}` +
        `${q.perLevel ? "  yes" : "   no"}` +
        `${q.max ? String(q.max).padStart(5) : "    --"}`,
    );
  }
  return lines.join("%r");
}
