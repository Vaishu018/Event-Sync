import { beforeEach, describe, expect, it } from "vitest";
import { EventPreparationTaskService, EventPreparationTaskValidationError } from "../src/eventPreparationTaskService.js";
import { EventService } from "../src/eventService.js";
import { InMemoryEventPreparationTaskRepository } from "../src/inMemoryEventPreparationTaskRepository.js";
import { InMemoryEventRepository } from "../src/inMemoryEventRepository.js";

describe("EventPreparationTaskService", () => {
  let eventRepo: InMemoryEventRepository;
  let eventService: EventService;
  let repo: InMemoryEventPreparationTaskRepository;
  let service: EventPreparationTaskService;
  let eventId: string;

  beforeEach(async () => {
    eventRepo = new InMemoryEventRepository();
    eventService = new EventService(eventRepo);
    repo = new InMemoryEventPreparationTaskRepository();
    service = new EventPreparationTaskService(repo, eventRepo);
    const event = await eventService.createEvent({
      name: "Town Hall",
      category: "Meeting",
      eventDate: "2026-06-10",
      eventTime: "14:00",
      timezone: "UTC",
      recipients: [],
      reminders: [],
    });
    eventId = event.id;
  });

  it("creates a task with no reminder when reminderOffsetMinutes isn't set", async () => {
    const task = await service.createTask(eventId, { title: "Book the room", dueDate: "2026-06-08" });
    expect(task.reminderScheduledFor).toBeNull();
    expect(task.status).toBe("pending");
  });

  it("precomputes reminderScheduledFor from dueDate/dueTime/offset in the event's timezone", async () => {
    const task = await service.createTask(eventId, {
      title: "Send invites",
      dueDate: "2026-06-08",
      dueTime: "10:00",
      reminderOffsetMinutes: 60,
    });
    // 10:00 UTC minus 60 minutes = 09:00 UTC.
    expect(task.reminderScheduledFor).toBe("2026-06-08T09:00:00.000Z");
  });

  it("rejects an invalid due date", async () => {
    await expect(service.createTask(eventId, { title: "X", dueDate: "not-a-date" })).rejects.toThrow(EventPreparationTaskValidationError);
  });

  it("rejects a missing title", async () => {
    await expect(service.createTask(eventId, { title: "  ", dueDate: "2026-06-08" })).rejects.toThrow(EventPreparationTaskValidationError);
  });

  it("recomputes reminderScheduledFor and clears reminderSentAt when dueDate changes", async () => {
    const task = await service.createTask(eventId, { title: "Prep slides", dueDate: "2026-06-08", reminderOffsetMinutes: 30 });
    await repo.markReminderSent(task.id);

    const updated = await service.updateTask(task.id, { dueDate: "2026-06-09" });
    expect(updated.reminderSentAt).toBeNull();
    expect(updated.reminderScheduledFor).not.toBe(task.reminderScheduledFor);
  });

  it("leaves reminderScheduledFor and reminderSentAt untouched when only unrelated fields change", async () => {
    const task = await service.createTask(eventId, { title: "Prep slides", dueDate: "2026-06-08", reminderOffsetMinutes: 30 });
    await repo.markReminderSent(task.id);

    const updated = await service.updateTask(task.id, { description: "Add Q&A section" });
    expect(updated.reminderSentAt).not.toBeNull();
    expect(updated.reminderScheduledFor).toBe(task.reminderScheduledFor);
  });

  it("lists tasks ordered by due date", async () => {
    await service.createTask(eventId, { title: "Later", dueDate: "2026-06-09" });
    await service.createTask(eventId, { title: "Sooner", dueDate: "2026-06-07" });
    const tasks = await service.listTasks(eventId);
    expect(tasks.map((t) => t.title)).toEqual(["Sooner", "Later"]);
  });

  it("deletes a task", async () => {
    const task = await service.createTask(eventId, { title: "Remove me", dueDate: "2026-06-08" });
    await service.deleteTask(task.id);
    expect(await service.listTasks(eventId)).toHaveLength(0);
  });
});
