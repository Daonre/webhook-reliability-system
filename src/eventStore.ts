export type EventStatus = "pending" | "done" | "failed";

const events = new Map<string, EventStatus>();

export const claimEvent = (eventId: string): boolean => {
  const status = events.get(eventId);
  if (status && status !== "failed") return false;
  events.set(eventId, "pending");
  return true;
};

export const setStatus = (eventId: string, status: EventStatus): void => {
  events.set(eventId, status);
};
