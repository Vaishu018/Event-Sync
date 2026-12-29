import nodemailer, { Transporter } from "nodemailer";
import { EmailMessage, EmailTransport } from "./emailTransport.js";

/** Production EmailTransport, backed by nodemailer over SMTP. */
export class NodemailerEmailTransport implements EmailTransport {
  constructor(private readonly transporter: Transporter) {}

  async sendMail(message: EmailMessage): Promise<void> {
    await this.transporter.sendMail({
      to: message.to,
      from: message.from,
      subject: message.subject,
      text: message.text,
      attachments: message.attachmentPath ? [{ path: message.attachmentPath }] : undefined,
    });
  }
}

export function createSmtpEmailTransport(smtpUrl: string): NodemailerEmailTransport {
  return new NodemailerEmailTransport(nodemailer.createTransport(smtpUrl));
}
