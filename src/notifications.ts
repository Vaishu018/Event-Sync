export interface NotificationChannel {
  send(message: string): Promise<void>;
}

/**
 * Placeholder channel for this session — logs to stdout. Session 6 (Delivery
 * Integrations) is where real Email/Slack/Teams/WhatsApp channels get built;
 * this interface is what lets that slot in later without touching call sites.
 */
export class ConsoleNotificationChannel implements NotificationChannel {
  async send(message: string): Promise<void> {
    console.log(`[notify] ${message}`);
  }
}

export function formatDigestReadyMessage(date: string, timezone: string, matchedCount: number): string {
  const posterWord = matchedCount === 1 ? "poster" : "posters";
  return `Birthday digest ready for ${date} (${timezone}): ${matchedCount} ${posterWord} generated. Review at /digest/${date}.`;
}
