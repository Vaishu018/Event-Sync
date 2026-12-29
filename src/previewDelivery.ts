import { createServer } from "node:http";
import { DeliveryChannel } from "./delivery/deliveryChannel.js";
import { DeliveryService } from "./delivery/deliveryService.js";
import { FetchHttpClient } from "./delivery/httpClient.js";
import { InMemoryDeliveryRepository } from "./delivery/inMemoryDeliveryRepository.js";
import { SlackDeliveryChannel } from "./delivery/slackChannel.js";
import { TeamsDeliveryChannel } from "./delivery/teamsChannel.js";
import { WhatsAppDeliveryChannel } from "./delivery/whatsappChannel.js";

/**
 * Exercises the real FetchHttpClient (not the mocked HttpClient used in unit
 * tests) against an actual local HTTP server standing in for Slack/Teams/
 * WhatsApp's webhook endpoints — one intentionally returns 500 to prove a
 * real failure is captured, not swallowed. Run with `npm run preview:delivery`.
 */
async function main() {
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      console.log(`  [mock server] ${req.method} ${req.url} <- ${body.slice(0, 120)}`);
      if (req.url === "/teams-webhook") {
        res.writeHead(500, { "Content-Type": "text/plain" });
        res.end("simulated Teams outage");
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
    });
  });

  await new Promise<void>((resolve) => server.listen(0, resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  const http = new FetchHttpClient();
  const channels: DeliveryChannel[] = [
    new SlackDeliveryChannel(http, { webhookUrl: `${baseUrl}/slack-webhook`, posterBaseUrl: `${baseUrl}/posters` }),
    new TeamsDeliveryChannel(http, { webhookUrl: `${baseUrl}/teams-webhook`, posterBaseUrl: `${baseUrl}/posters` }),
    new WhatsAppDeliveryChannel(http, {
      phoneNumberId: "demo-phone-id",
      accessToken: "demo-token",
      recipientPhoneNumber: "+15550001111",
      posterBaseUrl: `${baseUrl}/posters`,
      apiBaseUrl: baseUrl,
    }),
  ];

  const deliveries = new InMemoryDeliveryRepository();
  const deliveryService = new DeliveryService(channels, deliveries, { maxAttempts: 2, baseDelayMs: 50 });

  console.log("Delivering a sample poster through real HTTP requests to a local mock server...\n");
  const records = await deliveryService.deliverPoster({
    date: "2026-07-22",
    employeeId: "demo-employee",
    employeeName: "Ada Lovelace",
    department: "Engineering",
    posterPath: "/tmp/demo.png",
  });

  console.log("\nDelivery results:");
  for (const record of records) {
    console.log(`  ${record.channel}: ${record.status} (attempts=${record.attempts})${record.error ? ` — ${record.error}` : ""}`);
  }

  server.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
