import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

export type EventStatus = "pending" | "done" | "failed";
export type WebhookEvent = { eventId: string; eventType: string; data: Record<string, unknown> };

const setting = (name: string, fallback: number): number => {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) throw new Error(name + " must be a positive whole number");
  return value;
};

const MAX_ATTEMPTS = setting("RETRY_MAX_ATTEMPTS", 10);
const BASE_DELAY_MS = setting("RETRY_BASE_DELAY_MS", 30_000);
const MAX_DELAY_MS = setting("RETRY_MAX_DELAY_MS", 3_600_000);

const DB_PATH = process.env.DB_PATH || "data/events.db";
mkdirSync(dirname(DB_PATH), { recursive: true });
const db = new DatabaseSync(DB_PATH);
db.exec(`CREATE TABLE IF NOT EXISTS events (
  event_id TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  status TEXT NOT NULL
)`);

// Migration: add retry columns to new and existing databases.
const columns = new Set(db.prepare("PRAGMA table_info(events)").all().map((column) => String(column.name)));
if (!columns.has("attempts")) db.exec("ALTER TABLE events ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0");
if (!columns.has("next_attempt_at")) db.exec("ALTER TABLE events ADD COLUMN next_attempt_at INTEGER");

const claim = () => db.prepare(`INSERT INTO events (event_id, payload, status)
  VALUES (?, ?, 'pending')
  ON CONFLICT(event_id) DO UPDATE SET status = 'pending', payload = excluded.payload,
    attempts = 0, next_attempt_at = NULL
  WHERE status = 'failed'`);
const update = () => db.prepare("UPDATE events SET status = ? WHERE event_id = ?");
const fail = () => db.prepare(`UPDATE events SET
    attempts = attempts + 1,
    status = CASE WHEN attempts + 1 >= ? THEN 'failed' ELSE 'pending' END,
    next_attempt_at = CASE WHEN attempts + 1 >= ? THEN NULL ELSE ? + MIN(?, ? * (1 << MIN(attempts, 30))) END
  WHERE event_id = ?
  RETURNING status, attempts`);
const pending = () => db.prepare("SELECT payload FROM events WHERE status = 'pending' AND next_attempt_at IS NULL");
const due = () => db.prepare(`UPDATE events SET next_attempt_at = NULL
  WHERE status = 'pending' AND next_attempt_at <= ?
  RETURNING payload`);

export const claimEvent = (event: WebhookEvent): boolean =>
  Number(claim().run(event.eventId, JSON.stringify(event)).changes) === 1;

export const setStatus = (eventId: string, status: EventStatus): void => {
  update().run(status, eventId);
};

export const recordFailure = (eventId: string): { status: string; attempts: number } => {
  const [row] = fail().all(MAX_ATTEMPTS, MAX_ATTEMPTS, Date.now(), MAX_DELAY_MS, BASE_DELAY_MS, eventId);
  return { status: String(row.status), attempts: Number(row.attempts) };
};

export const pendingEvents = (): WebhookEvent[] =>
  pending().all().map((row) => JSON.parse(String(row.payload)) as WebhookEvent);

export const takeDueEvents = (): WebhookEvent[] =>
  due().all(Date.now()).map((row) => JSON.parse(String(row.payload)) as WebhookEvent);

const counts = () => db.prepare("SELECT status, COUNT(*) AS total FROM events GROUP BY status");

export const statusCounts = (): Record<EventStatus, number> => {
  const result = { pending: 0, done: 0, failed: 0 };
  for (const row of counts().all()) result[String(row.status) as EventStatus] = Number(row.total);
  return result;
};

const listFailed = () => db.prepare("SELECT event_id, payload, attempts FROM events WHERE status = 'failed' ORDER BY rowid LIMIT 100");
const requeue = () => db.prepare(`UPDATE events SET status = 'pending', attempts = 0, next_attempt_at = ?
  WHERE event_id = ? AND status = 'failed'`);

// Payloads are left out on purpose: they may hold customer data.
export const failedEvents = () => listFailed().all().map((row) => ({
  eventId: String(row.event_id),
  eventType: (JSON.parse(String(row.payload)) as WebhookEvent).eventType,
  attempts: Number(row.attempts)
}));

// The retry timer picks the event up within a second.
export const requeueEvent = (eventId: string): boolean =>
  Number(requeue().run(Date.now(), eventId).changes) === 1;
