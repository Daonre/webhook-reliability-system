import { Router } from "express";
import { z } from "zod";
import { claimEvent } from "../eventStore";
import { processEvent } from "../processor";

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

  const { eventId } = result.data;

  if (!claimEvent(result.data)) {
    return res.status(200).json({
      success: true,
      message: "Duplicate ignored",
      eventId
    });
  }

setImmediate(() => void processEvent(result.data));
  return res.status(202).json({
    success: true,
    message: "Webhook received",
    eventId
  });
});

export default router;
