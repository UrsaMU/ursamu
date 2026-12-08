/**
 * Regression test for channels-list-unauth-lock-exposure:
 * GET /api/v1/channels must not expose locked/staff channels or lock
 * expressions to unauthenticated or non-staff callers.
 */
import { assertEquals } from "@std/assert";
import { createToken, DBO } from "@ursamu/core";
import {
  authenticate,
  chans,
  dbojs,
  mushHandleRequest,
  setAuthenticator,
} from "@ursamu/mush";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

const PLAYER_ID = "ch_list_player1";
const ADMIN_ID = "ch_list_admin1";
const ADMIN_CHAN_ID = "ch_list_admin_chan";
const OPEN_CHAN_ID = "ch_list_open_chan";

async function cleanup() {
  await dbojs.delete({ id: PLAYER_ID }).catch(() => {});
  await dbojs.delete({ id: ADMIN_ID }).catch(() => {});
  await chans.delete({ id: ADMIN_CHAN_ID }).catch(() => {});
  await chans.delete({ id: OPEN_CHAN_ID }).catch(() => {});
}

Deno.test("channels list lock exposure — setup fixtures", OPTS, async () => {
  setAuthenticator(authenticate);
  await cleanup();
  await dbojs.create({
    id: PLAYER_ID,
    flags: "player connected",
    data: { name: "ListPlayer" },
  });
  await dbojs.create({
    id: ADMIN_ID,
    flags: "player admin connected",
    data: { name: "ListAdmin" },
  });
  await chans.create({
    id: ADMIN_CHAN_ID,
    name: "StaffOnlyChan",
    alias: "stf",
    header: "[STAFF]",
    lock: "connected admin+",
    logHistory: true,
  } as never);
  await chans.create({
    id: OPEN_CHAN_ID,
    name: "OpenChan",
    alias: "opn",
    header: "[OPEN]",
    lock: "",
    logHistory: false,
  } as never);
});

Deno.test("[SEC][L1] unauthenticated GET /api/v1/channels hides locked channels and lock strings", OPTS, async () => {
  const res = await mushHandleRequest(new Request("http://localhost/api/v1/channels"));
  assertEquals(res.status, 200);
  const list = await res.json() as Array<Record<string, unknown>>;
  const hasAdmin = list.some((c) => c.id === ADMIN_CHAN_ID);
  assertEquals(hasAdmin, false, "locked admin channel must not be listed");
  for (const c of list) {
    assertEquals("lock" in c, false, "lock expression must not be exposed");
  }
});

Deno.test("[SEC][L1] non-admin GET /api/v1/channels hides locked channels and lock strings", OPTS, async () => {
  const token = await createToken({ id: PLAYER_ID });
  const res = await mushHandleRequest(
    new Request("http://localhost/api/v1/channels", {
      headers: { Authorization: `Bearer ${token}` },
    }),
  );
  assertEquals(res.status, 200);
  const list = await res.json() as Array<Record<string, unknown>>;
  const hasAdmin = list.some((c) => c.id === ADMIN_CHAN_ID);
  assertEquals(hasAdmin, false, "locked admin channel must not be listed");
  for (const c of list) {
    assertEquals("lock" in c, false, "lock expression must not be exposed");
  }
});

Deno.test("[SEC][L1] admin GET /api/v1/channels sees locked channels", OPTS, async () => {
  const token = await createToken({ id: ADMIN_ID });
  const res = await mushHandleRequest(
    new Request("http://localhost/api/v1/channels", {
      headers: { Authorization: `Bearer ${token}` },
    }),
  );
  assertEquals(res.status, 200);
  const list = await res.json() as Array<Record<string, unknown>>;
  const hasAdmin = list.some((c) => c.id === ADMIN_CHAN_ID);
  assertEquals(hasAdmin, true, "admin should see locked admin channel");
});

Deno.test("channels list lock exposure — cleanup", OPTS, async () => {
  await cleanup();
  await DBO.close();
});
