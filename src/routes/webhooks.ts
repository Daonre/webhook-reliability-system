import { Router } from "express";
import { z } from "zod";

const router = Router();

const webhookSchema = z.object({
  eventId: z.string().trim().min(1).max(128),
  eventType: z.string().trim().min(1).max(128),
  data: z.record(z.string(), z.unknown())
});

router.post("/test", (req, res) => {
  const result = webhookSchema.safeParse(req.body);

  if (!result.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid webhook payload",
      errors: result.error.issues
    });
  }

  return res.status(202).json({
    success: true,
    message: "Webhook received",
    eventId: result.data.eventId
  });
});

export default router;
