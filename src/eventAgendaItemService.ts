import { EventAgendaItemRepository } from "./eventAgendaItemRepository.js";
import { EventNotFoundError, EventRepository } from "./eventRepository.js";
import { EventAgendaItem, EventAgendaItemInput } from "./eventTypes.js";
import { validateEventAgendaItemInput } from "./validation.js";

export class EventAgendaItemValidationError extends Error {
  constructor(public readonly errors: string[]) {
    super(`Invalid agenda item input: ${errors.join("; ")}`);
    this.name = "EventAgendaItemValidationError";
  }
}

export class EventAgendaItemService {
  constructor(
    private readonly repo: EventAgendaItemRepository,
    private readonly events: EventRepository
  ) {}

  async addItem(eventId: string, input: EventAgendaItemInput): Promise<EventAgendaItem> {
    const errors = validateEventAgendaItemInput(input);
    if (errors.length > 0) throw new EventAgendaItemValidationError(errors);
    if (!(await this.events.findById(eventId))) throw new EventNotFoundError(eventId);
    return this.repo.create(eventId, input);
  }

  async updateItem(id: string, input: Partial<EventAgendaItemInput>): Promise<EventAgendaItem> {
    if (input.text !== undefined && !input.text.trim()) {
      throw new EventAgendaItemValidationError(["text cannot be empty"]);
    }
    return this.repo.update(id, input);
  }

  async listItems(eventId: string): Promise<EventAgendaItem[]> {
    return this.repo.list(eventId);
  }

  async deleteItem(id: string): Promise<void> {
    return this.repo.delete(id);
  }
}
