import { setTimeout as sleep } from "node:timers/promises";
import { recordFailure, setStatus, type WebhookEvent } from "./eventStore";
import { log } from "./logger";

const failedOnce = new Set<string>();

// Demo and test behaviour, disabled in production.
// "evt_fail..." fails once, "evt_dead..." always fails, "evt_slow..." takes 3s.
const simulateDemo = async (eventId: string) => {
  if (process.env.NODE_ENV === "production") return;
  if (eventId.startsWith("evt_slow")) await sleep(3000);
  if (eventId.startsWith("evt_dead")) throw new Error("Simulated permanent failure");
  if (eventId.startsWith("evt_fail") && !failedOnce.has(eventId)) {
    failedOnce.add(eventId);
    throw new Error("Simulated processing failure");
  }
};

// Add your business logic here. Throw an error to trigger a retry.
// It must be safe to run more than once for the same event.
const handle = async (event: WebhookEvent) => {
  await simulateDemo(event.eventId);
};

const run = async (event: WebhookEvent) => {
  const { eventId, eventType } = event;
  try {
    await handle(event);
    setStatus(eventId, "done");
    log("info", "event.done", { eventId, eventType });
  } catch (error) {
    const { status, attempts } = recordFailure(eventId);
    const reason = error instanceof Error ? error.message : String(error);
    const gaveUp = status === "failed";
    log(gaveUp ? "error" : "warn", gaveUp ? "event.failed" : "event.retry_scheduled",
      { eventId, eventType, attempts, reason });
  }
};

const running = new Set<Promise<void>>();

export const processEvent = (event: WebhookEvent) => {
  const job: Promise<void> = run(event).finally(() => running.delete(job));
  running.add(job);
  return job;
};

// Resolves when every job that is running now has finished.
export const drain = () => Promise.allSettled([...running]);
