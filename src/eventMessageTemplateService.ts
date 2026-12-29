import { EventMessageTemplate, EventMessageTemplateUpdateInput, NewEventMessageTemplateInput } from "./eventMessageTemplateTypes.js";
import { EventMessageTemplateNotFoundError, EventMessageTemplateRepository } from "./eventMessageTemplateRepository.js";
import { validateEventMessageTemplateInput, validateEventMessageTemplateUpdateInput } from "./validation.js";

export class EventMessageTemplateValidationError extends Error {
  constructor(public readonly errors: string[]) {
    super(`Invalid message template input: ${errors.join("; ")}`);
    this.name = "EventMessageTemplateValidationError";
  }
}

export class EventMessageTemplateService {
  constructor(private readonly repo: EventMessageTemplateRepository) {}

  async createTemplate(input: NewEventMessageTemplateInput): Promise<EventMessageTemplate> {
    const errors = validateEventMessageTemplateInput(input);
    if (errors.length > 0) throw new EventMessageTemplateValidationError(errors);
    return this.repo.create(input);
  }

  async updateTemplate(id: string, input: EventMessageTemplateUpdateInput): Promise<EventMessageTemplate> {
    const errors = validateEventMessageTemplateUpdateInput(input);
    if (errors.length > 0) throw new EventMessageTemplateValidationError(errors);
    return this.repo.update(id, input);
  }

  async listTemplates(category?: string): Promise<EventMessageTemplate[]> {
    return this.repo.list(category);
  }

  async findById(id: string): Promise<EventMessageTemplate | null> {
    return this.repo.findById(id);
  }

  async duplicateTemplate(id: string): Promise<EventMessageTemplate> {
    const existing = await this.repo.findById(id);
    if (!existing) throw new EventMessageTemplateNotFoundError(id);
    return this.repo.duplicate(id, `${existing.name} (Copy)`);
  }

  async deleteTemplate(id: string): Promise<void> {
    return this.repo.delete(id);
  }
}
