import { beforeEach, describe, expect, it } from "vitest";
import { EventAttachmentService } from "../src/eventAttachmentService.js";
import { EventAttachmentNotFoundError } from "../src/eventAttachmentRepository.js";
import { EventNotFoundError } from "../src/eventRepository.js";
import { EventService } from "../src/eventService.js";
import { InMemoryEventAttachmentRepository } from "../src/inMemoryEventAttachmentRepository.js";
import { InMemoryEventRepository } from "../src/inMemoryEventRepository.js";

describe("EventAttachmentService", () => {
  let eventRepo: InMemoryEventRepository;
  let eventService: EventService;
  let repo: InMemoryEventAttachmentRepository;
  let service: EventAttachmentService;
  let eventId: string;

  beforeEach(async () => {
    eventRepo = new InMemoryEventRepository();
    eventService = new EventService(eventRepo);
    repo = new InMemoryEventAttachmentRepository();
    service = new EventAttachmentService(repo, eventRepo);
    const event = await eventService.createEvent({ name: "Offsite", category: "Company Event", eventDate: "2026-08-01", recipients: [], reminders: [] });
    eventId = event.id;
  });

  it("records attachment metadata and lists it back", async () => {
    const attachment = await service.addAttachment(eventId, {
      originalName: "agenda.pdf",
      storedFilename: "a1b2c3.pdf",
      mimeType: "application/pdf",
      sizeBytes: 12345,
    });
    expect(attachment.originalName).toBe("agenda.pdf");

    const list = await service.listAttachments(eventId);
    expect(list).toHaveLength(1);
    expect(list[0]!.id).toBe(attachment.id);
  });

  it("throws when the event doesn't exist", async () => {
    await expect(
      service.addAttachment("00000000-0000-0000-0000-000000000000", {
        originalName: "x.png",
        storedFilename: "y.png",
        mimeType: "image/png",
        sizeBytes: 10,
      })
    ).rejects.toThrow(EventNotFoundError);
  });

  it("deletes an attachment and returns its metadata (for the route to clean up the file on disk)", async () => {
    const attachment = await service.addAttachment(eventId, {
      originalName: "notes.txt",
      storedFilename: "stored.txt",
      mimeType: "text/plain",
      sizeBytes: 5,
    });
    const deleted = await service.deleteAttachment(attachment.id);
    expect(deleted.storedFilename).toBe("stored.txt");
    expect(await service.listAttachments(eventId)).toHaveLength(0);
  });

  it("throws deleting a nonexistent attachment", async () => {
    await expect(service.deleteAttachment("00000000-0000-0000-0000-000000000000")).rejects.toThrow(EventAttachmentNotFoundError);
  });

  it("scopes listing to the given event only", async () => {
    const other = await eventService.createEvent({ name: "Other", category: "Meeting", eventDate: "2026-08-02", recipients: [], reminders: [] });
    await service.addAttachment(eventId, { originalName: "a.txt", storedFilename: "a1.txt", mimeType: "text/plain", sizeBytes: 1 });
    await service.addAttachment(other.id, { originalName: "b.txt", storedFilename: "b1.txt", mimeType: "text/plain", sizeBytes: 1 });
    expect(await service.listAttachments(eventId)).toHaveLength(1);
    expect(await service.listAttachments(other.id)).toHaveLength(1);
  });
});
