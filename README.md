# Webhook Reliability System

Receives signed webhooks, validates them, stores them in SQLite, processes them with retries and reports their status.

## Requirements

- Node.js 22.13 or later within version 22 (tested only with 22.15.1 on macOS 11.7.11). `node:sqlite` is experimental and prints a warning.
- macOS or Linux shell for `npm start`.

## Setup

    npm ci
    cp .env.example .env    # then set WEBHOOK_SECRET
    npm run build
    npm start

Run commands from the project root. For development, use `npm run dev`.

## Demo

    npm ci
    npm run demo

Starts a temporary server and shows rejection, duplicates, retries, crash recovery and status counts. No `.env` file is needed and your database is not touched.

## Sending a webhook

`POST /webhooks/test` with `Content-Type: application/json`:

    {"eventId": "evt_1", "eventType": "order.created", "data": {}}

The `x-webhook-signature` header is the hex HMAC-SHA256 of the raw request body, keyed with `WEBHOOK_SECRET`.
`eventId` and `eventType` are 1 to 128 characters after trimming. `data` is an object.

| Response | Meaning |
|---|---|
| 202 | Stored and queued |
| 200 | Duplicate `eventId`, ignored |
| 400 | Malformed JSON or invalid payload |
| 401 | Missing or wrong signature |

A local test sender is included: `node scripts/send.mjs evt_1`

## Adding your business logic

Edit `handle` in `src/processor.ts`. It receives the event; throw an error to trigger a retry.
Out of the box it does nothing in production, so events are simply marked `done`.

**Processing is at-least-once.** A job can run again after a crash or forced stop, so make it safe to repeat.

## Behaviour

- Up to 10 attempts, waiting 30s and doubling, at most 1 hour per wait (about 3 hours in total). Then the event is marked `failed`. Change this with `RETRY_MAX_ATTEMPTS`, `RETRY_BASE_DELAY_MS` and `RETRY_MAX_DELAY_MS`.
- Resending a `failed` event with the same `eventId` queues it again.
- On startup, unfinished events are processed again.
- On `SIGTERM` or `SIGINT`, the server stops accepting requests and waits up to 10s for running jobs.

Demo failures (outside production only): IDs starting `evt_fail` fail once, `evt_dead` always fail, `evt_slow` take 3s.

## Monitoring

- `GET /health` returns 200 while the server is responding.
- `GET /status` with `Authorization: Bearer <STATUS_TOKEN>` returns `pending`, `done` and `failed` counts.
- Logs are JSON lines. Payloads are not logged.

## Failed events

Set `ADMIN_TOKEN` and send `Authorization: Bearer <ADMIN_TOKEN>`.

- `GET /failed` lists up to 100 failed events, without their payloads.
- `POST /failed/<eventId>/retry` queues one again with a fresh set of attempts.

## Tests

    npm test

12 tests cover signature and payload rejection, duplicates, status access, retry timing, recovery after a hard kill and graceful stop.

Not covered by tests: resending a failed event, `SIGINT`, the 10s shutdown limit and power loss.

## Known limits

- No replay protection by signed timestamp.
- Run a single instance per database.
- No per-job timeout, rate limiting or alerting.
- No built-in TLS: put it behind an HTTPS reverse proxy.
- Payloads are stored unencrypted and never deleted, so the database keeps growing.

## Licence

Not yet decided. No permission to use, copy or distribute is granted by this repository.
