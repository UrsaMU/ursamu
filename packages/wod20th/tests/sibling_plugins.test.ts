// tests/sibling_plugins.test.ts -- pure unit tests for missingSiblingPlugins.
import { assertEquals } from "@std/assert";
import {
  missingSiblingPlugins,
  SIBLING_PLUGINS,
} from "../core/siblingPlugins.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

Deno.test("missingSiblingPlugins flags all when list empty", OPTS, () => {
  const miss = missingSiblingPlugins([]);
  assertEquals(miss.map((m) => m.id), SIBLING_PLUGINS.map((s) => s.id));
});

Deno.test("missingSiblingPlugins empty when all present", OPTS, () => {
  const miss = missingSiblingPlugins([
    "@ursamu/mail",
    "@ursamu/channels",
    "@ursamu/wod20th",
  ]);
  assertEquals(miss, []);
});

Deno.test("missingSiblingPlugins reports only the absent one", OPTS, () => {
  const miss = missingSiblingPlugins(["@ursamu/mail"]);
  assertEquals(miss.map((m) => m.id), ["@ursamu/channels"]);
});

Deno.test("missingSiblingPlugins null/undefined treated as empty", OPTS, () => {
  assertEquals(missingSiblingPlugins(null).length, SIBLING_PLUGINS.length);
  assertEquals(
    missingSiblingPlugins(undefined).length,
    SIBLING_PLUGINS.length,
  );
});

Deno.test("missingSiblingPlugins matches ursamu/mail without @", OPTS, () => {
  const miss = missingSiblingPlugins([
    "ursamu/mail",
    "ursamu/channels",
  ]);
  assertEquals(miss, []);
});
