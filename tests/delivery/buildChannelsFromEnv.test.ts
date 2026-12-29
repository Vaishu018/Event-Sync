import { describe, expect, it } from "vitest";
import { buildChannelsFromEnv } from "../../src/delivery/buildChannelsFromEnv.js";
import { HttpClient, HttpResponse } from "../../src/delivery/httpClient.js";

class NoopHttpClient implements HttpClient {
  async postJson(): Promise<HttpResponse> {
    return { status: 200, body: "" };
  }
}

describe("buildChannelsFromEnv", () => {
  it("returns no channels when nothing is configured", () => {
    expect(buildChannelsFromEnv({}, new NoopHttpClient())).toEqual([]);
  });

  it("enables slack only when SLACK_WEBHOOK_URL is set", () => {
    const channels = buildChannelsFromEnv({ SLACK_WEBHOOK_URL: "https://hooks.slack.com/x" }, new NoopHttpClient());
    expect(channels.map((c) => c.name)).toEqual(["slack"]);
  });

  it("enables teams only when TEAMS_WEBHOOK_URL is set", () => {
    const channels = buildChannelsFromEnv({ TEAMS_WEBHOOK_URL: "https://outlook.office.com/x" }, new NoopHttpClient());
    expect(channels.map((c) => c.name)).toEqual(["teams"]);
  });

  it("requires all three WhatsApp variables before enabling it", () => {
    expect(buildChannelsFromEnv({ WHATSAPP_PHONE_NUMBER_ID: "123" }, new NoopHttpClient())).toEqual([]);
    const channels = buildChannelsFromEnv(
      { WHATSAPP_PHONE_NUMBER_ID: "123", WHATSAPP_ACCESS_TOKEN: "token", WHATSAPP_RECIPIENT: "+15550001111" },
      new NoopHttpClient()
    );
    expect(channels.map((c) => c.name)).toEqual(["whatsapp"]);
  });

  it("requires all three email variables before enabling it", () => {
    expect(buildChannelsFromEnv({ EMAIL_SMTP_URL: "smtp://localhost:1025" }, new NoopHttpClient())).toEqual([]);
    const channels = buildChannelsFromEnv(
      { EMAIL_SMTP_URL: "smtp://localhost:1025", EMAIL_TO: "hr@example.com", EMAIL_FROM: "birthdayos@example.com" },
      new NoopHttpClient()
    );
    expect(channels.map((c) => c.name)).toEqual(["email"]);
  });

  it("enables multiple channels simultaneously when configured", () => {
    const channels = buildChannelsFromEnv(
      { SLACK_WEBHOOK_URL: "https://hooks.slack.com/x", TEAMS_WEBHOOK_URL: "https://outlook.office.com/x" },
      new NoopHttpClient()
    );
    expect(channels.map((c) => c.name).sort()).toEqual(["slack", "teams"]);
  });
});
