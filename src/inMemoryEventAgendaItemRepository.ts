import { randomUUID } from "node:crypto";
import { EventAgendaItemNotFoundError, EventAgendaItemRepository } from "./eventAgendaItemRepository.js";
import { EventAgendaItem, EventAgendaItemInput } from "./eventTypes.js";

export class InMemoryEventAgendaItemRepository implements EventAgendaItemRepository {
  private items = new Map<string, EventAgendaItem>();

  async create(eventId: string, input: EventAgendaItemInput): Promise<EventAgendaItem> {
    const item: EventAgendaItem = { id: randomUUID(), eventId, text: input.text, sortOrder: input.sortOrder ?? 0 };
    this.items.set(item.id, item);
    return item;
  }

  async update(id: string, input: Partial<EventAgendaItemInput>): Promise<EventAgendaItem> {
    const existing = this.items.get(id);
    if (!existing) throw new EventAgendaItemNotFoundError(id);
    const updated: EventAgendaItem = {
      ...existing,
      text: input.text ?? existing.text,
      sortOrder: input.sortOrder ?? existing.sortOrder,
    };
    this.items.set(id, updated);
    return updated;
  }

  async list(eventId: string): Promise<EventAgendaItem[]> {
    return Array.from(this.items.values())
      .filter((i) => i.eventId === eventId)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }

  async delete(id: string): Promise<void> {
    this.items.delete(id);
  }

  /** Test helper. */
  clear(): void {
    this.items.clear();
  }
}
