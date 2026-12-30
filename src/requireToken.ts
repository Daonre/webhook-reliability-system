import { createHash, timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";

const digest = (value: string) => createHash("sha256").update(value).digest();

// 404 when no token is configured, 401 when the caller's token is wrong.
export const requireToken = (token: string | undefined): RequestHandler => (req, res, next) => {
  if (!token) {
    res.status(404).json({ success: false, message: "Not found" });
  } else if (!timingSafeEqual(digest(req.get("authorization") ?? ""), digest(`Bearer ${token}`))) {
    res.status(401).json({ success: false, message: "Unauthorized" });
  } else {
    next();
  }
};
