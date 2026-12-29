import { recordFailure, setStatus, type WebhookEvent } from "./eventStore";

const failedOnce = new Set<string>();

// Placeholder for real business work.
// Demo only: "evt_fail..." fails on its first attempt, "evt_dead..." always fails.
const handle = async ({ eventId }: WebhookEvent) => {
  if (process.env.NODE_ENV === "production") return;
  if (eventId.startsWith("evt_dead")) throw new Error("Simulated permanent failure");
  if (eventId.startsWith("evt_fail") && !failedOnce.has(eventId)) {
    failedOnce.add(eventId);
    throw new Error("Simulated processing failure");
  }
};

export const processEvent = async (event: WebhookEvent) => {
  const id = JSON.stringify(event.eventId);
  try {
    await handle(event);
    setStatus(event.eventId, "done");
    console.log(id, "done");
  } catch (error) {
    const { status, attempts } = recordFailure(event.eventId);
    const reason = error instanceof Error ? error.message : String(error);
    console.error(id, `attempt ${attempts} failed:`, reason, status === "failed" ? "(giving up)" : "(will retry)");
  }
};
