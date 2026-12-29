import { ChannelSendResult, DeliveryChannel, PosterDeliveryPayload } from "./delivery/deliveryChannel.js";

/**
 * Fake delivery channel for the load test: fails its first `failFirstN`
 * sends (simulating a channel having a bad stretch under load), then
 * succeeds for the rest. With `failFirstN` omitted, always succeeds.
 */
export class AlwaysSucceedsFakeChannel implements DeliveryChannel {
  private calls = 0;

  constructor(
    readonly name: string,
    private readonly failFirstN: number = 0
  ) {}

  async send(_poster: PosterDeliveryPayload): Promise<ChannelSendResult> {
    this.calls++;
    if (this.calls <= this.failFirstN) {
      return { success: false, error: "simulated channel outage under load" };
    }
    return { success: true };
  }
}
