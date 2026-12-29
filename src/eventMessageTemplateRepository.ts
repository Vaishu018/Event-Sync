import { EventMessageTemplate, EventMessageTemplateUpdateInput, NewEventMessageTemplateInput } from "./eventMessageTemplateTypes.js";

export class EventMessageTemplateNotFoundError extends Error {
  constructor(id: string) {
    super(`No message template found with id ${id}`);
    this.name = "EventMessageTemplateNotFoundError";
  }
}

export interface EventMessageTemplateRepository {
  create(input: NewEventMessageTemplateInput): Promise<EventMessageTemplate>;
  update(id: string, input: EventMessageTemplateUpdateInput): Promise<EventMessageTemplate>;
  list(category?: string): Promise<EventMessageTemplate[]>;
  findById(id: string): Promise<EventMessageTemplate | null>;
  duplicate(id: string, nameOverride: string): Promise<EventMessageTemplate>;
  delete(id: string): Promise<void>;
}
