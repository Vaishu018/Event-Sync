import { beforeEach, describe, expect, it } from "vitest";
import { EmailMessage, EmailTransport } from "../src/delivery/emailTransport.js";
import { InMemoryEmployeeRepository } from "../src/inMemoryRepository.js";
import { RenderResult } from "../src/renderTypes.js";
import { ReminderPosterRenderer, ReminderService } from "../src/reminderService.js";

class FakeEmailTransport implements EmailTransport {
  sent: EmailMessage[] = [];
  private failNext = 0;

  async sendMail(message: EmailMessage): Promise<void> {
    if (this.failNext > 0) {
      this.failNext--;
      throw new Error("SMTP connection refused");
    }
    this.sent.push(message);
  }

  failNextSends(count: number) {
    this.failNext = count;
  }
}

class FakePosterRenderer implements ReminderPosterRenderer {
  shouldFail = false;

  async renderForEmployee(employeeId: string, date: string): Promise<RenderResult> {
    if (this.shouldFail) {
      return { employeeId, date, status: "failed", filePath: null, error: "render blew up", generatedAt: new Date().toISOString() };
    }
    return { employeeId, date, status: "success", filePath: `/posters/${date}/${employeeId}.png`, generatedAt: new Date().toISOString() };
  }
}

describe("ReminderService", () => {
  let repo: InMemoryEmployeeRepository;
  let transport: FakeEmailTransport;
  let posterRenderer: FakePosterRenderer;
  let service: ReminderService;

  beforeEach(() => {
    repo = new InMemoryEmployeeRepository();
    transport = new FakeEmailTransport();
    posterRenderer = new FakePosterRenderer();
    service = new ReminderService(transport, { to: "hr@example.com", from: "birthdayos@example.com" }, posterRenderer);
  });

  describe("sendWeeklyDigest", () => {
    it("sends exactly one email to HR listing everyone within 7 days", async () => {
      const now = new Date(2026, 6, 27);
      await repo.create({ fullName: "Tomorrow", birthdate: "1990-07-28", timezone: "UTC" });
      await repo.create({ fullName: "Too far", birthdate: "1990-09-01", timezone: "UTC" });

      await service.sendWeeklyDigest(repo, now);

      expect(transport.sent).toHaveLength(1);
      expect(transport.sent[0]).toMatchObject({ to: "hr@example.com", from: "birthdayos@example.com" });
      expect(transport.sent[0]!.text).toContain("Tomorrow");
      expect(transport.sent[0]!.text).not.toContain("Too far");
    });

    it("never sends to the employee's own email, only HR", async () => {
      const now = new Date(2026, 6, 27);
      await repo.create({ fullName: "Ada", birthdate: "1990-07-28", timezone: "UTC", email: "ada@example.com" });

      await service.sendWeeklyDigest(repo, now);

      expect(transport.sent[0]!.to).toBe("hr@example.com");
    });
  });

  describe("sendOneDayReminders", () => {
    it("sends one email per employee whose birthday is tomorrow", async () => {
      const now = new Date(2026, 6, 27);
      await repo.create({ fullName: "Tomorrow One", birthdate: "1990-07-28", timezone: "UTC" });
      await repo.create({ fullName: "Tomorrow Two", birthdate: "1985-07-28", timezone: "UTC" });
      await repo.create({ fullName: "Not tomorrow", birthdate: "1990-07-29", timezone: "UTC" });

      const result = await service.sendOneDayReminders(repo, now);

      expect(result).toEqual({ sent: 2, failed: 0 });
      expect(transport.sent.every((m) => m.to === "hr@example.com")).toBe(true);
      expect(transport.sent.map((m) => m.subject).join(" ")).toContain("Tomorrow One");
      expect(transport.sent.map((m) => m.subject).join(" ")).toContain("Tomorrow Two");
    });

    it("attaches that employee's rendered poster to the reminder email", async () => {
      const now = new Date(2026, 6, 27);
      const employee = await repo.create({ fullName: "Tomorrow One", birthdate: "1990-07-28", timezone: "UTC" });

      await service.sendOneDayReminders(repo, now);

      expect(transport.sent).toHaveLength(1);
      expect(transport.sent[0]!.attachmentPath).toBe(`/posters/2026-07-28/${employee.id}.png`);
    });

    it("still sends the reminder as text-only when rendering the poster fails", async () => {
      const now = new Date(2026, 6, 27);
      await repo.create({ fullName: "Tomorrow One", birthdate: "1990-07-28", timezone: "UTC" });
      posterRenderer.shouldFail = true;

      const result = await service.sendOneDayReminders(repo, now);

      expect(result).toEqual({ sent: 1, failed: 0 });
      expect(transport.sent[0]!.attachmentPath).toBeUndefined();
    });

    it("isolates a failed send so the rest still go out", async () => {
      const now = new Date(2026, 6, 27);
      await repo.create({ fullName: "Fails", birthdate: "1990-07-28", timezone: "UTC" });
      await repo.create({ fullName: "Succeeds", birthdate: "1985-07-28", timezone: "UTC" });
      transport.failNextSends(1);

      const result = await service.sendOneDayReminders(repo, now);

      expect(result).toEqual({ sent: 1, failed: 1 });
    });

    it("sends nothing when nobody's birthday is tomorrow", async () => {
      const now = new Date(2026, 6, 27);
      await repo.create({ fullName: "Next week", birthdate: "1990-08-05", timezone: "UTC" });

      const result = await service.sendOneDayReminders(repo, now);

      expect(result).toEqual({ sent: 0, failed: 0 });
      expect(transport.sent).toHaveLength(0);
    });
  });
});
