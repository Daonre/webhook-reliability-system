import { Router } from "express";
import { failedEvents, requeueEvent } from "./eventStore";
import { log } from "./logger";
import { requireToken } from "./requireToken";

export const adminRoutes = (token: string | undefined) => {
  const router = Router();
  router.use(requireToken(token));

  router.get("/", (_req, res) => {
    res.status(200).json({ events: failedEvents() });
  });

  router.post("/:eventId/retry", (req, res) => {
    const eventId = String(req.params.eventId);
    if (!requeueEvent(eventId)) {
      res.status(404).json({ success: false, message: "No failed event with that ID" });
      return;
    }
    log("info", "event.requeued", { eventId });
    res.status(202).json({ success: true, message: "Requeued", eventId });
  });

  return router;
};
