export interface EmailMessage {
  to: string;
  from: string;
  subject: string;
  text: string;
  /** Omitted for plain-text emails, e.g. reminders that have no poster to attach yet. */
  attachmentPath?: string;
}

/** Seam over actual mail sending so EmailDeliveryChannel is testable without a real SMTP server. */
export interface EmailTransport {
  sendMail(message: EmailMessage): Promise<void>;
}
