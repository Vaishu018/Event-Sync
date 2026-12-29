import { EventAttachment } from "./eventTypes.js";

export class EventAttachmentNotFoundError extends Error {
  constructor(id: string) {
    super(`No attachment found with id ${id}`);
    this.name = "EventAttachmentNotFoundError";
  }
}

export interface NewEventAttachmentMeta {
  originalName: string;
  /** The random on-disk filename this file is actually stored under -- never derived from user input. */
  storedFilename: string;
  mimeType: string;
  sizeBytes: number;
}

export interface EventAttachmentRepository {
  create(eventId: string, meta: NewEventAttachmentMeta): Promise<EventAttachment>;
  list(eventId: string): Promise<EventAttachment[]>;
  findById(id: string): Promise<EventAttachment | null>;
  delete(id: string): Promise<void>;
}
