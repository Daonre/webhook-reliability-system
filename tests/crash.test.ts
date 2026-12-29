import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createHmac } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";

const SECRET = "test-secret";
const dir = mkdtempSync(join(tmpdir(), "wrs-"));
const dbPath = join(dir, "events.db");
const children: ChildProcess[] = [];

const freePort = async () => {
  const probe = createServer().listen(0);
  await once(probe, "listening");
  const { port } = probe.address() as AddressInfo;
  probe.close();
  return port;
};

const startServer = async (port: number) => {
  const child = spawn(process.execPath, ["--import", "tsx", "src/server.ts"], {
    env: { ...process.env, NODE_ENV: "test", PORT: String(port), DB_PATH: dbPath, WEBHOOK_SECRET: SECRET },
    stdio: ["ignore", "pipe", "inherit"]
  });
  children.push(child);
  let output = "";
  child.stdout.on("data", (chunk) => { output += chunk; });
  const saw = async (text: string) => {
    while (!output.includes(text)) {
      if (child.exitCode !== null || child.signalCode !== null) throw new Error("server exited early");
      await sleep(50);
    }
  };
  await saw("server.started");
  return { child, saw };
};

const storedStatus = () => {
  const db = new DatabaseSync(dbPath);
  const row = db.prepare("SELECT status FROM events WHERE event_id = ?").get("evt_slow_crash");
  db.close();
  return row?.status;
};

after(() => {
  for (const child of children) child.kill("SIGKILL");
  rmSync(dir, { recursive: true, force: true });
});

test("an event survives a hard kill mid-processing", { timeout: 30000 }, async () => {
  const port = await freePort();
  const first = await startServer(port);
  const body = JSON.stringify({ eventId: "evt_slow_crash", eventType: "order.created", data: {} });
  const response = await fetch(`http://localhost:${port}/webhooks/test`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-webhook-signature": createHmac("sha256", SECRET).update(body).digest("hex")
    },
    body
  });
  assert.equal(response.status, 202);

  first.child.kill("SIGKILL");
  await once(first.child, "exit");
  assert.equal(storedStatus(), "pending");

  const second = await startServer(port);
  await second.saw('"event.done"');
  assert.equal(storedStatus(), "done");
});

test("a graceful stop lets the running job finish", { timeout: 30000 }, async () => {
  const port = await freePort();
  const { child } = await startServer(port);
  const body = JSON.stringify({ eventId: "evt_slow_stop", eventType: "order.created", data: {} });
  const response = await fetch(`http://localhost:${port}/webhooks/test`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-webhook-signature": createHmac("sha256", SECRET).update(body).digest("hex")
    },
    body
  });
  assert.equal(response.status, 202);

  const exited = once(child, "exit");
  child.kill("SIGTERM");
  const [code] = await exited;
  assert.equal(code, 0);

  const db = new DatabaseSync(dbPath);
  const row = db.prepare("SELECT status FROM events WHERE event_id = ?").get("evt_slow_stop");
  db.close();
  assert.equal(row?.status, "done");
});
