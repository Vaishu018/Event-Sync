import { ChannelSendResult, DeliveryChannel, PosterDeliveryPayload } from "./deliveryChannel.js";
import { EmailTransport } from "./emailTransport.js";

export interface EmailChannelConfig {
  to: string;
  from: string;
}

export class EmailDeliveryChannel implements DeliveryChannel {
  readonly name = "email";

  constructor(
    private readonly transport: EmailTransport,
    private readonly config: EmailChannelConfig
  ) {}

  async send(poster: PosterDeliveryPayload): Promise<ChannelSendResult> {
    try {
      await this.transport.sendMail({
        to: this.config.to,
        from: this.config.from,
        subject: `Happy Birthday, ${poster.employeeName}!`,
        text: `Please join us in wishing ${poster.employeeName}${poster.department ? ` (${poster.department})` : ""} a happy birthday today!`,
        attachmentPath: poster.posterPath,
      });
      return { success: true };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
  }
}
