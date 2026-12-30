import { spawn } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "wrs-demo-"));
const secret = randomBytes(32).toString("hex");
const token = randomBytes(32).toString("hex");
const logs = [];
let server;

const probe = createServer().listen(0);
await once(probe, "listening");
const { port } = probe.address();
probe.close();
const url = `http://localhost:${port}`;

const step = (title) => console.log(`\n=== ${title}`);

const waitFor = async (message, eventId, from = 0) => {
  const deadline = Date.now() + 60000;
  while (!logs.slice(from).some((l) => l.message === message && l.eventId === eventId)) {
    if (server.exitCode !== null) throw new Error("Server exited early");
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${message}`);
    await sleep(100);
  }
};

const show = (line) => {
  let entry;
  try { entry = JSON.parse(line); } catch { return console.log(line); }
  logs.push(entry);
  const attempt = entry.attempts ? `attempt ${entry.attempts}` : "";
  console.log("   server", entry.time.slice(11, 19), entry.message, entry.eventId ?? "", attempt);
};

const start = async () => {
  const from = logs.length;
  server = spawn(process.execPath, ["--import", "tsx", "src/server.ts"], {
    cwd: root,
    env: { ...process.env, NODE_ENV: "development", RETRY_MAX_ATTEMPTS: "4", RETRY_BASE_DELAY_MS: "2000", RETRY_MAX_DELAY_MS: "3600000", NODE_NO_WARNINGS: "1", PORT: String(port),
      DB_PATH: join(dir, "events.db"), WEBHOOK_SECRET: secret, STATUS_TOKEN: token },
    stdio: ["ignore", "pipe", "pipe"]
  });
  for (const stream of [server.stdout, server.stderr]) createInterface({ input: stream }).on("line", show);
  await waitFor("server.started", undefined, from);
};

const send = async (eventId, key = secret) => {
  const body = JSON.stringify({ eventId, eventType: "order.created", data: {} });
  const signature = createHmac("sha256", key).update(body).digest("hex");
  const response = await fetch(`${url}/webhooks/test`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-webhook-signature": signature },
    body
  });
  console.log(`send ${eventId} -> ${response.status} ${(await response.json()).message}`);
};

try {
  await start();

  step("1. A forged request is rejected");
  await send("demo-forged", "wrong-secret");

  step("2. A genuine event is accepted and processed");
  await send("demo-order");
  await waitFor("event.done", "demo-order");

  step("3. The same event again is ignored");
  await send("demo-order");

  step("4. A temporary failure recovers by itself");
  await send("evt_fail_demo");
  await waitFor("event.done", "evt_fail_demo");

  step("5. A permanent failure stops after 4 attempts");
  await send("evt_dead_demo");
  await waitFor("event.failed", "evt_dead_demo");

  step("6. The server is killed mid-job, then restarted");
  await send("evt_slow_demo");
  server.kill("SIGKILL");
  await once(server, "exit");
  console.log("   server killed");
  await start();
  await waitFor("event.done", "evt_slow_demo");

  step("7. Status counts");
  const status = await fetch(`${url}/status`, { headers: { authorization: `Bearer ${token}` } });
  console.log(await status.json());
} finally {
  server?.kill("SIGKILL");
  rmSync(dir, { recursive: true, force: true });
}
