import { randomUUID } from "node:crypto";
import { EventAttachmentRepository, NewEventAttachmentMeta } from "./eventAttachmentRepository.js";
import { EventAttachment } from "./eventTypes.js";

export class InMemoryEventAttachmentRepository implements EventAttachmentRepository {
  private attachments = new Map<string, EventAttachment>();

  async create(eventId: string, meta: NewEventAttachmentMeta): Promise<EventAttachment> {
    const attachment: EventAttachment = {
      id: randomUUID(),
      eventId,
      originalName: meta.originalName,
      storedFilename: meta.storedFilename,
      mimeType: meta.mimeType,
      sizeBytes: meta.sizeBytes,
      uploadedAt: new Date().toISOString(),
    };
    this.attachments.set(attachment.id, attachment);
    return attachment;
  }

  async list(eventId: string): Promise<EventAttachment[]> {
    return Array.from(this.attachments.values())
      .filter((a) => a.eventId === eventId)
      .sort((a, b) => a.uploadedAt.localeCompare(b.uploadedAt));
  }

  async findById(id: string): Promise<EventAttachment | null> {
    return this.attachments.get(id) ?? null;
  }

  async delete(id: string): Promise<void> {
    this.attachments.delete(id);
  }

  /** Test helper. */
  clear(): void {
    this.attachments.clear();
  }
}
