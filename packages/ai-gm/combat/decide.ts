/**
 * LLM-backed combat decision maker for @ursamu/combat `combat:decide` hook.
 * Falls back to a deterministic tactical decision when no API key is present
 * or when the model call fails.
 */
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { createModel, loadConfig } from "../providers.ts";

export interface CombatParticipantLike {
  actorId: string;
  name: string;
  kind: "pc" | "npc";
  isOut: boolean;
}

export interface CombatActorViewLike {
  id: string;
  name: string;
  kind: "pc" | "npc";
  isOut: boolean;
  healthFrac: number;
  aiKey?: string;
  tags?: string[];
  meta?: Record<string, unknown>;
}

export interface CombatBrainCtxLike {
  encounter: {
    id: string;
    roomId: string;
    round: number;
    log?: string[];
  };
  self: CombatParticipantLike;
  selfView: CombatActorViewLike;
  others: CombatParticipantLike[];
  views: Map<string, CombatActorViewLike>;
}

export type CombatActionLike =
  | {
    type: "attack";
    targetId: string;
    weaponId?: string;
    abilityId?: string;
    flavor?: string;
  }
  | { type: "defend"; flavor?: string }
  | { type: "flee"; note?: string; flavor?: string }
  | { type: "wait"; note?: string; flavor?: string };

const LLM_KEYS = new Set(["llm", "ai-gm", "aigm", "gm"]);

export function isLlmCombatKey(key: string | undefined): boolean {
  return LLM_KEYS.has((key ?? "").toLowerCase().trim());
}

function enemiesOf(ctx: CombatBrainCtxLike): CombatParticipantLike[] {
  const wantKind = ctx.self.kind === "npc" ? "pc" : "npc";
  return ctx.others.filter((o) => !o.isOut && o.kind === wantKind);
}

function weaponNameOf(ctx: CombatBrainCtxLike): string {
  const wpn = ctx.selfView.meta?.weapon;
  if (typeof wpn === "string" && wpn.trim()) return wpn.trim();
  const tag = (ctx.selfView.tags ?? []).find((t) =>
    t.toLowerCase().startsWith("weapon:")
  );
  return tag ? tag.slice("weapon:".length).trim() || "weapon" : "weapon";
}

function abilityIdOf(ctx: CombatBrainCtxLike): string | undefined {
  const tag = (ctx.selfView.tags ?? []).find((t) =>
    t.toLowerCase().startsWith("ability:")
  );
  return tag ? tag.slice("ability:".length).trim() || undefined : undefined;
}

/** Deterministic tactical fallback when no LLM key is configured or call fails. */
export function fallbackCombatDecision(
  ctx: CombatBrainCtxLike,
): CombatActionLike {
  const foes = enemiesOf(ctx);
  const who = ctx.selfView.name || ctx.self.name || "The creature";
  const wpn = weaponNameOf(ctx);

  if (!foes.length) {
    return {
      type: "defend",
      flavor: `[AI-GM] ${who} holds position, scanning for threats.`,
    };
  }

  // Pick lowest-HP conscious enemy to press the advantage.
  const sorted = [...foes].sort((a, b) => {
    const ha = ctx.views.get(a.actorId)?.healthFrac ?? 1;
    const hb = ctx.views.get(b.actorId)?.healthFrac ?? 1;
    return ha - hb;
  });
  const target = sorted[0];
  const abil = abilityIdOf(ctx);
  const tHp = ctx.views.get(target.actorId)?.healthFrac ?? 1;

  const flavor = tHp < 0.5
    ? `[AI-GM] ${who} presses the advantage against ${target.name} with ${wpn}!`
    : `[AI-GM] ${who} sizes up ${target.name} and strikes with ${wpn}.`;

  return {
    type: "attack",
    targetId: target.actorId,
    ...(abil ? { abilityId: abil } : {}),
    flavor,
  };
}

/** Parse raw LLM JSON (with or without code fences) into a legal CombatAction. */
export function parseCombatDecision(
  raw: string,
  ctx: CombatBrainCtxLike,
): CombatActionLike {
  const cleaned = raw
    .replace(/```json\s*/gi, "")
    .replace(/```\s*/g, "")
    .trim();
  const match = cleaned.match(/\{[\s\S]*\}/);
  if (!match) return fallbackCombatDecision(ctx);

  try {
    const parsed = JSON.parse(match[0]) as {
      action?: string;
      targetId?: string;
      flavor?: string;
    };
    const act = String(parsed.action ?? "").toLowerCase().trim();
    const who = ctx.selfView.name || ctx.self.name || "The creature";
    const flavor = typeof parsed.flavor === "string" && parsed.flavor.trim()
      ? parsed.flavor.trim()
      : undefined;

    if (act === "defend") {
      return {
        type: "defend",
        flavor: flavor ?? `[AI-GM] ${who} raises a guard.`,
      };
    }
    if (act === "flee") {
      return {
        type: "flee",
        flavor: flavor ?? `[AI-GM] ${who} breaks away to flee!`,
      };
    }
    if (act === "wait") {
      return {
        type: "wait",
        flavor: flavor ?? `[AI-GM] ${who} bides their time.`,
      };
    }
    if (act === "attack") {
      const foes = enemiesOf(ctx);
      if (!foes.length) return fallbackCombatDecision(ctx);
      const valid = foes.find((f) => f.actorId === parsed.targetId);
      const target = valid ?? foes[0];
      const abil = abilityIdOf(ctx);
      return {
        type: "attack",
        targetId: target.actorId,
        ...(abil ? { abilityId: abil } : {}),
        flavor: flavor ??
          `[AI-GM] ${who} attacks ${target.name} with ${weaponNameOf(ctx)}.`,
      };
    }
  } catch {
    /* fall through */
  }
  return fallbackCombatDecision(ctx);
}

function buildCombatPrompt(ctx: CombatBrainCtxLike): string {
  const foes = enemiesOf(ctx).map((f) => {
    const v = ctx.views.get(f.actorId);
    const pct = Math.round((v?.healthFrac ?? 1) * 100);
    return `- ${f.name} (targetId="${f.actorId}", hp=${pct}%)`;
  });
  const recent = (ctx.encounter.log ?? []).slice(-4).join("\n");
  return [
    `You are the AI combat tactician for NPC "${ctx.selfView.name}" (HP ${
      Math.round(ctx.selfView.healthFrac * 100)
    }%, weapon: ${weaponNameOf(ctx)}).`,
    `Round: ${ctx.encounter.round}.`,
    `Conscious foes:\n${foes.join("\n") || "(none)"}`,
    recent ? `Recent combat log:\n${recent}` : "",
    `Respond ONLY with JSON: {"action":"attack"|"defend"|"flee"|"wait","targetId":"<id>","flavor":"<one short dramatic sentence prefixed with [AI-GM] >"}.`,
  ].filter(Boolean).join("\n\n");
}

export interface DecideCombatOptions {
  model?: BaseChatModel | null;
}

export async function decideCombatAction(
  ctx: CombatBrainCtxLike,
  opts: DecideCombatOptions = {},
): Promise<CombatActionLike> {
  let model = opts.model;
  if (model === undefined) {
    try {
      const cfg = await loadConfig();
      model = createModel(cfg);
    } catch {
      model = null;
    }
  }
  if (!model) {
    return fallbackCombatDecision(ctx);
  }
  try {
    const prompt = buildCombatPrompt(ctx);
    const res = await model.invoke(prompt);
    const text = typeof res?.content === "string"
      ? res.content
      : Array.isArray(res?.content)
      ? res.content.map((c) =>
        typeof c === "string"
          ? c
          : (c as { text?: string }).text ?? ""
      ).join("")
      : "";
    return parseCombatDecision(text, ctx);
  } catch {
    return fallbackCombatDecision(ctx);
  }
}
