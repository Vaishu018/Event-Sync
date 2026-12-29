import { InAppNotification } from "./eventTypes.js";

export interface NewInAppNotificationInput {
  eventId?: string | null;
  reminderId?: string | null;
  title: string;
  message: string;
}

export interface InAppNotificationRepository {
  create(input: NewInAppNotificationInput): Promise<InAppNotification>;
  /** Most recent first. */
  list(options?: { unreadOnly?: boolean; limit?: number }): Promise<InAppNotification[]>;
  markRead(id: string): Promise<void>;
}
