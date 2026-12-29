import { pendingEvents, takeDueEvents } from "./eventStore";
import { processEvent } from "./processor";
import { log } from "./logger";
import { statusRoute } from "./statusRoute";
import { existsSync } from "node:fs";
import express from "express";
import webhookRoutes from "./routes/webhooks";
import { errorHandler } from "./errorHandler";
import { verifySignature, type RawBodyRequest } from "./verifySignature";

if (existsSync(".env")) process.loadEnvFile();
const secret = process.env.WEBHOOK_SECRET;
if (!secret) throw new Error("WEBHOOK_SECRET is not set");

const app = express();
const PORT = 3000;
const RETRY_POLL_MS = 1000;

app.use(express.json({
  verify: (req, _res, buf) => {
    (req as RawBodyRequest).rawBody = buf;
  }
}));

app.get("/health", (_req, res) => {
  res.status(200).json({
    status: "healthy",
    service: "webhook-reliability-system"
  });
});

app.get("/status", statusRoute(process.env.STATUS_TOKEN));
app.use("/webhooks", verifySignature(secret), webhookRoutes);
app.use(errorHandler);

app.listen(PORT, (error?: Error) => {
  if (error) throw error;
  log("info", "server.started", { port: PORT });
  for (const event of pendingEvents()) void processEvent(event);
  setInterval(() => {
    for (const event of takeDueEvents()) void processEvent(event);
  }, RETRY_POLL_MS);
});
