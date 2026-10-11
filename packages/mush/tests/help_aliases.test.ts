/**
 * Help fallback + commands patterns.
 *
 * Regression coverage for Volund's report:
 *   - `help`, `+help`, `@help` must all route to help (never autosay/Huh)
 *   - `+help/set|del|reload` must NOT be swallowed by the help alias
 *   - `commands` / `@commands` / `+commands` must match the discovery cmd
 *
 * (The @ursamu/help plugin's own HELP_PATTERN is tested in
 * packages/help/tests/help_aliases.test.ts.)
 */
import { assertEquals } from "@std/assert";
import {
  COMMANDS_PATTERN,
  HELP_FALLBACK_PATTERN,
} from "../src/verbs/help-fallback.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

Deno.test("HELP_FALLBACK_PATTERN: bare aliases match", OPTS, () => {
  for (const input of ["help", "+help", "@help", "help mail", "+help foo"]) {
    assertEquals(
      HELP_FALLBACK_PATTERN.test(input),
      true,
      `expected match: ${input}`,
    );
  }
});

Deno.test("HELP_FALLBACK_PATTERN: help/section matches", OPTS, () => {
  const m = "help/section mail".match(HELP_FALLBACK_PATTERN);
  assertEquals(m?.[1], "section");
  assertEquals(m?.[2], "mail");
});

Deno.test("HELP_FALLBACK_PATTERN: admin subs not swallowed", OPTS, () => {
  for (
    const input of ["+help/set x=y", "+help/del x", "+help/reload"]
  ) {
    assertEquals(
      HELP_FALLBACK_PATTERN.test(input),
      false,
      `must not match: ${input}`,
    );
  }
});

Deno.test("COMMANDS_PATTERN: all aliases match", OPTS, () => {
  for (
    const input of ["commands", "@commands", "+commands", "commands combat"]
  ) {
    assertEquals(
      COMMANDS_PATTERN.test(input),
      true,
      `expected match: ${input}`,
    );
  }
  const m = "commands combat".match(COMMANDS_PATTERN);
  // Bare category lands in the rest group (args[1]); /switch in args[0].
  assertEquals(m?.[1], undefined);
  assertEquals(m?.[2], "combat");
  const m2 = "commands/combat".match(COMMANDS_PATTERN);
  assertEquals(m2?.[1], "combat");
});
