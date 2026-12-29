import { ChannelSendResult, DeliveryChannel, PosterDeliveryPayload } from "./deliveryChannel.js";
import { HttpClient } from "./httpClient.js";

export interface WhatsAppChannelConfig {
  phoneNumberId: string;
  accessToken: string;
  recipientPhoneNumber: string;
  posterBaseUrl: string;
  /** Overridable for tests; defaults to the real Meta Graph API. */
  apiBaseUrl?: string;
}

const DEFAULT_API_BASE_URL = "https://graph.facebook.com/v18.0";

export class WhatsAppDeliveryChannel implements DeliveryChannel {
  readonly name = "whatsapp";

  constructor(
    private readonly http: HttpClient,
    private readonly config: WhatsAppChannelConfig
  ) {}

  async send(poster: PosterDeliveryPayload): Promise<ChannelSendResult> {
    try {
      const base = this.config.apiBaseUrl ?? DEFAULT_API_BASE_URL;
      const url = `${base}/${this.config.phoneNumberId}/messages`;
      const imageUrl = `${this.config.posterBaseUrl}/${poster.date}/${poster.employeeId}.png`;
      const res = await this.http.postJson(
        url,
        {
          messaging_product: "whatsapp",
          to: this.config.recipientPhoneNumber,
          type: "image",
          image: { link: imageUrl, caption: `Happy Birthday, ${poster.employeeName}!` },
        },
        { Authorization: `Bearer ${this.config.accessToken}` }
      );
      if (res.status < 200 || res.status >= 300) {
        return { success: false, error: `WhatsApp API returned ${res.status}: ${res.body}` };
      }
      return { success: true };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
  }
}
