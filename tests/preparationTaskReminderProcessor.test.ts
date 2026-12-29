import { beforeEach, describe, expect, it } from "vitest";
import { EmailMessage, EmailTransport } from "../src/delivery/emailTransport.js";
import { EventPreparationTaskService } from "../src/eventPreparationTaskService.js";
import { EventService } from "../src/eventService.js";
import { InMemoryEmployeeRepository } from "../src/inMemoryRepository.js";
import { InMemoryEventPreparationTaskRepository } from "../src/inMemoryEventPreparationTaskRepository.js";
import { InMemoryEventRepository } from "../src/inMemoryEventRepository.js";
import { processDuePreparationTaskReminders } from "../src/preparationTaskReminderProcessor.js";

class FakeEmailTransport implements EmailTransport {
  sent: EmailMessage[] = [];
  async sendMail(message: EmailMessage): Promise<void> {
    this.sent.push(message);
  }
}

describe("processDuePreparationTaskReminders", () => {
  let eventRepo: InMemoryEventRepository;
  let eventService: EventService;
  let employeeRepo: InMemoryEmployeeRepository;
  let taskRepo: InMemoryEventPreparationTaskRepository;
  let taskService: EventPreparationTaskService;
  let transport: FakeEmailTransport;
  let eventId: string;

  beforeEach(async () => {
    eventRepo = new InMemoryEventRepository();
    eventService = new EventService(eventRepo);
    employeeRepo = new InMemoryEmployeeRepository();
    taskRepo = new InMemoryEventPreparationTaskRepository();
    taskService = new EventPreparationTaskService(taskRepo, eventRepo);
    transport = new FakeEmailTransport();
    const event = await eventService.createEvent({ name: "Launch Day", category: "Company Event", eventDate: "2026-07-01", recipients: [], reminders: [] });
    eventId = event.id;
  });

  async function run(now: Date) {
    return processDuePreparationTaskReminders(taskRepo, eventRepo, employeeRepo, transport, { from: "noreply@example.com" }, now);
  }

  it("sends a reminder email to the assignee once due, and marks it sent", async () => {
    const assignee = await employeeRepo.create({ fullName: "Priya", birthdate: "1990-01-01", email: "priya@example.com" });
    const task = await taskService.createTask(eventId, {
      title: "Finalize press release",
      dueDate: "2026-06-30",
      dueTime: "09:00",
      reminderOffsetMinutes: 60,
      assigneeId: assignee.id,
    });

    const result = await run(new Date("2026-06-30T08:00:00.000Z"));
    expect(result).toEqual({ sent: 1, skipped: 0 });
    expect(transport.sent).toHaveLength(1);
    expect(transport.sent[0]!.to).toBe("priya@example.com");
    expect(transport.sent[0]!.subject).toContain("Finalize press release");

    const refreshed = await taskRepo.findById(task.id);
    expect(refreshed!.reminderSentAt).toBeTruthy();
  });

  it("does not send before the reminder is actually due", async () => {
    const assignee = await employeeRepo.create({ fullName: "Priya", birthdate: "1990-01-01", email: "priya@example.com" });
    await taskService.createTask(eventId, {
      title: "Finalize press release",
      dueDate: "2026-06-30",
      dueTime: "09:00",
      reminderOffsetMinutes: 60,
      assigneeId: assignee.id,
    });

    const result = await run(new Date("2026-06-30T07:00:00.000Z"));
    expect(result).toEqual({ sent: 0, skipped: 0 });
    expect(transport.sent).toHaveLength(0);
  });

  it("skips (and marks processed) a task whose assignee has no email on file", async () => {
    const assignee = await employeeRepo.create({ fullName: "No Email Guy", birthdate: "1990-01-01" });
    const task = await taskService.createTask(eventId, {
      title: "Order catering",
      dueDate: "2026-06-30",
      reminderOffsetMinutes: 0,
      assigneeId: assignee.id,
    });

    const result = await run(new Date("2026-07-01T00:00:00.000Z"));
    expect(result).toEqual({ sent: 0, skipped: 1 });
    expect(transport.sent).toHaveLength(0);
    const refreshed = await taskRepo.findById(task.id);
    expect(refreshed!.reminderSentAt).toBeTruthy();
  });

  it("skips (and marks processed) a task with no assignee at all", async () => {
    await taskService.createTask(eventId, { title: "Unassigned task", dueDate: "2026-06-30", reminderOffsetMinutes: 0 });
    const result = await run(new Date("2026-07-01T00:00:00.000Z"));
    expect(result).toEqual({ sent: 0, skipped: 1 });
  });

  it("never sends twice for the same task", async () => {
    const assignee = await employeeRepo.create({ fullName: "Priya", birthdate: "1990-01-01", email: "priya@example.com" });
    await taskService.createTask(eventId, { title: "Task", dueDate: "2026-06-30", reminderOffsetMinutes: 0, assigneeId: assignee.id });

    await run(new Date("2026-07-01T00:00:00.000Z"));
    const second = await run(new Date("2026-07-02T00:00:00.000Z"));
    expect(second).toEqual({ sent: 0, skipped: 0 });
    expect(transport.sent).toHaveLength(1);
  });
});
