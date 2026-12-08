/**
 * Regression test for channel-history-idor:
 * GET /api/v1/channels/:id/history must enforce channel lock / access
 * for the authenticated caller, not just check that a JWT is valid.
 */
import { assertEquals } from "@std/assert";
import { createToken, DBO } from "@ursamu/core";
import {
  authenticate,
  chanHistory,
  chans,
  dbojs,
  mushHandleRequest,
  setAuthenticator,
} from "@ursamu/mush";

const OPTS = { sanitizeResources: false, sanitizeOps: false };

const PLAYER_ID = "ch_idor_player1";
const ADMIN_ID = "ch_idor_admin1";
const ADMIN_CHAN_ID = "ch_idor_admin_chan";
const PUB_CHAN_ID = "ch_idor_pub_chan";

async function cleanup() {
  await dbojs.delete({ id: PLAYER_ID }).catch(() => {});
  await dbojs.delete({ id: ADMIN_ID }).catch(() => {});
  await chans.delete({ id: ADMIN_CHAN_ID }).catch(() => {});
  await chans.delete({ id: PUB_CHAN_ID }).catch(() => {});
  const old = await chanHistory.find({ chanId: ADMIN_CHAN_ID }).catch(() => []);
  for (const m of old) await chanHistory.delete({ id: m.id }).catch(() => {});
  const oldPub = await chanHistory.find({ chanId: PUB_CHAN_ID }).catch(() => []);
  for (const m of oldPub) await chanHistory.delete({ id: m.id }).catch(() => {});
}

Deno.test("channel history IDOR — setup fixtures", OPTS, async () => {
  setAuthenticator(authenticate);
  await cleanup();
  await dbojs.create({
    id: PLAYER_ID,
    flags: "player connected",
    data: { name: "RegularPlayer" },
  });
  await dbojs.create({
    id: ADMIN_ID,
    flags: "player admin connected",
    data: { name: "StaffAdmin" },
  });
  await chans.create({
    id: ADMIN_CHAN_ID,
    name: "AdminSecret",
    alias: "adsec",
    header: "[ADMIN]",
    lock: "connected admin+",
    logHistory: true,
  } as never);
  await chans.create({
    id: PUB_CHAN_ID,
    name: "PublicOpen",
    alias: "pubopen",
    header: "[PUBLIC]",
    lock: "connected",
    logHistory: true,
  } as never);
  await chanHistory.create({
    id: "ch_idor_msg1",
    chanId: ADMIN_CHAN_ID,
    sender: "StaffAdmin",
    msg: "confidential staff discussion",
    timestamp: Date.now(),
  } as never);
  await chanHistory.create({
    id: "ch_idor_msg2",
    chanId: PUB_CHAN_ID,
    sender: "RegularPlayer",
    msg: "hello public",
    timestamp: Date.now(),
  } as never);
});

Deno.test("[SEC][H1] non-admin cannot read locked admin channel history", OPTS, async () => {
  const token = await createToken({ id: PLAYER_ID });
  const res = await mushHandleRequest(
    new Request(`http://localhost/api/v1/channels/${ADMIN_CHAN_ID}/history`, {
      headers: { Authorization: `Bearer ${token}` },
    }),
  );
  assertEquals(res.status, 403);
});

Deno.test("[SEC][H1] admin can read locked admin channel history", OPTS, async () => {
  const token = await createToken({ id: ADMIN_ID });
  const res = await mushHandleRequest(
    new Request(`http://localhost/api/v1/channels/${ADMIN_CHAN_ID}/history`, {
      headers: { Authorization: `Bearer ${token}` },
    }),
  );
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.length, 1);
  assertEquals(body[0].msg, "confidential staff discussion");
});

Deno.test("[SEC][H1] regular player can read public channel history", OPTS, async () => {
  const token = await createToken({ id: PLAYER_ID });
  const res = await mushHandleRequest(
    new Request(`http://localhost/api/v1/channels/${PUB_CHAN_ID}/history`, {
      headers: { Authorization: `Bearer ${token}` },
    }),
  );
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.length, 1);
});

Deno.test("channel history IDOR — cleanup", OPTS, async () => {
  await cleanup();
  await DBO.close();
});
