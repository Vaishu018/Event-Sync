export type DeliveryStatus = "sent" | "failed";

export interface DeliveryRecord {
  date: string;
  employeeId: string;
  channel: string;
  status: DeliveryStatus;
  error?: string;
  attempts: number;
  sentAt: string;
}
