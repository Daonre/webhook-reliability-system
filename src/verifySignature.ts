import { createHmac, timingSafeEqual } from "node:crypto";
import type { Request, RequestHandler } from "express";

export type RawBodyRequest = Request & { rawBody?: Buffer };

export const verifySignature = (secret: string): RequestHandler => (req, res, next) => {
  const { rawBody } = req as RawBodyRequest;
  const received = Buffer.from(req.get("x-webhook-signature") ?? "");
  const expected = Buffer.from(
    createHmac("sha256", secret).update(rawBody ?? "").digest("hex")
  );
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
    res.status(401).json({ success: false, message: "Invalid signature" });
    return;
  }
  next();
};
