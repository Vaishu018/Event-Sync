import type { EventAgendaItem as PrismaEventAgendaItem, PrismaClient } from "@prisma/client";
import { EventAgendaItemNotFoundError, EventAgendaItemRepository } from "./eventAgendaItemRepository.js";
import { EventAgendaItem, EventAgendaItemInput } from "./eventTypes.js";

function toDomain(row: PrismaEventAgendaItem): EventAgendaItem {
  return { id: row.id, eventId: row.eventId, text: row.text, sortOrder: row.sortOrder };
}

/** Production implementation of EventAgendaItemRepository, backed by Postgres via Prisma. */
export class PrismaEventAgendaItemRepository implements EventAgendaItemRepository {
  constructor(private readonly client: PrismaClient) {}

  async create(eventId: string, input: EventAgendaItemInput): Promise<EventAgendaItem> {
    const row = await this.client.eventAgendaItem.create({
      data: { eventId, text: input.text, sortOrder: input.sortOrder ?? 0 },
    });
    return toDomain(row);
  }

  async update(id: string, input: Partial<EventAgendaItemInput>): Promise<EventAgendaItem> {
    const existing = await this.client.eventAgendaItem.findUnique({ where: { id } });
    if (!existing) throw new EventAgendaItemNotFoundError(id);
    const row = await this.client.eventAgendaItem.update({
      where: { id },
      data: { text: input.text, sortOrder: input.sortOrder },
    });
    return toDomain(row);
  }

  async list(eventId: string): Promise<EventAgendaItem[]> {
    const rows = await this.client.eventAgendaItem.findMany({ where: { eventId }, orderBy: { sortOrder: "asc" } });
    return rows.map(toDomain);
  }

  async delete(id: string): Promise<void> {
    await this.client.eventAgendaItem.delete({ where: { id } });
  }
}
