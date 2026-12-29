import { randomUUID } from "node:crypto";
import { EventMessageTemplate, EventMessageTemplateUpdateInput, NewEventMessageTemplateInput } from "./eventMessageTemplateTypes.js";
import { EventMessageTemplateNotFoundError, EventMessageTemplateRepository } from "./eventMessageTemplateRepository.js";

export class InMemoryEventMessageTemplateRepository implements EventMessageTemplateRepository {
  private templates = new Map<string, EventMessageTemplate>();

  async create(input: NewEventMessageTemplateInput): Promise<EventMessageTemplate> {
    const now = new Date().toISOString();
    const template: EventMessageTemplate = {
      id: randomUUID(),
      name: input.name,
      category: input.category,
      subject: input.subject,
      body: input.body,
      createdAt: now,
      updatedAt: now,
    };
    this.templates.set(template.id, template);
    return template;
  }

  async update(id: string, input: EventMessageTemplateUpdateInput): Promise<EventMessageTemplate> {
    const existing = this.templates.get(id);
    if (!existing) throw new EventMessageTemplateNotFoundError(id);
    const updated: EventMessageTemplate = {
      ...existing,
      name: input.name ?? existing.name,
      category: input.category ?? existing.category,
      subject: input.subject ?? existing.subject,
      body: input.body ?? existing.body,
      updatedAt: new Date().toISOString(),
    };
    this.templates.set(id, updated);
    return updated;
  }

  async list(category?: string): Promise<EventMessageTemplate[]> {
    const all = Array.from(this.templates.values());
    const filtered = category ? all.filter((t) => t.category === category || t.category === "General") : all;
    return filtered.sort((a, b) => a.name.localeCompare(b.name));
  }

  async findById(id: string): Promise<EventMessageTemplate | null> {
    return this.templates.get(id) ?? null;
  }

  async duplicate(id: string, nameOverride: string): Promise<EventMessageTemplate> {
    const existing = this.templates.get(id);
    if (!existing) throw new EventMessageTemplateNotFoundError(id);
    return this.create({ name: nameOverride, category: existing.category, subject: existing.subject, body: existing.body });
  }

  async delete(id: string): Promise<void> {
    this.templates.delete(id);
  }

  /** Test helper. */
  clear(): void {
    this.templates.clear();
  }
}
