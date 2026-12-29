export interface PosterDeliveryPayload {
  date: string;
  employeeId: string;
  employeeName: string;
  department: string | null;
  /** Local filesystem path to the rendered PNG (Session 3 output). */
  posterPath: string;
}

export interface ChannelSendResult {
  success: boolean;
  error?: string;
}

/** A self-contained adapter for one delivery channel — new channels plug in without touching the delivery worker. */
export interface DeliveryChannel {
  readonly name: string;
  send(poster: PosterDeliveryPayload): Promise<ChannelSendResult>;
}
