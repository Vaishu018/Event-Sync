import express from "express";
import type { Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mountEventMessageTemplateRoutes } from "../src/api/eventMessageTemplateRoutes.js";
import { EventMessageTemplateService } from "../src/eventMessageTemplateService.js";
import { InMemoryEventMessageTemplateRepository } from "../src/inMemoryEventMessageTemplateRepository.js";

describe("Event message template routes", () => {
  let server: Server;
  let baseUrl: string;
  let repo: InMemoryEventMessageTemplateRepository;

  beforeEach(async () => {
    repo = new InMemoryEventMessageTemplateRepository();
    const messageTemplates = new EventMessageTemplateService(repo);

    const app = express();
    app.use(express.json());
    mountEventMessageTemplateRoutes(app, { messageTemplates });

    await new Promise<void>((resolve) => {
      server = app.listen(0, resolve);
    });
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it("creates a template and lists it back, with the placeholder cheat-sheet included", async () => {
    const createRes = await fetch(`${baseUrl}/api/event-message-templates`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Standard Reminder", category: "General", subject: "Reminder: {{eventName}}", body: "See you on {{eventDate}}." }),
    });
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    expect(created.id).toBeTruthy();

    const listRes = await fetch(`${baseUrl}/api/event-message-templates`);
    const { templates, placeholders } = await listRes.json();
    expect(templates).toHaveLength(1);
    expect(templates[0].name).toBe("Standard Reminder");
    expect(placeholders).toContain("eventName");
  });

  it("rejects invalid input with 400", async () => {
    const res = await fetch(`${baseUrl}/api/event-message-templates`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "", category: "Not Real", subject: "", body: "" }),
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.errors.length).toBeGreaterThan(0);
  });

  it("filters the list by category, always including General templates too", async () => {
    await repo.create({ name: "Meeting Only", category: "Meeting", subject: "S", body: "B" });
    await repo.create({ name: "Any Category", category: "General", subject: "S", body: "B" });
    await repo.create({ name: "Birthday Only", category: "Birthday", subject: "S", body: "B" });

    const res = await fetch(`${baseUrl}/api/event-message-templates?category=Meeting`);
    const { templates } = await res.json();
    expect(templates.map((t: { name: string }) => t.name).sort()).toEqual(["Any Category", "Meeting Only"]);
  });

  it("updates a template", async () => {
    const created = await repo.create({ name: "Original", category: "General", subject: "S", body: "B" });
    const res = await fetch(`${baseUrl}/api/event-message-templates/${created.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subject: "Updated subject" }),
    });
    expect(res.status).toBe(200);
    const updated = await res.json();
    expect(updated.subject).toBe("Updated subject");
    expect(updated.name).toBe("Original");
  });

  it("duplicates a template", async () => {
    const created = await repo.create({ name: "Original", category: "General", subject: "S", body: "B" });
    const res = await fetch(`${baseUrl}/api/event-message-templates/${created.id}/duplicate`, { method: "POST" });
    expect(res.status).toBe(201);
    const copy = await res.json();
    expect(copy.id).not.toBe(created.id);
    expect(copy.name).toBe("Original (Copy)");
  });

  it("deletes a template", async () => {
    const created = await repo.create({ name: "To Delete", category: "General", subject: "S", body: "B" });
    const res = await fetch(`${baseUrl}/api/event-message-templates/${created.id}`, { method: "DELETE" });
    expect(res.status).toBe(204);
    expect(await repo.findById(created.id)).toBeNull();
  });

  it("returns 404 deleting a nonexistent template", async () => {
    const res = await fetch(`${baseUrl}/api/event-message-templates/00000000-0000-0000-0000-000000000000`, { method: "DELETE" });
    expect(res.status).toBe(404);
  });

  it("renders a live preview with real placeholder substitution", async () => {
    const res = await fetch(`${baseUrl}/api/event-message-templates/preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subject: "Reminder: {{eventName}}",
        body: "Join us at {{location}} on {{eventDate}}.",
        event: { name: "Town Hall", category: "Meeting", eventDate: "2026-12-25", location: "HQ" },
      }),
    });
    expect(res.status).toBe(200);
    const rendered = await res.json();
    expect(rendered.subject).toBe("Reminder: Town Hall");
    expect(rendered.body).toBe("Join us at HQ on 2026-12-25.");
  });
});
