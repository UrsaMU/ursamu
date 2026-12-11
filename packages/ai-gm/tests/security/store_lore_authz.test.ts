// ─── EXPLOIT: store_lore missing wiki auth context ───────────────────────────
//
// VULNERABILITY: packages/ai-gm/tools.ts store_lore POSTs to
//   `${WIKI_BASE}/api/v1/wiki` with only:
//     headers: { "Content-Type": "application/json" }
//   No Authorization (Bearer) header is attached.
//
// Wiki POST create (packages/wiki/src/router.ts handleCreate) requires
//   isStaffUser(userId). userId comes from authenticate(req), which only
//   resolves when Authorization: Bearer <jwt> is present
//   (packages/mush/src/routes/authMiddleware.ts).
//
// IMPACT:
//   1. Intended staff write always fails closed (403) — tool is broken.
//   2. Unauthenticated privileged write attempt: no caller identity, no
//      audit trail, no staff check on the GM side before the POST.
//   3. If wiki auth were misconfigured/open, lore pages would be created
//      anonymously under lore/<category>/<slug>.
//
// Red phase: these tests FAIL before the fix (POST has no auth header).
// Green phase: these tests PASS after store_lore attaches auth context.
//
// HIGH candidate 3 (ai-gm authz).

import { assert, assertEquals, assertStringIncludes } from "@std/assert";
import { store_lore } from "../../tools.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

type CapturedFetch = {
  url: string;
  method: string;
  headers: Headers;
  body: string;
};

function headerMap(init?: HeadersInit): Headers {
  return new Headers(init ?? undefined);
}

async function captureStoreLoreFetch(): Promise<{
  captured: CapturedFetch | null;
  result: string;
}> {
  const originalFetch = globalThis.fetch;
  let captured: CapturedFetch | null = null;

  globalThis.fetch = (
    input: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> => {
    const url = typeof input === "string"
      ? input
      : input instanceof URL
      ? input.toString()
      : input.url;
    const method = (init?.method ?? "GET").toUpperCase();
    const headers = headerMap(init?.headers);
    if (input instanceof Request) {
      input.headers.forEach((v, k) => {
        if (!headers.has(k)) headers.set(k, v);
      });
    }
    const body = typeof init?.body === "string" ? init.body : "";
    captured = { url, method, headers, body };
    // Pretend wiki accepted the write so we exercise the success path
    return Promise.resolve(
      new Response(JSON.stringify({ path: "lore/npcs/x", ok: true }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      }),
    );
  };

  try {
    const result = await store_lore.invoke({
      slug: "authz-probe-npc",
      category: "npcs",
      title: "Authz Probe",
      body: "exploit body — should require staff auth",
    }) as string;
    return { captured, result };
  } finally {
    globalThis.fetch = originalFetch;
  }
}

Deno.test({
  name:
    "SECURITY: store_lore wiki POST must include Authorization Bearer auth context",
  ...OPTS,
  fn: async () => {
    const { captured } = await captureStoreLoreFetch();

    assert(captured !== null, "store_lore must call fetch for wiki create");
    assertEquals(
      captured!.method,
      "POST",
      `expected POST to wiki, got ${captured!.method}`,
    );
    assertStringIncludes(
      captured!.url,
      "/api/v1/wiki",
      `expected wiki create URL, got ${captured!.url}`,
    );

    const auth = captured!.headers.get("authorization") ?? "";

    // BUG today: headers are only { "Content-Type": "application/json" }
    // Fix: attach Authorization: Bearer <staff/service token> so wiki
    // authenticate() resolves a staff userId for handleCreate.
    assert(
      /^Bearer\s+\S+/i.test(auth),
      `BUG: store_lore POSTs without Authorization auth context` +
        ` (got authorization=${JSON.stringify(auth)}). ` +
        `Wiki create requires isStaffUser(userId) via Bearer JWT.`,
    );
  },
});

Deno.test({
  name:
    "SECURITY: store_lore must not issue unauthenticated wiki writes",
  ...OPTS,
  fn: async () => {
    // Privileged write must not go out bare. After the fix, either
    // Authorization is present on the POST, or the tool refuses before
    // fetch (no captured POST) — fail closed.
    const { captured } = await captureStoreLoreFetch();

    if (captured === null) {
      // Fail-closed without attempting the write — acceptable.
      return;
    }

    assertEquals(captured.method, "POST");
    assertStringIncludes(captured.url, "/api/v1/wiki");
    const auth = captured.headers.get("authorization") ?? "";
    assert(
      /^Bearer\s+\S+/i.test(auth),
      "BUG: unauthenticated store_lore wiki POST — missing auth context " +
        "(no Bearer token on write). Refusing the write or attaching a " +
        "staff/service Bearer token is required.",
    );
  },
});
