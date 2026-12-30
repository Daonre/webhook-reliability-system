import type { RequestHandler } from "express";
import { statusCounts } from "./eventStore";

export const statusRoute: RequestHandler = (_req, res) => {
  res.status(200).json(statusCounts());
};
