import express from "express";
import webhookRoutes from "./routes/webhooks";
import { errorHandler } from "./errorHandler";

const app = express();
const PORT = 3000;

app.use(express.json());

app.get("/health", (_req, res) => {
  res.status(200).json({
    status: "healthy",
    service: "webhook-reliability-system"
  });
});

app.use("/webhooks", webhookRoutes);
app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`Webhook system running on port ${PORT}`);
});
