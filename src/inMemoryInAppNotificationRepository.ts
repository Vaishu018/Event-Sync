import { randomUUID } from "node:crypto";
import { InAppNotification } from "./eventTypes.js";
import { InAppNotificationRepository, NewInAppNotificationInput } from "./inAppNotificationRepository.js";

export class InMemoryInAppNotificationRepository implements InAppNotificationRepository {
  private notifications: InAppNotification[] = [];

  async create(input: NewInAppNotificationInput): Promise<InAppNotification> {
    const notification: InAppNotification = {
      id: randomUUID(),
      eventId: input.eventId ?? null,
      reminderId: input.reminderId ?? null,
      title: input.title,
      message: input.message,
      createdAt: new Date().toISOString(),
      readAt: null,
    };
    this.notifications.unshift(notification);
    return notification;
  }

  async list(options?: { unreadOnly?: boolean; limit?: number }): Promise<InAppNotification[]> {
    let all = this.notifications;
    if (options?.unreadOnly) all = all.filter((n) => !n.readAt);
    return options?.limit ? all.slice(0, options.limit) : all;
  }

  async markRead(id: string): Promise<void> {
    const notification = this.notifications.find((n) => n.id === id);
    if (notification) notification.readAt = new Date().toISOString();
  }

  /** Test helper. */
  clear(): void {
    this.notifications = [];
  }
}
