import type { EventAttachment as PrismaEventAttachment, PrismaClient } from "@prisma/client";
import { EventAttachmentRepository, NewEventAttachmentMeta } from "./eventAttachmentRepository.js";
import { EventAttachment } from "./eventTypes.js";

function toDomain(row: PrismaEventAttachment): EventAttachment {
  return {
    id: row.id,
    eventId: row.eventId,
    originalName: row.originalName,
    storedFilename: row.storedFilename,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    uploadedAt: row.uploadedAt.toISOString(),
  };
}

/** Production implementation of EventAttachmentRepository, backed by Postgres via Prisma. The files themselves live on disk (see eventAttachmentRoutes.ts) -- this only stores metadata. */
export class PrismaEventAttachmentRepository implements EventAttachmentRepository {
  constructor(private readonly client: PrismaClient) {}

  async create(eventId: string, meta: NewEventAttachmentMeta): Promise<EventAttachment> {
    const row = await this.client.eventAttachment.create({
      data: { eventId, originalName: meta.originalName, storedFilename: meta.storedFilename, mimeType: meta.mimeType, sizeBytes: meta.sizeBytes },
    });
    return toDomain(row);
  }

  async list(eventId: string): Promise<EventAttachment[]> {
    const rows = await this.client.eventAttachment.findMany({ where: { eventId }, orderBy: { uploadedAt: "asc" } });
    return rows.map(toDomain);
  }

  async findById(id: string): Promise<EventAttachment | null> {
    const row = await this.client.eventAttachment.findUnique({ where: { id } });
    return row ? toDomain(row) : null;
  }

  async delete(id: string): Promise<void> {
    await this.client.eventAttachment.delete({ where: { id } });
  }
}
