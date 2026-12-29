import { createHmac } from "node:crypto";

process.loadEnvFile();

const body = JSON.stringify({
  eventId: process.argv[2] ?? "evt_test",
  eventType: "order.created",
  data: {}
});
const signature = createHmac("sha256", process.env.WEBHOOK_SECRET)
  .update(body)
  .digest("hex");

const response = await fetch(`http://localhost:${process.env.PORT || 3000}/webhooks/test`, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "X-Webhook-Signature": signature
  },
  body
});

console.log(response.status, await response.text());
