import type { EventMessageTemplate as PrismaEventMessageTemplate, PrismaClient } from "@prisma/client";
import { EventMessageTemplate, EventMessageTemplateUpdateInput, NewEventMessageTemplateInput } from "./eventMessageTemplateTypes.js";
import { EventMessageTemplateNotFoundError, EventMessageTemplateRepository } from "./eventMessageTemplateRepository.js";

function toDomain(row: PrismaEventMessageTemplate): EventMessageTemplate {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    subject: row.subject,
    body: row.body,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Production implementation of EventMessageTemplateRepository, backed by Postgres via Prisma. */
export class PrismaEventMessageTemplateRepository implements EventMessageTemplateRepository {
  constructor(private readonly client: PrismaClient) {}

  async create(input: NewEventMessageTemplateInput): Promise<EventMessageTemplate> {
    const row = await this.client.eventMessageTemplate.create({
      data: { name: input.name, category: input.category, subject: input.subject, body: input.body },
    });
    return toDomain(row);
  }

  async update(id: string, input: EventMessageTemplateUpdateInput): Promise<EventMessageTemplate> {
    const existing = await this.client.eventMessageTemplate.findUnique({ where: { id } });
    if (!existing) throw new EventMessageTemplateNotFoundError(id);
    const row = await this.client.eventMessageTemplate.update({
      where: { id },
      data: { name: input.name, category: input.category, subject: input.subject, body: input.body },
    });
    return toDomain(row);
  }

  async list(category?: string): Promise<EventMessageTemplate[]> {
    const rows = await this.client.eventMessageTemplate.findMany({
      where: category ? { OR: [{ category }, { category: "General" }] } : undefined,
      orderBy: { name: "asc" },
    });
    return rows.map(toDomain);
  }

  async findById(id: string): Promise<EventMessageTemplate | null> {
    const row = await this.client.eventMessageTemplate.findUnique({ where: { id } });
    return row ? toDomain(row) : null;
  }

  async duplicate(id: string, nameOverride: string): Promise<EventMessageTemplate> {
    const existing = await this.client.eventMessageTemplate.findUnique({ where: { id } });
    if (!existing) throw new EventMessageTemplateNotFoundError(id);
    return this.create({ name: nameOverride, category: existing.category, subject: existing.subject, body: existing.body });
  }

  async delete(id: string): Promise<void> {
    await this.client.eventMessageTemplate.delete({ where: { id } });
  }
}
