import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, mock, test } from "node:test";

const SECRET = "test-secret";
const TOKEN = "test-token";
const dir = mkdtempSync(join(tmpdir(), "wrs-"));
process.env.DB_PATH = join(dir, "events.db");
delete process.env.NODE_ENV;

let store: typeof import("../src/eventStore");
let createApp: typeof import("../src/app").createApp;
let server: Server;
let url: string;

const start = async (token?: string) => {
  const started = createApp(SECRET, token).listen(0);
  await once(started, "listening");
  return { started, url: `http://localhost:${(started.address() as AddressInfo).port}` };
};

const stop = (running: Server) => {
  running.closeAllConnections();
  running.close();
};

const send = (body: string, signature = createHmac("sha256", SECRET).update(body).digest("hex")) =>
  fetch(`${url}/webhooks/test`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-webhook-signature": signature },
    body
  });

const event = (eventId: string) => JSON.stringify({ eventId, eventType: "order.created", data: {} });

before(async () => {
  mock.method(console, "log", () => {});
  store = await import("../src/eventStore");
  ({ createApp } = await import("../src/app"));
  ({ started: server, url } = await start(TOKEN));
});

after(() => {
  stop(server);
  rmSync(dir, { recursive: true, force: true });
});

test("health check responds", async () => {
  assert.equal((await fetch(`${url}/health`)).status, 200);
});

test("a bad signature is rejected and nothing is stored", async () => {
  assert.equal((await send(event("evt_1"), "wrong")).status, 401);
  assert.deepEqual(store.statusCounts(), { pending: 0, done: 0, failed: 0 });
});

test("an invalid payload is rejected", async () => {
  assert.equal((await send(event("   "))).status, 400);
});

test("malformed JSON is rejected", async () => {
  assert.equal((await send("{not json")).status, 400);
});

test("an event is processed once and its duplicate ignored", async () => {
  assert.equal((await send(event("evt_2"))).status, 202);
  assert.equal((await send(event("evt_2"))).status, 200);
  assert.deepEqual(store.statusCounts(), { pending: 0, done: 1, failed: 0 });
});

test("status needs the right token and is off without one", async () => {
  const get = (base: string, token: string) =>
    fetch(`${base}/status`, { headers: { authorization: `Bearer ${token}` } });
  assert.equal((await get(url, "wrong")).status, 401);
  assert.equal((await get(url, TOKEN)).status, 200);
  const open = await start(undefined);
  assert.equal((await get(open.url, TOKEN)).status, 404);
  stop(open.started);
});
