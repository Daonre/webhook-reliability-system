import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, mock, test } from "node:test";

const dir = mkdtempSync(join(tmpdir(), "wrs-"));
process.env.DB_PATH = join(dir, "events.db");

after(() => rmSync(dir, { recursive: true, force: true }));

test("failed events can be listed and requeued only with the admin token", async () => {
  mock.method(console, "log", () => {});
  const store = await import("../src/eventStore");
  const { createApp } = await import("../src/app");
  store.claimEvent({ eventId: "evt_lost", eventType: "order.created", data: { name: "private" } });
  store.setStatus("evt_lost", "failed");

  const server = createApp("secret", "status", "admin").listen(0);
  await once(server, "listening");
  const url = `http://localhost:${(server.address() as AddressInfo).port}/failed`;
  const call = (path: string, token: string, method = "GET") =>
    fetch(url + path, { method, headers: { authorization: `Bearer ${token}` } });

  try {
    assert.equal((await call("", "status")).status, 401);
    assert.deepEqual(await (await call("", "admin")).json(),
      { events: [{ eventId: "evt_lost", eventType: "order.created", attempts: 0 }] });
    assert.equal((await call("/evt_lost/retry", "status", "POST")).status, 401);
    assert.equal((await call("/evt_lost/retry", "admin", "POST")).status, 202);
    assert.equal((await call("/evt_lost/retry", "admin", "POST")).status, 404);
    assert.equal(store.takeDueEvents().length, 1);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
