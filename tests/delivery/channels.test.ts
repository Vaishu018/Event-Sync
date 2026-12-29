import { describe, expect, it } from "vitest";
import { PosterDeliveryPayload } from "../../src/delivery/deliveryChannel.js";
import { EmailDeliveryChannel } from "../../src/delivery/emailChannel.js";
import { EmailMessage, EmailTransport } from "../../src/delivery/emailTransport.js";
import { HttpClient, HttpResponse } from "../../src/delivery/httpClient.js";
import { SlackDeliveryChannel } from "../../src/delivery/slackChannel.js";
import { TeamsDeliveryChannel } from "../../src/delivery/teamsChannel.js";
import { WhatsAppDeliveryChannel } from "../../src/delivery/whatsappChannel.js";

const poster: PosterDeliveryPayload = {
  date: "2026-07-22",
  employeeId: "e1",
  employeeName: "Ada Lovelace",
  department: "Engineering",
  posterPath: "/tmp/e1.png",
};

class FakeHttpClient implements HttpClient {
  calls: { url: string; body: unknown; headers?: Record<string, string> }[] = [];
  constructor(private responses: HttpResponse[]) {}
  async postJson(url: string, body: unknown, headers?: Record<string, string>): Promise<HttpResponse> {
    this.calls.push({ url, body, headers });
    const next = this.responses.shift();
    if (!next) throw new Error("FakeHttpClient: no more queued responses");
    return next;
  }
}

class ThrowingHttpClient implements HttpClient {
  async postJson(): Promise<HttpResponse> {
    throw new Error("ECONNREFUSED");
  }
}

class FakeEmailTransport implements EmailTransport {
  sent: EmailMessage[] = [];
  constructor(private readonly shouldThrow = false) {}
  async sendMail(message: EmailMessage): Promise<void> {
    if (this.shouldThrow) throw new Error("SMTP connection refused");
    this.sent.push(message);
  }
}

describe("SlackDeliveryChannel", () => {
  it("posts a message referencing the poster image and reports success on 2xx", async () => {
    const http = new FakeHttpClient([{ status: 200, body: "ok" }]);
    const channel = new SlackDeliveryChannel(http, { webhookUrl: "https://hooks.slack.com/x", posterBaseUrl: "https://example.com/posters" });

    const result = await channel.send(poster);

    expect(result.success).toBe(true);
    expect(http.calls[0]!.url).toBe("https://hooks.slack.com/x");
    expect(JSON.stringify(http.calls[0]!.body)).toContain("Ada Lovelace");
    expect(JSON.stringify(http.calls[0]!.body)).toContain("https://example.com/posters/2026-07-22/e1.png");
  });

  it("surfaces a non-2xx response as a failure rather than throwing", async () => {
    const http = new FakeHttpClient([{ status: 500, body: "server error" }]);
    const channel = new SlackDeliveryChannel(http, { webhookUrl: "https://hooks.slack.com/x", posterBaseUrl: "https://example.com/posters" });

    const result = await channel.send(poster);

    expect(result.success).toBe(false);
    expect(result.error).toContain("500");
  });

  it("catches a thrown network error and surfaces it as a failure", async () => {
    const channel = new SlackDeliveryChannel(new ThrowingHttpClient(), { webhookUrl: "https://hooks.slack.com/x", posterBaseUrl: "https://example.com/posters" });

    const result = await channel.send(poster);

    expect(result.success).toBe(false);
    expect(result.error).toContain("ECONNREFUSED");
  });
});

describe("TeamsDeliveryChannel", () => {
  it("posts a MessageCard payload and reports success on 2xx", async () => {
    const http = new FakeHttpClient([{ status: 200, body: "1" }]);
    const channel = new TeamsDeliveryChannel(http, { webhookUrl: "https://outlook.office.com/webhook/x", posterBaseUrl: "https://example.com/posters" });

    const result = await channel.send(poster);

    expect(result.success).toBe(true);
    expect(JSON.stringify(http.calls[0]!.body)).toContain("MessageCard");
    expect(JSON.stringify(http.calls[0]!.body)).toContain("Ada Lovelace");
  });

  it("surfaces a non-2xx response as a failure", async () => {
    const http = new FakeHttpClient([{ status: 400, body: "bad request" }]);
    const channel = new TeamsDeliveryChannel(http, { webhookUrl: "https://outlook.office.com/webhook/x", posterBaseUrl: "https://example.com/posters" });

    const result = await channel.send(poster);

    expect(result.success).toBe(false);
    expect(result.error).toContain("400");
  });
});

describe("WhatsAppDeliveryChannel", () => {
  it("posts to the Graph API messages endpoint with a bearer token", async () => {
    const http = new FakeHttpClient([{ status: 200, body: "{}" }]);
    const channel = new WhatsAppDeliveryChannel(http, {
      phoneNumberId: "123456",
      accessToken: "test-token",
      recipientPhoneNumber: "+15550001111",
      posterBaseUrl: "https://example.com/posters",
      apiBaseUrl: "https://graph.example.com/v18.0",
    });

    const result = await channel.send(poster);

    expect(result.success).toBe(true);
    expect(http.calls[0]!.url).toBe("https://graph.example.com/v18.0/123456/messages");
    expect(http.calls[0]!.headers?.Authorization).toBe("Bearer test-token");
    expect(JSON.stringify(http.calls[0]!.body)).toContain("+15550001111");
  });

  it("surfaces a non-2xx response as a failure", async () => {
    const http = new FakeHttpClient([{ status: 401, body: "unauthorized" }]);
    const channel = new WhatsAppDeliveryChannel(http, {
      phoneNumberId: "123456",
      accessToken: "bad-token",
      recipientPhoneNumber: "+15550001111",
      posterBaseUrl: "https://example.com/posters",
    });

    const result = await channel.send(poster);

    expect(result.success).toBe(false);
    expect(result.error).toContain("401");
  });
});

describe("EmailDeliveryChannel", () => {
  it("sends an email with the poster attached", async () => {
    const transport = new FakeEmailTransport();
    const channel = new EmailDeliveryChannel(transport, { to: "hr@example.com", from: "birthdayos@example.com" });

    const result = await channel.send(poster);

    expect(result.success).toBe(true);
    expect(transport.sent[0]).toMatchObject({ to: "hr@example.com", from: "birthdayos@example.com", attachmentPath: "/tmp/e1.png" });
    expect(transport.sent[0]!.subject).toContain("Ada Lovelace");
  });

  it("surfaces a transport failure without throwing", async () => {
    const transport = new FakeEmailTransport(true);
    const channel = new EmailDeliveryChannel(transport, { to: "hr@example.com", from: "birthdayos@example.com" });

    const result = await channel.send(poster);

    expect(result.success).toBe(false);
    expect(result.error).toContain("SMTP connection refused");
  });
});
