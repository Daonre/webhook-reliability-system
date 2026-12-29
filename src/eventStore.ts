import { mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

export type EventStatus = "pending" | "done" | "failed";
export type WebhookEvent = { eventId: string; eventType: string; data: Record<string, unknown> };

mkdirSync("data", { recursive: true });
const db = new DatabaseSync("data/events.db");
db.exec(`CREATE TABLE IF NOT EXISTS events (
  event_id TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  status TEXT NOT NULL
)`);

const claim = () => db.prepare(`INSERT INTO events (event_id, payload, status)
  VALUES (?, ?, 'pending')
  ON CONFLICT(event_id) DO UPDATE SET status = 'pending', payload = excluded.payload
  WHERE status = 'failed'`);
const update = () => db.prepare("UPDATE events SET status = ? WHERE event_id = ?");
const pending = () => db.prepare("SELECT payload FROM events WHERE status = 'pending'");

export const claimEvent = (event: WebhookEvent): boolean =>
  Number(claim().run(event.eventId, JSON.stringify(event)).changes) === 1;

export const setStatus = (eventId: string, status: EventStatus): void => {
  update().run(status, eventId);
};

export const pendingEvents = (): WebhookEvent[] =>
  pending().all().map((row) => JSON.parse(String(row.payload)) as WebhookEvent);
