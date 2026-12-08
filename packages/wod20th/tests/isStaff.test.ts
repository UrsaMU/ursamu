// tests/isStaff.test.ts -- shared isStaff / isStaffUser semantics.
import { assertEquals } from "@std/assert";
import type { IUrsamuSDK } from "@ursamu/ursamu";
import { isStaff, isStaffUser } from "../core/isStaff.ts";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

function mockU(flags: string[]): IUrsamuSDK {
  return {
    me: { flags: new Set(flags) },
  } as unknown as IUrsamuSDK;
}

Deno.test("isStaff true for admin, wizard, superuser each alone", OPTS, () => {
  assertEquals(isStaff(mockU(["admin"])), true);
  assertEquals(isStaff(mockU(["wizard"])), true);
  assertEquals(isStaff(mockU(["superuser"])), true);
});

Deno.test("isStaff false for plain player / connected only", OPTS, () => {
  assertEquals(isStaff(mockU(["player", "connected"])), false);
  assertEquals(isStaff(mockU([])), false);
});

Deno.test(
  "isStaff false when only a fictional 'staff' flag is set",
  OPTS,
  () => {
    assertEquals(isStaff(mockU(["staff"])), false);
    assertEquals(isStaff(mockU(["player", "staff", "connected"])), false);
  },
);

Deno.test("isStaffUser mirrors isStaff", OPTS, () => {
  for (
    const flags of [
      ["admin"],
      ["wizard"],
      ["superuser"],
      ["player"],
      ["staff"],
      [],
    ]
  ) {
    const u = mockU(flags);
    assertEquals(isStaffUser(u), isStaff(u));
  }
});
