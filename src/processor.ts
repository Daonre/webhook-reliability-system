import { setStatus } from "./eventStore";

type WebhookEvent = { eventId: string; eventType: string; data: Record<string, unknown> };

const failedOnce = new Set<string>();

// Placeholder for real business work.
// Demo only: an ID starting "evt_fail" fails on its first attempt.
const handle = async ({ eventId }: WebhookEvent) => {
  const demo = process.env.NODE_ENV !== "production" && eventId.startsWith("evt_fail");
  if (demo && !failedOnce.has(eventId)) {
    failedOnce.add(eventId);
    throw new Error("Simulated processing failure");
  }
};

export const processEvent = async (event: WebhookEvent) => {
  try {
    await handle(event);
    setStatus(event.eventId, "done");
    console.log(JSON.stringify(event.eventId), "done");
  } catch (error) {
    setStatus(event.eventId, "failed");
    console.error(JSON.stringify(event.eventId), "failed", error);
  }
};
