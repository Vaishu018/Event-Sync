import { afterEach, describe, expect, it } from "vitest";
import { renderEventMessage, substitutePlaceholders } from "../src/eventMessageTemplate.js";

describe("substitutePlaceholders", () => {
  const event = {
    name: "Q1 Town Hall",
    category: "Company Event",
    eventDate: "2026-12-25",
    eventTime: "14:00",
    location: "HQ Auditorium",
    organizer: "HR Team",
  };

  it("replaces every recognized placeholder with the matching event field", () => {
    const text = "{{eventName}} on {{eventDate}} at {{eventTime}} in {{location}}, organized by {{organizer}} ({{category}})";
    expect(substitutePlaceholders(text, event)).toBe("Q1 Town Hall on 2026-12-25 at 14:00 in HQ Auditorium, organized by HR Team (Company Event)");
  });

  it("substitutes an empty string for a missing optional field rather than leaving the placeholder", () => {
    const sparse = { ...event, eventTime: null, location: null, organizer: null };
    expect(substitutePlaceholders("Time: [{{eventTime}}] Where: [{{location}}]", sparse)).toBe("Time: [] Where: []");
  });

  it("leaves an unrecognized placeholder untouched instead of silently blanking it", () => {
    expect(substitutePlaceholders("Hello {{notARealField}}", event)).toBe("Hello {{notARealField}}");
  });

  it("tolerates whitespace inside the braces", () => {
    expect(substitutePlaceholders("{{ eventName }}", event)).toBe("Q1 Town Hall");
  });

  describe("companyName placeholder", () => {
    const originalEnv = process.env.EVENT_COMPANY_NAME;
    afterEach(() => {
      process.env.EVENT_COMPANY_NAME = originalEnv;
    });

    it("defaults to Fidelitus when EVENT_COMPANY_NAME isn't set", () => {
      delete process.env.EVENT_COMPANY_NAME;
      expect(substitutePlaceholders("{{companyName}}", event)).toBe("Fidelitus");
    });

    it("uses EVENT_COMPANY_NAME when set", () => {
      process.env.EVENT_COMPANY_NAME = "Acme Corp";
      expect(substitutePlaceholders("{{companyName}}", event)).toBe("Acme Corp");
    });
  });
});

describe("renderEventMessage", () => {
  it("renders both subject and body against the same event", () => {
    const event = { name: "Diwali", category: "Festival", eventDate: "2026-11-01", eventTime: null, location: null, organizer: null };
    const rendered = renderEventMessage({ subject: "Reminder: {{eventName}}", body: "Join us on {{eventDate}} for {{eventName}}." }, event);
    expect(rendered.subject).toBe("Reminder: Diwali");
    expect(rendered.body).toBe("Join us on 2026-11-01 for Diwali.");
  });
});
