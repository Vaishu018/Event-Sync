import { ChannelSendResult, DeliveryChannel, PosterDeliveryPayload } from "./deliveryChannel.js";
import { HttpClient } from "./httpClient.js";

export interface SlackChannelConfig {
  webhookUrl: string;
  /** Base URL the poster image is publicly reachable at, e.g. "https://birthdayos.example.com/posters". */
  posterBaseUrl: string;
}

export class SlackDeliveryChannel implements DeliveryChannel {
  readonly name = "slack";

  constructor(
    private readonly http: HttpClient,
    private readonly config: SlackChannelConfig
  ) {}

  async send(poster: PosterDeliveryPayload): Promise<ChannelSendResult> {
    try {
      const imageUrl = `${this.config.posterBaseUrl}/${poster.date}/${poster.employeeId}.png`;
      const res = await this.http.postJson(this.config.webhookUrl, {
        text: `Happy Birthday, ${poster.employeeName}!`,
        blocks: [
          {
            type: "section",
            text: {
              type: "mrkdwn",
              text: `:tada: *Happy Birthday, ${poster.employeeName}!*${poster.department ? ` (${poster.department})` : ""}`,
            },
          },
          { type: "image", image_url: imageUrl, alt_text: `${poster.employeeName}'s birthday poster` },
        ],
      });
      if (res.status < 200 || res.status >= 300) {
        return { success: false, error: `Slack webhook returned ${res.status}: ${res.body}` };
      }
      return { success: true };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
  }
}
