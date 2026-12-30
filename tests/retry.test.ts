import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, mock, test } from "node:test";

const dir = mkdtempSync(join(tmpdir(), "wrs-"));
process.env.DB_PATH = join(dir, "events.db");
delete process.env.NODE_ENV;
process.env.RETRY_MAX_ATTEMPTS = "4";
process.env.RETRY_BASE_DELAY_MS = "2000";
delete process.env.RETRY_MAX_DELAY_MS;

let store: typeof import("../src/eventStore");
let processEvent: typeof import("../src/processor").processEvent;
let now = 1_000_000;

const event = (eventId: string) => ({ eventId, eventType: "order.created", data: {} });

before(async () => {
  mock.method(console, "log", () => {});
  mock.method(console, "error", () => {});
  mock.method(Date, "now", () => now);
  store = await import("../src/eventStore");
  ({ processEvent } = await import("../src/processor"));
});

after(() => rmSync(dir, { recursive: true, force: true }));

test("retries wait 2s, 4s and 8s, then give up", () => {
  store.claimEvent(event("evt_backoff"));
  for (const delay of [2000, 4000, 8000]) {
    assert.equal(store.recordFailure("evt_backoff").status, "pending");
    assert.equal(store.pendingEvents().length, 0);
    now += delay - 1;
    assert.equal(store.takeDueEvents().length, 0);
    now += 1;
    assert.equal(store.takeDueEvents().length, 1);
  }
  assert.deepEqual(store.recordFailure("evt_backoff"), { status: "failed", attempts: 4 });
});

test("a temporary failure recovers on retry", async () => {
  store.claimEvent(event("evt_fail_test"));
  await processEvent(event("evt_fail_test"));
  now += 2000;
  const [due] = store.takeDueEvents();
  await processEvent(due);
  assert.equal(store.statusCounts().done, 1);
});
