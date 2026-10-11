/**
 * HELP_PATTERN alias coverage — Volund's "+help and @help don't work".
 *
 *   - `help`, `+help`, `@help` (bare and with topic) route to help
 *   - `help/section <name>` still parses the section switch
 *   - `+help/set|del|reload` are NOT swallowed (admin cmds register after
 *     `help` and would otherwise be shadowed)
 */
import { assertEquals } from "@std/assert";
import { HELP_PATTERN } from "../src/commands.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

Deno.test("HELP_PATTERN: bare aliases match", OPTS, () => {
  for (
    const input of ["help", "+help", "@help", "help mail", "+help foo"]
  ) {
    assertEquals(HELP_PATTERN.test(input), true, `expected match: ${input}`);
  }
});

Deno.test("HELP_PATTERN: help/section parses", OPTS, () => {
  const m = "help/section mail".match(HELP_PATTERN);
  assertEquals(m?.[1], "section");
  assertEquals(m?.[2], "mail");
});

Deno.test("HELP_PATTERN: admin subs not swallowed", OPTS, () => {
  for (
    const input of ["+help/set x=y", "+help/del x", "+help/reload"]
  ) {
    assertEquals(HELP_PATTERN.test(input), false, `must not match: ${input}`);
  }
});
