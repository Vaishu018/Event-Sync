export type AlertSeverity = "warning" | "critical";
export type AlertComponent = "scheduler" | "renderer" | "delivery" | "digest";

export interface Alert {
  severity: AlertSeverity;
  component: AlertComponent;
  message: string;
  at: string;
}

/**
 * Distinct from Session 5's NotificationChannel: notifications are the
 * routine "a digest is ready" ping, alerts are for something actually broken
 * — job failures, render failures, delivery failures, missed scheduler runs.
 */
export interface AlertChannel {
  send(alert: Alert): Promise<void>;
}

export class ConsoleAlertChannel implements AlertChannel {
  async send(alert: Alert): Promise<void> {
    const line = `[ALERT:${alert.severity}] [${alert.component}] ${alert.message}`;
    if (alert.severity === "critical") {
      console.error(line);
    } else {
      console.warn(line);
    }
  }
}

export function buildAlert(component: AlertComponent, severity: AlertSeverity, message: string): Alert {
  return { component, severity, message, at: new Date().toISOString() };
}
