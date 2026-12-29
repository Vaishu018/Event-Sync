import { EventAgendaItem, EventAgendaItemInput } from "./eventTypes.js";

export class EventAgendaItemNotFoundError extends Error {
  constructor(id: string) {
    super(`No agenda item found with id ${id}`);
    this.name = "EventAgendaItemNotFoundError";
  }
}

export interface EventAgendaItemRepository {
  create(eventId: string, input: EventAgendaItemInput): Promise<EventAgendaItem>;
  update(id: string, input: Partial<EventAgendaItemInput>): Promise<EventAgendaItem>;
  /** Ordered by sortOrder ascending. */
  list(eventId: string): Promise<EventAgendaItem[]>;
  delete(id: string): Promise<void>;
}
