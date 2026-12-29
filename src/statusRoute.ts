import { createHash, timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";
import { statusCounts } from "./eventStore";

const digest = (value: string) => createHash("sha256").update(value).digest();

export const statusRoute = (token: string | undefined): RequestHandler => (req, res) => {
  if (!token) {
    res.status(404).json({ success: false, message: "Not found" });
  } else if (!timingSafeEqual(digest(req.get("authorization") ?? ""), digest(`Bearer ${token}`))) {
    res.status(401).json({ success: false, message: "Unauthorized" });
  } else {
    res.status(200).json(statusCounts());
  }
};
