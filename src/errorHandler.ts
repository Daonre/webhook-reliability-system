import type { ErrorRequestHandler } from "express";

export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status ?? 500;
  if (status >= 500) console.error(err);
  const message = status < 500 ? "Invalid request body" : "Internal server error";
  res.status(status).json({ success: false, message });
};
