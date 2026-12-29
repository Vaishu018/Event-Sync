import { EventAttachmentNotFoundError, EventAttachmentRepository, NewEventAttachmentMeta } from "./eventAttachmentRepository.js";
import { EventNotFoundError, EventRepository } from "./eventRepository.js";
import { EventAttachment } from "./eventTypes.js";

export class EventAttachmentService {
  constructor(
    private readonly repo: EventAttachmentRepository,
    private readonly events: EventRepository
  ) {}

  async addAttachment(eventId: string, meta: NewEventAttachmentMeta): Promise<EventAttachment> {
    if (!(await this.events.findById(eventId))) throw new EventNotFoundError(eventId);
    return this.repo.create(eventId, meta);
  }

  async listAttachments(eventId: string): Promise<EventAttachment[]> {
    return this.repo.list(eventId);
  }

  async findById(id: string): Promise<EventAttachment | null> {
    return this.repo.findById(id);
  }

  async deleteAttachment(id: string): Promise<EventAttachment> {
    const existing = await this.repo.findById(id);
    if (!existing) throw new EventAttachmentNotFoundError(id);
    await this.repo.delete(id);
    return existing;
  }
}
