import type { InAppNotification as PrismaInAppNotification, PrismaClient } from "@prisma/client";
import { InAppNotification } from "./eventTypes.js";
import { InAppNotificationRepository, NewInAppNotificationInput } from "./inAppNotificationRepository.js";

function toDomain(row: PrismaInAppNotification): InAppNotification {
  return {
    id: row.id,
    eventId: row.eventId,
    reminderId: row.reminderId,
    title: row.title,
    message: row.message,
    createdAt: row.createdAt.toISOString(),
    readAt: row.readAt ? row.readAt.toISOString() : null,
  };
}

export class PrismaInAppNotificationRepository implements InAppNotificationRepository {
  constructor(private readonly client: PrismaClient) {}

  async create(input: NewInAppNotificationInput): Promise<InAppNotification> {
    const row = await this.client.inAppNotification.create({
      data: {
        eventId: input.eventId ?? null,
        reminderId: input.reminderId ?? null,
        title: input.title,
        message: input.message,
      },
    });
    return toDomain(row);
  }

  async list(options?: { unreadOnly?: boolean; limit?: number }): Promise<InAppNotification[]> {
    const rows = await this.client.inAppNotification.findMany({
      where: options?.unreadOnly ? { readAt: null } : undefined,
      orderBy: { createdAt: "desc" },
      take: options?.limit,
    });
    return rows.map(toDomain);
  }

  async markRead(id: string): Promise<void> {
    await this.client.inAppNotification.update({ where: { id }, data: { readAt: new Date() } });
  }
}
