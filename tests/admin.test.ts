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
  const { processEvent } = await import("../src/processor");
  store.claimEvent({ eventId: "evt_lost", eventType: "order.created", data: { name: "private" } });
  for (let i = 0; i < 10; i++) store.recordFailure("evt_lost");

  const server = createApp("secret", "status", "admin").listen(0);
  await once(server, "listening");
  const url = `http://localhost:${(server.address() as AddressInfo).port}/failed`;
  const call = (path: string, token: string, method = "GET") =>
    fetch(url + path, { method, headers: { authorization: `Bearer ${token}` } });

  try {
    assert.equal((await call("", "status")).status, 401);
    assert.deepEqual(await (await call("", "admin")).json(),
      { events: [{ eventId: "evt_lost", eventType: "order.created", attempts: 10 }] });
    assert.equal((await call("/evt_lost/retry", "status", "POST")).status, 401);
    assert.equal((await call("/evt_lost/retry", "admin", "POST")).status, 202);
    assert.equal((await call("/evt_lost/retry", "admin", "POST")).status, 404);

    // The requeued event keeps its payload and is processed successfully.
    const due = store.takeDueEvents();
    assert.deepEqual(due, [{ eventId: "evt_lost", eventType: "order.created", data: { name: "private" } }]);
    await processEvent(due[0]);
    assert.deepEqual(store.statusCounts(), { pending: 0, done: 1, failed: 0 });
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
