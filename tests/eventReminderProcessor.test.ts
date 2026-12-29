import { beforeEach, describe, expect, it } from "vitest";
import { EmailMessage, EmailTransport } from "../src/delivery/emailTransport.js";
import { InMemoryEventRepository } from "../src/inMemoryEventRepository.js";
import { EventService } from "../src/eventService.js";
import { processDueReminders } from "../src/eventReminderProcessor.js";
import { InMemoryEmployeeRepository } from "../src/inMemoryRepository.js";
import { InMemoryInAppNotificationRepository } from "../src/inMemoryInAppNotificationRepository.js";
import { InMemoryEventMessageTemplateRepository } from "../src/inMemoryEventMessageTemplateRepository.js";

class FakeEmailTransport implements EmailTransport {
  sent: EmailMessage[] = [];
  failNext = false;
  alwaysFail = false;

  async sendMail(message: EmailMessage): Promise<void> {
    if (this.alwaysFail || this.failNext) {
      this.failNext = false;
      throw new Error("simulated SMTP failure");
    }
    this.sent.push(message);
  }
}

describe("processDueReminders", () => {
  let eventRepo: InMemoryEventRepository;
  let eventService: EventService;
  let employeeRepo: InMemoryEmployeeRepository;
  let notifications: InMemoryInAppNotificationRepository;
  let messageTemplates: InMemoryEventMessageTemplateRepository;
  let transport: FakeEmailTransport;

  beforeEach(() => {
    eventRepo = new InMemoryEventRepository();
    eventService = new EventService(eventRepo);
    employeeRepo = new InMemoryEmployeeRepository();
    notifications = new InMemoryInAppNotificationRepository();
    messageTemplates = new InMemoryEventMessageTemplateRepository();
    transport = new FakeEmailTransport();
  });

  async function run(now: Date) {
    return processDueReminders(eventRepo, employeeRepo, transport, notifications, messageTemplates, { from: "noreply@example.com" }, now);
  }

  it("sends a reminder due now to a raw email recipient and marks it sent", async () => {
    await eventService.createEvent({
      name: "Town Hall",
      category: "Company Event",
      eventDate: "2026-01-01",
      status: "active",
      recipients: [{ type: "email", value: "hr@example.com" }],
      reminders: [{ offset: "custom", customDateTime: "2026-01-01T09:00" }],
    });

    const result = await run(new Date("2026-01-01T09:00:00.000Z"));

    expect(result).toEqual({ sent: 1, retried: 0, failed: 0 });
    expect(transport.sent).toHaveLength(1);
    expect(transport.sent[0]!.to).toBe("hr@example.com");
    expect(transport.sent[0]!.subject).toContain("Town Hall");

    const { events } = await eventRepo.list();
    expect(events[0]!.reminders[0]!.status).toBe("sent");
    expect(events[0]!.reminders[0]!.sentAt).toBeTruthy();
  });

  it("uses the event's selected message template (with real placeholder substitution) instead of the built-in format when one's set", async () => {
    const template = await messageTemplates.create({
      name: "Custom Town Hall Template",
      category: "Company Event",
      subject: "Don't miss {{eventName}}!",
      body: "See you at {{location}} on {{eventDate}}.",
    });
    const created = await eventService.createEvent({
      name: "Q2 Town Hall",
      category: "Company Event",
      eventDate: "2026-01-01",
      location: "Main Hall",
      status: "active",
      messageTemplateId: template.id,
      recipients: [{ type: "email", value: "hr@example.com" }],
      reminders: [{ offset: "custom", customDateTime: "2026-01-01T09:00" }],
    });
    expect(created.messageTemplateId).toBe(template.id);

    await run(new Date("2026-01-01T09:00:00.000Z"));

    expect(transport.sent).toHaveLength(1);
    expect(transport.sent[0]!.subject).toBe("Don't miss Q2 Town Hall!");
    expect(transport.sent[0]!.text).toBe("See you at Main Hall on 2026-01-01.");
  });

  it("falls back to the built-in format when messageTemplateId points at a template that no longer exists", async () => {
    await eventService.createEvent({
      name: "Orphaned Template Ref",
      category: "Meeting",
      eventDate: "2026-01-01",
      status: "active",
      messageTemplateId: "00000000-0000-0000-0000-000000000000",
      recipients: [{ type: "email", value: "hr@example.com" }],
      reminders: [{ offset: "custom", customDateTime: "2026-01-01T09:00" }],
    });

    await run(new Date("2026-01-01T09:00:00.000Z"));

    expect(transport.sent).toHaveLength(1);
    expect(transport.sent[0]!.subject).toContain("Orphaned Template Ref");
  });

  it("does not send a reminder belonging to a draft event, even if its time has passed", async () => {
    await eventService.createEvent({
      name: "Still A Draft",
      category: "Meeting",
      eventDate: "2026-01-01",
      // status omitted -> defaults to "draft"
      recipients: [{ type: "email", value: "hr@example.com" }],
      reminders: [{ offset: "custom", customDateTime: "2026-01-01T09:00" }],
    });

    const result = await run(new Date("2026-01-01T09:00:00.000Z"));
    expect(result).toEqual({ sent: 0, retried: 0, failed: 0 });
    expect(transport.sent).toHaveLength(0);
  });

  it("does not send a reminder scheduled in the future", async () => {
    await eventService.createEvent({
      name: "Future Event",
      category: "Meeting",
      eventDate: "2026-06-01",
      status: "active",
      recipients: [{ type: "email", value: "hr@example.com" }],
      reminders: [{ offset: "on_day" }],
    });

    const result = await run(new Date("2026-01-01T00:00:00.000Z"));
    expect(result).toEqual({ sent: 0, retried: 0, failed: 0 });
    expect(transport.sent).toHaveLength(0);
  });

  it("expands a department recipient to every eligible employee's email, deduplicated", async () => {
    await employeeRepo.create({ fullName: "Ada", birthdate: "1990-01-01", timezone: "UTC", department: "Engineering", email: "ada@example.com" });
    await employeeRepo.create({ fullName: "Grace", birthdate: "1990-01-02", timezone: "UTC", department: "Engineering", email: "grace@example.com" });
    await employeeRepo.create({ fullName: "Not In Dept", birthdate: "1990-01-03", timezone: "UTC", department: "Sales", email: "sales@example.com" });

    await eventService.createEvent({
      name: "Engineering Sync",
      category: "Meeting",
      eventDate: "2026-01-01",
      status: "active",
      recipients: [{ type: "department", value: "Engineering" }],
      reminders: [{ offset: "custom", customDateTime: "2026-01-01T09:00" }],
    });

    await run(new Date("2026-01-01T09:00:00.000Z"));

    expect(transport.sent).toHaveLength(1);
    const recipients = transport.sent[0]!.to.split(",").sort();
    expect(recipients).toEqual(["ada@example.com", "grace@example.com"]);
  });

  it("expands an 'all' recipient to every eligible employee's email", async () => {
    await employeeRepo.create({ fullName: "Ada", birthdate: "1990-01-01", timezone: "UTC", email: "ada@example.com" });
    await employeeRepo.create({ fullName: "Grace", birthdate: "1990-01-02", timezone: "UTC", email: "grace@example.com" });

    await eventService.createEvent({
      name: "Whole Company",
      category: "Company Event",
      eventDate: "2026-01-01",
      status: "active",
      recipients: [{ type: "all", value: "" }],
      reminders: [{ offset: "custom", customDateTime: "2026-01-01T09:00" }],
    });

    await run(new Date("2026-01-01T09:00:00.000Z"));
    const recipients = transport.sent[0]!.to.split(",").sort();
    expect(recipients).toEqual(["ada@example.com", "grace@example.com"]);
  });

  it("creates an in-app notification instead of an email when the reminder's channel is 'in_app'", async () => {
    await eventService.createEvent({
      name: "Dashboard Only",
      category: "Meeting",
      eventDate: "2026-01-01",
      status: "active",
      recipients: [{ type: "email", value: "hr@example.com" }],
      reminders: [{ offset: "custom", customDateTime: "2026-01-01T09:00", channel: "in_app" }],
    });

    const result = await run(new Date("2026-01-01T09:00:00.000Z"));
    expect(result).toEqual({ sent: 1, retried: 0, failed: 0 });
    expect(transport.sent).toHaveLength(0);

    const notes = await notifications.list();
    expect(notes).toHaveLength(1);
    expect(notes[0]!.title).toContain("Dashboard Only");
  });

  it("terminally fails immediately (no retry) when there is no resolvable recipient -- retrying would never fix it on its own", async () => {
    await eventService.createEvent({
      name: "No Email Employee",
      category: "Meeting",
      eventDate: "2026-01-01",
      status: "active",
      recipients: [{ type: "department", value: "Nonexistent" }],
      reminders: [{ offset: "custom", customDateTime: "2026-01-01T09:00" }],
    });

    const result = await run(new Date("2026-01-01T09:00:00.000Z"));
    expect(result).toEqual({ sent: 0, retried: 0, failed: 1 });

    const { events } = await eventRepo.list();
    expect(events[0]!.reminders[0]!.status).toBe("failed");
    expect(events[0]!.reminders[0]!.error).toBeTruthy();
  });

  it("retries a transient send failure instead of immediately failing it", async () => {
    await eventService.createEvent({
      name: "Flaky",
      category: "Meeting",
      eventDate: "2026-01-01",
      status: "active",
      recipients: [{ type: "email", value: "hr@example.com" }],
      reminders: [{ offset: "custom", customDateTime: "2026-01-01T09:00" }],
    });
    transport.failNext = true;

    const result = await run(new Date("2026-01-01T09:00:00.000Z"));
    expect(result).toEqual({ sent: 0, retried: 1, failed: 0 });

    const { events } = await eventRepo.list();
    expect(events[0]!.reminders[0]!.status).toBe("scheduled");
    expect(events[0]!.reminders[0]!.retryCount).toBe(1);
    expect(events[0]!.reminders[0]!.error).toContain("simulated SMTP failure");
    // Rescheduled into the future, not immediately due again.
    expect(new Date(events[0]!.reminders[0]!.scheduledFor).getTime()).toBeGreaterThan(new Date("2026-01-01T09:00:00.000Z").getTime());
  });

  it("marks a reminder terminally failed only after exhausting the retry budget", async () => {
    await eventService.createEvent({
      name: "Always Fails",
      category: "Meeting",
      eventDate: "2026-01-01",
      status: "active",
      recipients: [{ type: "email", value: "hr@example.com" }],
      reminders: [{ offset: "custom", customDateTime: "2026-01-01T09:00" }],
    });
    transport.alwaysFail = true;

    let now = new Date("2026-01-01T09:00:00.000Z");
    expect(await run(now)).toEqual({ sent: 0, retried: 1, failed: 0 });

    now = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    expect(await run(now)).toEqual({ sent: 0, retried: 1, failed: 0 });

    now = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    expect(await run(now)).toEqual({ sent: 0, retried: 1, failed: 0 });

    now = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    expect(await run(now)).toEqual({ sent: 0, retried: 0, failed: 1 });

    const { events } = await eventRepo.list();
    expect(events[0]!.reminders[0]!.status).toBe("failed");
    expect(events[0]!.reminders[0]!.retryCount).toBe(3);
  });

  it("does not resend a reminder that's already been marked sent", async () => {
    await eventService.createEvent({
      name: "Once Only",
      category: "Meeting",
      eventDate: "2026-01-01",
      status: "active",
      recipients: [{ type: "email", value: "hr@example.com" }],
      reminders: [{ offset: "custom", customDateTime: "2026-01-01T09:00" }],
    });

    const now = new Date("2026-01-01T09:00:00.000Z");
    await run(now);
    const second = await run(now);

    expect(second).toEqual({ sent: 0, retried: 0, failed: 0 });
    expect(transport.sent).toHaveLength(1);
  });

  it("skips a disabled reminder even if its scheduled time has passed", async () => {
    await eventService.createEvent({
      name: "Disabled",
      category: "Meeting",
      eventDate: "2026-01-01",
      status: "active",
      recipients: [{ type: "email", value: "hr@example.com" }],
      reminders: [{ offset: "custom", customDateTime: "2026-01-01T09:00", enabled: false }],
    });

    const result = await run(new Date("2026-01-01T09:00:00.000Z"));
    expect(result).toEqual({ sent: 0, retried: 0, failed: 0 });
    expect(transport.sent).toHaveLength(0);
  });

  it("picks up a reminder stuck 'processing' past the recovery window, as if recovering from a crash", async () => {
    await eventService.createEvent({
      name: "Crash Recovery",
      category: "Meeting",
      eventDate: "2026-01-01",
      status: "active",
      recipients: [{ type: "email", value: "hr@example.com" }],
      reminders: [{ offset: "custom", customDateTime: "2026-01-01T09:00" }],
    });
    const { events } = await eventRepo.list();
    const reminderId = events[0]!.reminders[0]!.id;
    await eventRepo.markReminderProcessing(reminderId);
    // markReminderProcessing stamps the real wall clock; this test runs on a
    // simulated 2026 timeline, so pin updatedAt directly to that timeline
    // instead (in-memory repo returns live references, not copies).
    const stored = await eventRepo.findById(events[0]!.id);
    stored!.reminders[0]!.updatedAt = "2026-01-01T09:00:00.000Z";

    // Not yet stuck -- still within the recovery window.
    const tooSoon = await run(new Date("2026-01-01T09:05:00.000Z"));
    expect(tooSoon).toEqual({ sent: 0, retried: 0, failed: 0 });

    // Past the recovery window -- picked back up and completed.
    const recovered = await run(new Date("2026-01-01T09:15:00.000Z"));
    expect(recovered).toEqual({ sent: 1, retried: 0, failed: 0 });
  });
});
