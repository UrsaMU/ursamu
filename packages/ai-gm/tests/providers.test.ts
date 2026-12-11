import { assertEquals, assertExists } from "@std/assert";
import { createModel, hasApiKey, resolveProvider } from "../providers.ts";
import { DEFAULT_CONFIG } from "../schema.ts";

Deno.test("providers: GEMINI_API_KEY selects google + gemini-2.5-flash", () => {
  const prevGemini = Deno.env.get("GEMINI_API_KEY");
  const prevGoogle = Deno.env.get("GOOGLE_API_KEY");
  const prevAnth = Deno.env.get("ANTHROPIC_API_KEY");
  const prevProv = Deno.env.get("GM_PROVIDER");
  try {
    Deno.env.delete("GOOGLE_API_KEY");
    Deno.env.delete("ANTHROPIC_API_KEY");
    Deno.env.delete("GM_PROVIDER");
    Deno.env.set("GEMINI_API_KEY", "test-gemini-key");

    assertEquals(resolveProvider(), "google");
    assertEquals(hasApiKey("google"), true);

    const model = createModel({
      ...DEFAULT_CONFIG,
      provider: "google",
      model: "",
      updatedAt: 0,
    });
    assertExists(model);
    assertEquals(
      (model as unknown as { model?: string }).model,
      "gemini-2.5-flash",
    );
  } finally {
    if (prevGemini !== undefined) Deno.env.set("GEMINI_API_KEY", prevGemini);
    else Deno.env.delete("GEMINI_API_KEY");
    if (prevGoogle !== undefined) Deno.env.set("GOOGLE_API_KEY", prevGoogle);
    else Deno.env.delete("GOOGLE_API_KEY");
    if (prevAnth !== undefined) Deno.env.set("ANTHROPIC_API_KEY", prevAnth);
    else Deno.env.delete("ANTHROPIC_API_KEY");
    if (prevProv !== undefined) Deno.env.set("GM_PROVIDER", prevProv);
    else Deno.env.delete("GM_PROVIDER");
  }
});
