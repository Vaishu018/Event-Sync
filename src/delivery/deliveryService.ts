import { runWithConcurrency } from "../concurrency.js";
import { DeliveryChannel, PosterDeliveryPayload } from "./deliveryChannel.js";
import { DeliveryRepository } from "./deliveryRepository.js";
import { DeliveryRecord } from "./deliveryTypes.js";
import { RetryOptions, withRetry } from "./retry.js";

const DEFAULT_RETRY_OPTIONS: RetryOptions = { maxAttempts: 3, baseDelayMs: 200 };

/**
 * The delivery worker: sends each approved poster (Session 5) through every
 * configured channel, isolating per-channel and per-employee failures so one
 * bad send never blocks the rest — same isolation principle as Session 3's
 * renderer and Session 4's scheduler.
 */
export class DeliveryService {
  private readonly retryOptions: RetryOptions;

  constructor(
    private readonly channels: DeliveryChannel[],
    private readonly deliveries: DeliveryRepository,
    retryOptions: Partial<RetryOptions> = {}
  ) {
    if (channels.length === 0) {
      throw new Error("At least one delivery channel must be configured for delivery to proceed");
    }
    this.retryOptions = { ...DEFAULT_RETRY_OPTIONS, ...retryOptions };
  }

  /**
   * Sends one poster through every configured channel, retrying transient
   * per-channel failures. Channels that already have a "sent" record for
   * this date+employee are skipped — running delivery twice for the same
   * date (a re-run, an overlapping cron/manual trigger) must not resend.
   */
  async deliverPoster(poster: PosterDeliveryPayload): Promise<DeliveryRecord[]> {
    const existing = await this.deliveries.listByDateAndEmployee(poster.date, poster.employeeId);
    const alreadySentChannels = new Set(existing.filter((r) => r.status === "sent").map((r) => r.channel));

    const records: DeliveryRecord[] = [];
    for (const channel of this.channels) {
      if (alreadySentChannels.has(channel.name)) continue;
      const { result, attempts } = await withRetry(() => channel.send(poster), (r) => r.success, this.retryOptions);
      const record: DeliveryRecord = {
        date: poster.date,
        employeeId: poster.employeeId,
        channel: channel.name,
        status: result.success ? "sent" : "failed",
        error: result.error,
        attempts,
        sentAt: new Date().toISOString(),
      };
      await this.deliveries.create(record);
      records.push(record);
    }
    return records;
  }

  /**
   * Delivers every approved poster for a date, isolating one employee's
   * failure from the rest of the batch. `concurrency` (default 1, i.e.
   * sequential) bounds how many employees are in flight at once — a large
   * single-day cluster shouldn't fire hundreds of simultaneous webhook
   * calls at a channel that may itself rate-limit (PRD §9).
   */
  async deliverApprovedForDate(posters: PosterDeliveryPayload[], options?: { concurrency?: number }): Promise<DeliveryRecord[]> {
    const perPosterResults = await runWithConcurrency(
      posters,
      async (poster) => {
        try {
          return await this.deliverPoster(poster);
        } catch (err) {
          console.error(`Delivery failed unexpectedly for employee ${poster.employeeId}:`, err);
          return [];
        }
      },
      { concurrency: options?.concurrency ?? 1 }
    );
    return perPosterResults.flat();
  }
}
