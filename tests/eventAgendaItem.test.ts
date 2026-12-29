import { beforeEach, describe, expect, it } from "vitest";
import { EventAgendaItemService, EventAgendaItemValidationError } from "../src/eventAgendaItemService.js";
import { EventNotFoundError } from "../src/eventRepository.js";
import { EventService } from "../src/eventService.js";
import { InMemoryEventAgendaItemRepository } from "../src/inMemoryEventAgendaItemRepository.js";
import { InMemoryEventRepository } from "../src/inMemoryEventRepository.js";

describe("EventAgendaItemService", () => {
  let eventRepo: InMemoryEventRepository;
  let eventService: EventService;
  let repo: InMemoryEventAgendaItemRepository;
  let service: EventAgendaItemService;
  let eventId: string;

  beforeEach(async () => {
    eventRepo = new InMemoryEventRepository();
    eventService = new EventService(eventRepo);
    repo = new InMemoryEventAgendaItemRepository();
    service = new EventAgendaItemService(repo, eventRepo);
    const event = await eventService.createEvent({ name: "Planning Meeting", category: "Meeting", eventDate: "2026-06-01", recipients: [], reminders: [] });
    eventId = event.id;
  });

  it("adds agenda items and lists them ordered by sortOrder", async () => {
    await service.addItem(eventId, { text: "Review budget", sortOrder: 2 });
    await service.addItem(eventId, { text: "Welcome", sortOrder: 0 });
    await service.addItem(eventId, { text: "Q&A", sortOrder: 1 });

    const items = await service.listItems(eventId);
    expect(items.map((i) => i.text)).toEqual(["Welcome", "Q&A", "Review budget"]);
  });

  it("rejects an empty item", async () => {
    await expect(service.addItem(eventId, { text: "   " })).rejects.toThrow(EventAgendaItemValidationError);
  });

  it("throws when the event doesn't exist", async () => {
    await expect(service.addItem("00000000-0000-0000-0000-000000000000", { text: "Hi" })).rejects.toThrow(EventNotFoundError);
  });

  it("updates an item's text without touching its sortOrder", async () => {
    const item = await service.addItem(eventId, { text: "Original", sortOrder: 5 });
    const updated = await service.updateItem(item.id, { text: "Revised" });
    expect(updated.text).toBe("Revised");
    expect(updated.sortOrder).toBe(5);
  });

  it("rejects clearing an item's text to empty on update", async () => {
    const item = await service.addItem(eventId, { text: "Original" });
    await expect(service.updateItem(item.id, { text: "  " })).rejects.toThrow(EventAgendaItemValidationError);
  });

  it("deletes an item", async () => {
    const item = await service.addItem(eventId, { text: "To remove" });
    await service.deleteItem(item.id);
    expect(await service.listItems(eventId)).toHaveLength(0);
  });

  it("scopes listing to the given event only", async () => {
    const other = await eventService.createEvent({ name: "Other", category: "Meeting", eventDate: "2026-06-02", recipients: [], reminders: [] });
    await service.addItem(eventId, { text: "Event 1 item" });
    await service.addItem(other.id, { text: "Event 2 item" });
    expect(await service.listItems(eventId)).toHaveLength(1);
    expect(await service.listItems(other.id)).toHaveLength(1);
  });
});
