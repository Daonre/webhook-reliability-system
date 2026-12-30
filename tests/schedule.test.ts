import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, mock, test } from "node:test";

const dir = mkdtempSync(join(tmpdir(), "wrs-"));
process.env.DB_PATH = join(dir, "events.db");
delete process.env.RETRY_MAX_ATTEMPTS;
delete process.env.RETRY_BASE_DELAY_MS;
delete process.env.RETRY_MAX_DELAY_MS;

after(() => rmSync(dir, { recursive: true, force: true }));

test("the default schedule doubles from 30s and caps at 1 hour", async () => {
  let now = 1_000_000;
  mock.method(Date, "now", () => now);
  const store = await import("../src/eventStore");
  store.claimEvent({ eventId: "evt_long", eventType: "order.created", data: {} });
  for (const seconds of [30, 60, 120, 240, 480, 960, 1920, 3600, 3600]) {
    assert.equal(store.recordFailure("evt_long").status, "pending");
    now += seconds * 1000 - 1;
    assert.equal(store.takeDueEvents().length, 0);
    now += 1;
    assert.equal(store.takeDueEvents().length, 1);
  }
  assert.deepEqual(store.recordFailure("evt_long"), { status: "failed", attempts: 10 });
});
