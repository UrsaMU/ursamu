/** gear-hooks — get/drop/give reactions (unit, mocked dbojs paths). */
import { assertEquals } from "@std/assert";
import {
  handleGearDrop,
  handleGearGet,
  type ObjectGetGate,
  type ObjectMovedEvent,
  onObjectGet,
  onObjectMoved,
} from "../src/gear-hooks.ts";

/**
 * Lightweight harness: we only exercise gate + routing that does not
 * need live dbojs when identity fails closed (unknown object → no-op).
 */

Deno.test("onObjectGet — unknown thing leaves allow unchanged", async () => {
  const gate: ObjectGetGate = {
    actor: { id: "p1" },
    thing: { id: "missing-obj" },
    allow: true,
    message: "",
  };
  await onObjectGet(gate);
  assertEquals(gate.allow, true);
});

Deno.test("onObjectGet — does not override prior deny", async () => {
  const gate: ObjectGetGate = {
    actor: { id: "p1" },
    thing: { id: "missing-obj" },
    allow: false,
    message: "nope",
  };
  await onObjectGet(gate);
  assertEquals(gate.allow, false);
  assertEquals(gate.message, "nope");
});

Deno.test("onObjectMoved — routes get/drop/give without throw", async () => {
  const base: ObjectMovedEvent = {
    objectId: "no-such",
    from: "p1",
    to: "room1",
    actorId: "p1",
  };
  await onObjectMoved({ ...base, cause: "get" });
  await onObjectMoved({ ...base, cause: "drop" });
  await onObjectMoved({ ...base, cause: "give", to: "p2" });
  await onObjectMoved({ ...base, cause: "put", to: "bag1" });
  await handleGearGet({ ...base, cause: "get", to: "p1", from: "room1" });
  await handleGearDrop({ ...base, cause: "drop" });
});

Deno.test("onObjectMoved — no-op when from === to", async () => {
  await onObjectMoved({
    objectId: "x",
    from: "p1",
    to: "p1",
    cause: "drop",
  });
});
