import { assertEquals, assertExists } from "@std/assert";
import { gameHooks } from "@ursamu/mush";
import {
  type CombatBrainCtxLike,
  decideCombatAction,
  fallbackCombatDecision,
  isLlmCombatKey,
  parseCombatDecision,
} from "../combat/decide.ts";
import {
  type CombatDecideHookPayload,
  initAiGmCombat,
  removeAiGmCombat,
} from "../combat/wire.ts";

function sampleCtx(): CombatBrainCtxLike {
  const pc1 = { actorId: "pc-1", name: "Almaric", kind: "pc" as const, isOut: false };
  const pc2 = { actorId: "pc-2", name: "Boran", kind: "pc" as const, isOut: false };
  const npc = { actorId: "npc-1", name: "Goblin Shaman", kind: "npc" as const, isOut: false };
  const views = new Map([
    [
      "pc-1",
      {
        id: "pc-1",
        name: "Almaric",
        kind: "pc" as const,
        isOut: false,
        healthFrac: 0.9,
      },
    ],
    [
      "pc-2",
      {
        id: "pc-2",
        name: "Boran",
        kind: "pc" as const,
        isOut: false,
        healthFrac: 0.35,
      },
    ],
  ]);
  return {
    encounter: { id: "enc-1", roomId: "r-1", round: 1, log: [] },
    self: npc,
    selfView: {
      id: "npc-1",
      name: "Goblin Shaman",
      kind: "npc",
      isOut: false,
      healthFrac: 1,
      aiKey: "llm",
      tags: ["weapon:Hex Staff", "ability:hex_bolt"],
      meta: { weapon: "Hex Staff" },
    },
    others: [pc1, pc2],
    views,
  };
}

Deno.test("ai-gm combat: isLlmCombatKey matches llm/ai-gm keys", () => {
  assertEquals(isLlmCombatKey("llm"), true);
  assertEquals(isLlmCombatKey("ai-gm"), true);
  assertEquals(isLlmCombatKey("aggressive"), false);
  assertEquals(isLlmCombatKey(""), false);
});

Deno.test("ai-gm combat: fallback targets lowest-HP conscious enemy", () => {
  const act = fallbackCombatDecision(sampleCtx());
  assertEquals(act.type, "attack");
  if (act.type === "attack") {
    assertEquals(act.targetId, "pc-2");
    assertEquals(act.abilityId, "hex_bolt");
    assertEquals(act.flavor?.includes("[AI-GM]"), true);
  }
});

Deno.test("ai-gm combat: parseCombatDecision parses fenced JSON", () => {
  const act = parseCombatDecision(
    '```json\n{"action":"attack","targetId":"pc-1","flavor":"[AI-GM] Shaman hurls a hex!"}\n```',
    sampleCtx(),
  );
  assertEquals(act.type, "attack");
  if (act.type === "attack") {
    assertEquals(act.targetId, "pc-1");
    assertEquals(act.flavor, "[AI-GM] Shaman hurls a hex!");
  }
});

Deno.test("ai-gm combat: decideCombatAction uses injected model", async () => {
  const fakeModel = {
    invoke: () =>
      Promise.resolve({
        content: '{"action":"defend","flavor":"[AI-GM] Shaman raises a ward."}',
      }),
  } as unknown as import("@langchain/core/language_models/chat_models").BaseChatModel;

  const act = await decideCombatAction(sampleCtx(), { model: fakeModel });
  assertEquals(act.type, "defend");
  assertEquals(act.flavor, "[AI-GM] Shaman raises a ward.");
});

Deno.test("ai-gm combat: wire claims combat:decide for aiKey=llm only", async () => {
  removeAiGmCombat();
  initAiGmCombat({ model: null });

  const ctx = sampleCtx();
  const payload: CombatDecideHookPayload = {
    ...ctx,
    handled: false,
    action: null,
  };
  // deno-lint-ignore no-explicit-any
  await (gameHooks as any).emit("combat:decide", payload);
  assertEquals(payload.handled, true);
  assertExists(payload.action);
  assertEquals(payload.action?.type, "attack");

  // Non-LLM aiKey should not be claimed
  const jsonPayload: CombatDecideHookPayload = {
    ...ctx,
    selfView: { ...ctx.selfView, aiKey: "aggressive" },
    handled: false,
    action: null,
  };
  // deno-lint-ignore no-explicit-any
  await (gameHooks as any).emit("combat:decide", jsonPayload);
  assertEquals(jsonPayload.handled, false);
  assertEquals(jsonPayload.action, null);

  removeAiGmCombat();
});
