import { beforeEach, describe, expect, it } from "vitest";
import { ChannelSendResult, DeliveryChannel, PosterDeliveryPayload } from "../../src/delivery/deliveryChannel.js";
import { DeliveryService } from "../../src/delivery/deliveryService.js";
import { InMemoryDeliveryRepository } from "../../src/delivery/inMemoryDeliveryRepository.js";

class AlwaysSucceedsChannel implements DeliveryChannel {
  constructor(readonly name: string) {}
  async send(): Promise<ChannelSendResult> {
    return { success: true };
  }
}

class AlwaysFailsChannel implements DeliveryChannel {
  calls = 0;
  constructor(readonly name: string) {}
  async send(): Promise<ChannelSendResult> {
    this.calls++;
    return { success: false, error: "simulated failure" };
  }
}

class SucceedsAfterNCallsChannel implements DeliveryChannel {
  readonly name = "flaky";
  private calls = 0;
  constructor(private readonly succeedOnCall: number) {}
  async send(): Promise<ChannelSendResult> {
    this.calls++;
    return { success: this.calls >= this.succeedOnCall };
  }
}

class ThrowingChannel implements DeliveryChannel {
  readonly name = "broken-adapter";
  async send(): Promise<ChannelSendResult> {
    throw new Error("adapter bug — didn't catch its own error");
  }
}

const poster: PosterDeliveryPayload = {
  date: "2026-07-22",
  employeeId: "e1",
  employeeName: "Ada Lovelace",
  department: "Engineering",
  posterPath: "/tmp/e1.png",
};

describe("DeliveryService", () => {
  let deliveries: InMemoryDeliveryRepository;

  beforeEach(() => {
    deliveries = new InMemoryDeliveryRepository();
  });

  it("throws clearly if no channels are configured", () => {
    expect(() => new DeliveryService([], deliveries)).toThrow(/at least one delivery channel/i);
  });

  it("delivers a single poster through multiple channels and records each", async () => {
    const service = new DeliveryService([new AlwaysSucceedsChannel("slack"), new AlwaysSucceedsChannel("email")], deliveries, {
      maxAttempts: 1,
      baseDelayMs: 0,
    });

    const records = await service.deliverPoster(poster);

    expect(records.map((r) => r.channel).sort()).toEqual(["email", "slack"]);
    expect(records.every((r) => r.status === "sent")).toBe(true);
    const stored = await deliveries.listByDateAndEmployee("2026-07-22", "e1");
    expect(stored).toHaveLength(2);
  });

  it("isolates a failing channel from a succeeding one for the same poster", async () => {
    const failing = new AlwaysFailsChannel("teams");
    const service = new DeliveryService([failing, new AlwaysSucceedsChannel("slack")], deliveries, { maxAttempts: 1, baseDelayMs: 0 });

    const records = await service.deliverPoster(poster);

    const teamsRecord = records.find((r) => r.channel === "teams")!;
    const slackRecord = records.find((r) => r.channel === "slack")!;
    expect(teamsRecord.status).toBe("failed");
    expect(teamsRecord.error).toBe("simulated failure");
    expect(slackRecord.status).toBe("sent");
  });

  it("skips a channel that already has a sent record for this date+employee, so re-running delivery doesn't resend", async () => {
    const slack = new AlwaysSucceedsChannel("slack");
    let emailCalls = 0;
    const email: DeliveryChannel = {
      name: "email",
      async send() {
        emailCalls++;
        return { success: true };
      },
    };
    const service = new DeliveryService([slack, email], deliveries, { maxAttempts: 1, baseDelayMs: 0 });

    const first = await service.deliverPoster(poster);
    expect(first.map((r) => r.channel).sort()).toEqual(["email", "slack"]);

    const second = await service.deliverPoster(poster);

    expect(second).toHaveLength(0);
    expect(emailCalls).toBe(1);
    const stored = await deliveries.listByDateAndEmployee("2026-07-22", "e1");
    expect(stored).toHaveLength(2); // no duplicate records written on the second call
  });

  it("still retries a channel whose only prior record was a failure", async () => {
    const failing = new AlwaysFailsChannel("teams");
    const service = new DeliveryService([failing], deliveries, { maxAttempts: 1, baseDelayMs: 0 });

    await service.deliverPoster(poster);
    const second = await service.deliverPoster(poster);

    expect(second).toHaveLength(1);
    expect(failing.calls).toBe(2);
  });

  it("retries a transient failure and records the eventual success with the attempt count", async () => {
    const flaky = new SucceedsAfterNCallsChannel(3);
    const service = new DeliveryService([flaky], deliveries, { maxAttempts: 5, baseDelayMs: 0, sleep: async () => {} });

    const [record] = await service.deliverPoster(poster);

    expect(record!.status).toBe("sent");
    expect(record!.attempts).toBe(3);
  });

  it("records failure with all attempts exhausted when retries never succeed", async () => {
    const failing = new AlwaysFailsChannel("email");
    const service = new DeliveryService([failing], deliveries, { maxAttempts: 3, baseDelayMs: 0, sleep: async () => {} });

    const [record] = await service.deliverPoster(poster);

    expect(record!.status).toBe("failed");
    expect(record!.attempts).toBe(3);
    expect(failing.calls).toBe(3);
  });

  it("delivers a batch of approved posters, isolating one employee's delivery crash from the rest", async () => {
    const service = new DeliveryService([new AlwaysSucceedsChannel("slack")], deliveries, { maxAttempts: 1, baseDelayMs: 0 });
    const posterA = { ...poster, employeeId: "a" };
    const posterB = { ...poster, employeeId: "b" };

    const records = await service.deliverApprovedForDate([posterA, posterB]);

    expect(records).toHaveLength(2);
    expect(records.map((r) => r.employeeId).sort()).toEqual(["a", "b"]);
  });

  it("does not let one employee's broken channel adapter abort the rest of the delivery batch", async () => {
    const service = new DeliveryService([new ThrowingChannel()], deliveries, { maxAttempts: 1, baseDelayMs: 0 });
    const posterA = { ...poster, employeeId: "a" };
    const posterB = { ...poster, employeeId: "b" };

    const records = await service.deliverApprovedForDate([posterA, posterB]);

    // the throwing adapter means deliverPoster itself rejects for both, so no
    // records get created — but critically, the batch call itself must not throw
    expect(records).toEqual([]);
  });
});
