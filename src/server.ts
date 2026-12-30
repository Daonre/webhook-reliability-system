import "./loadEnv";
import { createApp } from "./app";
import { pendingEvents, takeDueEvents } from "./eventStore";
import { log } from "./logger";
import { drain, processEvent } from "./processor";

const secret = process.env.WEBHOOK_SECRET;
if (!secret) throw new Error("WEBHOOK_SECRET is not set");

const PORT = Number(process.env.PORT || 3000);
const RETRY_POLL_MS = 1000;
const SHUTDOWN_TIMEOUT_MS = 10000;

let retryTimer: NodeJS.Timeout | undefined;
let stopping = false;

const server = createApp(secret, process.env.STATUS_TOKEN, process.env.ADMIN_TOKEN).listen(PORT, (error?: Error) => {
  if (error) throw error;
  log("info", "server.started", { port: PORT });
  for (const event of pendingEvents()) void processEvent(event);
  retryTimer = setInterval(() => {
    for (const event of takeDueEvents()) void processEvent(event);
  }, RETRY_POLL_MS);
});

const shutdown = async (signal: string) => {
  if (stopping) return;
  stopping = true;
  log("info", "server.stopping", { signal });
  clearInterval(retryTimer);
  setTimeout(() => {
    log("warn", "server.stop_timeout");
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS).unref();
  await new Promise((resolve) => server.close(resolve));
  await drain();
  log("info", "server.stopped");
  process.exit(0);
};

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
