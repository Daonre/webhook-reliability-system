import express from "express";
import { adminRoutes } from "./adminRoutes";
import { errorHandler } from "./errorHandler";
import { requireToken } from "./requireToken";
import webhookRoutes from "./routes/webhooks";
import { statusRoute } from "./statusRoute";
import { verifySignature, type RawBodyRequest } from "./verifySignature";

export const createApp = (secret: string, statusToken: string | undefined, adminToken?: string) => {
  const app = express();

  app.use(express.json({
    verify: (req, _res, buf) => {
      (req as RawBodyRequest).rawBody = buf;
    }
  }));

  app.get("/health", (_req, res) => {
    res.status(200).json({ status: "healthy", service: "webhook-reliability-system" });
  });

  app.get("/status", requireToken(statusToken), statusRoute);
  app.use("/failed", adminRoutes(adminToken));
  app.use("/webhooks", verifySignature(secret), webhookRoutes);
  app.use(errorHandler);

  return app;
};
