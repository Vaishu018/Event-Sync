import { DeliveryChannel } from "./deliveryChannel.js";
import { EmailDeliveryChannel } from "./emailChannel.js";
import { FetchHttpClient, HttpClient } from "./httpClient.js";
import { createSmtpEmailTransport } from "./nodemailerEmailTransport.js";
import { SlackDeliveryChannel } from "./slackChannel.js";
import { TeamsDeliveryChannel } from "./teamsChannel.js";
import { WhatsAppDeliveryChannel } from "./whatsappChannel.js";

const DEFAULT_POSTER_BASE_URL = "http://localhost:3000/posters";

/**
 * Org-level channel configuration, read from environment variables — each
 * channel is enabled independently by whether its required variables are
 * present, so an org can mix and match Email/Slack/Teams/WhatsApp freely.
 */
export function buildChannelsFromEnv(env: NodeJS.ProcessEnv = process.env, http: HttpClient = new FetchHttpClient()): DeliveryChannel[] {
  const posterBaseUrl = env.POSTER_BASE_URL ?? DEFAULT_POSTER_BASE_URL;
  const channels: DeliveryChannel[] = [];

  if (env.SLACK_WEBHOOK_URL) {
    channels.push(new SlackDeliveryChannel(http, { webhookUrl: env.SLACK_WEBHOOK_URL, posterBaseUrl }));
  }
  if (env.TEAMS_WEBHOOK_URL) {
    channels.push(new TeamsDeliveryChannel(http, { webhookUrl: env.TEAMS_WEBHOOK_URL, posterBaseUrl }));
  }
  if (env.WHATSAPP_PHONE_NUMBER_ID && env.WHATSAPP_ACCESS_TOKEN && env.WHATSAPP_RECIPIENT) {
    channels.push(
      new WhatsAppDeliveryChannel(http, {
        phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
        accessToken: env.WHATSAPP_ACCESS_TOKEN,
        recipientPhoneNumber: env.WHATSAPP_RECIPIENT,
        posterBaseUrl,
      })
    );
  }
  if (env.EMAIL_SMTP_URL && env.EMAIL_TO && env.EMAIL_FROM) {
    channels.push(new EmailDeliveryChannel(createSmtpEmailTransport(env.EMAIL_SMTP_URL), { to: env.EMAIL_TO, from: env.EMAIL_FROM }));
  }

  return channels;
}
