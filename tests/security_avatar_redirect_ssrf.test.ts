/**
 * tests/security_avatar_redirect_ssrf.test.ts
 *
 * [MEDIUM #2] SSRF via unrestricted fetch redirects in avatar-fetch.
 *
 * VULNERABILITY (pre-fix): packages/mush/src/verbs/avatar-fetch.ts
 *   fetchAndValidate() called fetch(url) with default redirect:"follow".
 *   DNS/private-host checks run only on the *initial* URL. A public host
 *   can 302 to http://169.254.169.254/ or 127.0.0.1 after the check,
 *   bypassing isPrivateHost / resolvePublicIps (redirect-based SSRF).
 *
 * FIX: pass redirect: "error" (and a fetch timeout) so Deno does not
 * follow Location headers to unvalidated private targets.
 *
 * Red: assert fetchAndValidate issues fetch with redirect:"error".
 * Green: production sets redirect:"error" on the avatar image fetch.
 */
import { assert, assertEquals } from "@std/assert";
import { fetchAndValidate } from "../packages/mush/src/verbs/avatar-fetch.ts";
import type { IUrsamuSDK } from "../packages/mush/src/commands/types.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

type CapturedFetch = {
  url: string;
  redirect: RequestRedirect | undefined;
  hasSignal: boolean;
};

function mockSdk(): IUrsamuSDK {
  return {
    send: (_msg: string) => {},
  } as unknown as IUrsamuSDK;
}

async function captureAvatarFetch(
  urlStr: string,
): Promise<{ captured: CapturedFetch | null }> {
  const originalFetch = globalThis.fetch;
  const originalResolveDns = Deno.resolveDns;
  let captured: CapturedFetch | null = null;

  // Public A record so resolvePublicIps allows the host through.
  // deno-lint-ignore no-explicit-any
  (Deno as any).resolveDns = (
    _hostname: string,
    _recordType: string,
  ): Promise<string[]> => Promise.resolve(["93.184.216.34"]);

  globalThis.fetch = (
    input: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> => {
    const url = typeof input === "string"
      ? input
      : input instanceof URL
      ? input.toString()
      : input.url;
    captured = {
      url,
      redirect: init?.redirect,
      hasSignal: init?.signal != null,
    };
    // Benign image body so fetchAndValidate can complete.
    return Promise.resolve(
      new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), {
        status: 200,
        headers: { "Content-Type": "image/png" },
      }),
    );
  };

  try {
    await fetchAndValidate(new URL(urlStr), mockSdk());
    return { captured };
  } finally {
    globalThis.fetch = originalFetch;
    Deno.resolveDns = originalResolveDns;
  }
}

Deno.test({
  name:
    "SECURITY MED#2: avatar fetch must set redirect:error " +
    "(block redirect SSRF to private IP)",
  ...OPTS,
  fn: async () => {
    const { captured } = await captureAvatarFetch(
      "https://example.com/avatar.png",
    );

    assert(
      captured !== null,
      "fetchAndValidate must call fetch for a public image URL",
    );

    // BUG (unrestricted): default redirect is "follow" — attacker host
    // can 302 to 169.254.169.254 / 127.0.0.1 after DNS check passes.
    // FIX: redirect: "error" rejects any Location-based hop.
    assertEquals(
      captured!.redirect,
      "error",
      "VULNERABLE: avatar-fetch fetch() missing redirect:'error' — " +
        `got redirect=${JSON.stringify(captured!.redirect)}. ` +
        "Default follow lets a public URL redirect into private SSRF targets.",
    );
  },
});

Deno.test({
  name:
    "SECURITY MED#2: avatar fetch must not follow redirects by default",
  ...OPTS,
  fn: async () => {
    const { captured } = await captureAvatarFetch(
      "http://example.com/pic.png",
    );

    assert(captured !== null, "fetchAndValidate must call fetch");

    // Explicit deny-list of unsafe modes (default / follow / manual
    // still expose hop targets or opaque redirect semantics).
    assert(
      captured!.redirect === "error",
      "BUG: unrestricted redirect mode on avatar image fetch " +
        `(got ${JSON.stringify(captured!.redirect)}). ` +
        "Must be redirect:'error' so Location cannot bypass SSRF guards.",
    );
  },
});
