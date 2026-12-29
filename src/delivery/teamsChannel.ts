import { ChannelSendResult, DeliveryChannel, PosterDeliveryPayload } from "./deliveryChannel.js";
import { HttpClient } from "./httpClient.js";

export interface TeamsChannelConfig {
  webhookUrl: string;
  posterBaseUrl: string;
}

export class TeamsDeliveryChannel implements DeliveryChannel {
  readonly name = "teams";

  constructor(
    private readonly http: HttpClient,
    private readonly config: TeamsChannelConfig
  ) {}

  async send(poster: PosterDeliveryPayload): Promise<ChannelSendResult> {
    try {
      const imageUrl = `${this.config.posterBaseUrl}/${poster.date}/${poster.employeeId}.png`;
      const res = await this.http.postJson(this.config.webhookUrl, {
        "@type": "MessageCard",
        "@context": "http://schema.org/extensions",
        summary: `Happy Birthday, ${poster.employeeName}!`,
        themeColor: "6D28D9",
        title: `Happy Birthday, ${poster.employeeName}!`,
        text: poster.department ?? undefined,
        sections: [{ images: [{ image: imageUrl }] }],
      });
      if (res.status < 200 || res.status >= 300) {
        return { success: false, error: `Teams webhook returned ${res.status}: ${res.body}` };
      }
      return { success: true };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
  }
}
