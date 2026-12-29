import { EmailTransport } from "./delivery/emailTransport.js";
import { formatOneDayBeforeEmail, formatWeeklyDigestEmail, getEmployeesWithBirthdayTomorrow, getUpcomingBirthdays } from "./reminders.js";
import { EmployeeRepository } from "./repository.js";
import { RenderResult } from "./renderTypes.js";

export interface ReminderServiceConfig {
  to: string;
  from: string;
}

/** The slice of PosterRenderer's interface the reminder needs — lets tests use a fake instead of a real rasterizer/Prisma repo. */
export interface ReminderPosterRenderer {
  renderForEmployee(employeeId: string, date: string): Promise<RenderResult>;
}

/** YYYY-MM-DD for the calendar day after `now`, in local wall-clock time — matches the rest of this file's "HR-facing, not timezone-scoped" dates. */
function tomorrowDateString(now: Date): string {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const month = String(tomorrow.getMonth() + 1).padStart(2, "0");
  const day = String(tomorrow.getDate()).padStart(2, "0");
  return `${tomorrow.getFullYear()}-${month}-${day}`;
}

/** Sends HR-only reminder emails (no employee ever receives these) — a weekly heads-up and a same-day-before nudge. */
export class ReminderService {
  constructor(
    private readonly transport: EmailTransport,
    private readonly config: ReminderServiceConfig,
    private readonly posterRenderer: ReminderPosterRenderer
  ) {}

  async sendWeeklyDigest(repo: EmployeeRepository, now: Date = new Date()): Promise<void> {
    const upcoming = await getUpcomingBirthdays(repo, now, 7);
    const { subject, text } = formatWeeklyDigestEmail(upcoming, now);
    await this.transport.sendMail({ to: this.config.to, from: this.config.from, subject, text });
  }

  /**
   * One email per employee whose birthday is tomorrow, with that employee's
   * poster rendered and attached so HR can forward it (e.g. to WhatsApp)
   * ahead of the actual day. A poster-render failure never blocks the
   * reminder itself — it just goes out as text-only, same as a send failure
   * isolates so one bad case doesn't block the rest.
   */
  async sendOneDayReminders(repo: EmployeeRepository, now: Date = new Date()): Promise<{ sent: number; failed: number }> {
    const employees = await getEmployeesWithBirthdayTomorrow(repo, now);
    const date = tomorrowDateString(now);
    let sent = 0;
    let failed = 0;
    for (const employee of employees) {
      const { subject, text } = formatOneDayBeforeEmail(employee);
      let attachmentPath: string | undefined;
      try {
        const render = await this.posterRenderer.renderForEmployee(employee.id, date);
        if (render.status === "success" && render.filePath) attachmentPath = render.filePath;
      } catch (err) {
        console.error(`Failed to render poster for one-day-before reminder, employee ${employee.id}:`, err);
      }
      try {
        await this.transport.sendMail({ to: this.config.to, from: this.config.from, subject, text, attachmentPath });
        sent++;
      } catch (err) {
        failed++;
        console.error(`Failed to send one-day-before reminder for employee ${employee.id}:`, err);
      }
    }
    return { sent, failed };
  }
}
