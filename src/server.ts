import "./loadEnv";
import { createApp } from "./app";
import { pendingEvents, takeDueEvents } from "./eventStore";
import { log } from "./logger";
import { processEvent } from "./processor";

const secret = process.env.WEBHOOK_SECRET;
if (!secret) throw new Error("WEBHOOK_SECRET is not set");

const PORT = Number(process.env.PORT || 3000);
const RETRY_POLL_MS = 1000;

createApp(secret, process.env.STATUS_TOKEN).listen(PORT, (error?: Error) => {
  if (error) throw error;
  log("info", "server.started", { port: PORT });
  for (const event of pendingEvents()) void processEvent(event);
  setInterval(() => {
    for (const event of takeDueEvents()) void processEvent(event);
  }, RETRY_POLL_MS);
});
