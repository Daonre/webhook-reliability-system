import express from "express";
import webhookRoutes from "./routes/webhooks";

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

app.listen(PORT, () => {
  console.log(`Webhook system running on port ${PORT}`);
});
