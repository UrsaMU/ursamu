/**
 * Unmatched bare text defaults to say (not Huh).
 */
import { assertEquals } from "@std/assert";
import {
  isHelpLikeVerb,
  isRegisteredCmdVerb,
  shouldDefaultToSay,
} from "../src/commands/addCmd.ts";
import type { ICmd } from "../src/commands/types.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

Deno.test("shouldDefaultToSay: speech yes", OPTS, () => {
  assertEquals(shouldDefaultToSay("Hello there"), true);
  assertEquals(shouldDefaultToSay("how are you?"), true);
});

Deno.test("shouldDefaultToSay: pose/say shortcuts no", OPTS, () => {
  assertEquals(shouldDefaultToSay(":waves"), false);
  assertEquals(shouldDefaultToSay(";grins"), false);
  assertEquals(shouldDefaultToSay('"Hello"'), false);
  assertEquals(shouldDefaultToSay("'hi"), false);
  assertEquals(shouldDefaultToSay("say hi"), false);
  assertEquals(shouldDefaultToSay("pose dances"), false);
});

Deno.test("shouldDefaultToSay: staff prefixes no", OPTS, () => {
  assertEquals(shouldDefaultToSay("@name me=x"), false);
  assertEquals(shouldDefaultToSay("+who"), false);
  assertEquals(shouldDefaultToSay("/foo"), false);
});

Deno.test("shouldDefaultToSay: empty no", OPTS, () => {
  assertEquals(shouldDefaultToSay(""), false);
  assertEquals(shouldDefaultToSay("   "), false);
});

Deno.test("isRegisteredCmdVerb blocks speech rewrite", OPTS, () => {
  const cmds = [
    { name: "wield", pattern: /^wield/i },
    { name: "+wear", pattern: /^\+wear/i },
  ] as ICmd[];
  assertEquals(isRegisteredCmdVerb("wield #1", cmds), true);
  assertEquals(isRegisteredCmdVerb("Wield gun", cmds), true);
  assertEquals(isRegisteredCmdVerb("+wear vest", cmds), true);
  assertEquals(isRegisteredCmdVerb("wear vest", cmds), true);
  assertEquals(isRegisteredCmdVerb("hello there", cmds), false);
  assertEquals(isRegisteredCmdVerb("say wield", cmds), false);
});

Deno.test("isHelpLikeVerb: help/commands forms", OPTS, () => {
  assertEquals(isHelpLikeVerb("help"), true);
  assertEquals(isHelpLikeVerb("help mail"), true);
  assertEquals(isHelpLikeVerb("help/section mail"), true);
  assertEquals(isHelpLikeVerb("+help"), true);
  assertEquals(isHelpLikeVerb("+help foo"), true);
  assertEquals(isHelpLikeVerb("@help"), true);
  assertEquals(isHelpLikeVerb("commands"), true);
  assertEquals(isHelpLikeVerb("@commands"), true);
  assertEquals(isHelpLikeVerb("+commands combat"), true);
  assertEquals(isHelpLikeVerb("hello there"), false);
  assertEquals(isHelpLikeVerb("helper"), false);
  assertEquals(isHelpLikeVerb(""), false);
});

Deno.test("shouldDefaultToSay: never swallows help-like verbs", OPTS, () => {
  // Volund trap: bare `help` with no help plugin became `say "help"`.
  assertEquals(shouldDefaultToSay("help"), false);
  assertEquals(shouldDefaultToSay("help mail"), false);
  assertEquals(shouldDefaultToSay("commands"), false);
  assertEquals(shouldDefaultToSay("commands combat"), false);
});
