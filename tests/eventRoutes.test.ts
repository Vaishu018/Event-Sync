import express from "express";
import type { Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mountEventRoutes } from "../src/api/eventRoutes.js";
import { EventService } from "../src/eventService.js";
import { InMemoryEventRepository } from "../src/inMemoryEventRepository.js";
import { InMemoryInAppNotificationRepository } from "../src/inMemoryInAppNotificationRepository.js";

describe("Event routes", () => {
  let server: Server;
  let baseUrl: string;
  let repo: InMemoryEventRepository;
  let notifications: InMemoryInAppNotificationRepository;

  beforeEach(async () => {
    repo = new InMemoryEventRepository();
    notifications = new InMemoryInAppNotificationRepository();
    const eventService = new EventService(repo);

    const app = express();
    app.use(express.json());
    mountEventRoutes(app, { eventService, notifications });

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

  it("creates an event and lists it back", async () => {
    const createRes = await fetch(`${baseUrl}/api/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Town Hall",
        category: "Company Event",
        eventDate: "2026-12-25",
        recipients: [{ type: "email", value: "hr@example.com" }],
        reminders: [{ offset: "on_day" }],
      }),
    });
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    expect(created.id).toBeTruthy();

    const listRes = await fetch(`${baseUrl}/api/events`);
    const { events, total } = await listRes.json();
    expect(total).toBe(1);
    expect(events).toHaveLength(1);
    expect(events[0].name).toBe("Town Hall");
  });

  it("rejects invalid input with 400 and a list of errors", async () => {
    const res = await fetch(`${baseUrl}/api/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "", category: "Not Real", eventDate: "bad", recipients: [], reminders: [] }),
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.errors.length).toBeGreaterThan(0);
  });

  it("rejects a malformed (non-array) recipients/reminders field with a clean 400, not a 500 (bug: used to crash)", async () => {
    const res = await fetch(`${baseUrl}/api/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Bad Shape",
        category: "Meeting",
        eventDate: "2026-12-25",
        recipients: "not-an-array",
        reminders: "not-an-array",
      }),
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.errors).toContain("recipients must be an array");
    expect(body.errors).toContain("reminders must be an array");
  });

  it("returns 404 for a nonexistent event on GET, PUT, and DELETE", async () => {
    const getRes = await fetch(`${baseUrl}/api/events/00000000-0000-0000-0000-000000000000`);
    expect(getRes.status).toBe(404);

    const putRes = await fetch(`${baseUrl}/api/events/00000000-0000-0000-0000-000000000000`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "active" }),
    });
    expect(putRes.status).toBe(404);

    const deleteRes = await fetch(`${baseUrl}/api/events/00000000-0000-0000-0000-000000000000`, { method: "DELETE" });
    expect(deleteRes.status).toBe(404);
  });

  it("updates an event", async () => {
    const created = await repo.create({
      name: "Draft Event",
      category: "Meeting",
      eventDate: "2026-12-25",
      status: "draft",
      recipients: [{ type: "email", value: "a@example.com" }],
      reminders: [],
    });

    const res = await fetch(`${baseUrl}/api/events/${created.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "active" }),
    });
    expect(res.status).toBe(200);
    const updated = await res.json();
    expect(updated.status).toBe("active");
  });

  it("deletes an event", async () => {
    const created = await repo.create({ name: "To Delete", category: "Meeting", eventDate: "2026-12-25", recipients: [], reminders: [] });

    const res = await fetch(`${baseUrl}/api/events/${created.id}`, { method: "DELETE" });
    expect(res.status).toBe(204);
    expect(await repo.findById(created.id)).toBeNull();
  });

  it("filters the list by category and search", async () => {
    await repo.create({ name: "Alice Birthday", category: "Birthday", eventDate: "2026-12-25", recipients: [], reminders: [] });
    await repo.create({ name: "Sales Sync", category: "Meeting", eventDate: "2026-12-20", recipients: [], reminders: [] });

    const res = await fetch(`${baseUrl}/api/events?category=${encodeURIComponent("Birthday")}`);
    const { events } = await res.json();
    expect(events).toHaveLength(1);
    expect(events[0].name).toBe("Alice Birthday");

    const searchRes = await fetch(`${baseUrl}/api/events?search=sales`);
    const { events: searched } = await searchRes.json();
    expect(searched).toHaveLength(1);
    expect(searched[0].name).toBe("Sales Sync");
  });

  it("paginates and sorts via query params", async () => {
    for (let i = 1; i <= 3; i++) {
      await repo.create({ name: `Event ${i}`, category: "Meeting", eventDate: `2026-12-${10 + i}`, recipients: [], reminders: [] });
    }
    const res = await fetch(`${baseUrl}/api/events?page=1&pageSize=2&sortBy=name&sortDir=desc`);
    const { events, total } = await res.json();
    expect(total).toBe(3);
    expect(events).toHaveLength(2);
    expect(events[0].name).toBe("Event 3");
  });

  it("cancels an event and its pending reminders", async () => {
    const created = await repo.create({
      name: "To Cancel",
      category: "Meeting",
      eventDate: "2026-12-25",
      status: "active",
      recipients: [{ type: "email", value: "a@example.com" }],
      reminders: [{ offset: "on_day" }],
    });

    const res = await fetch(`${baseUrl}/api/events/${created.id}/cancel`, { method: "POST" });
    expect(res.status).toBe(200);
    const cancelled = await res.json();
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.reminders[0].status).toBe("cancelled");
  });

  it("cancels this and every later occurrence in a series, leaving earlier ones alone", async () => {
    const seriesId = "series-1";
    const eventDates = ["2026-01-05", "2026-01-12", "2026-01-19"];
    const occurrences = await Promise.all(
      eventDates.map((eventDate, seriesIndex) =>
        repo.create({
          name: "Weekly Sync",
          category: "Meeting",
          eventDate,
          status: "active",
          seriesId,
          seriesIndex,
          recipients: [{ type: "email", value: "a@example.com" }],
          reminders: [{ offset: "on_day" }],
        })
      )
    );

    const res = await fetch(`${baseUrl}/api/events/${occurrences[1]!.id}/cancel-series`, { method: "POST" });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.cancelled).toBe(2);

    const { events } = await repo.list();
    const statuses = new Map(events.map((e) => [e.seriesIndex, e.status]));
    expect(statuses.get(0)).toBe("active");
    expect(statuses.get(1)).toBe("cancelled");
    expect(statuses.get(2)).toBe("cancelled");
  });

  it("returns 400 for cancel-series on an event that isn't part of a series", async () => {
    const created = await repo.create({
      name: "One-off",
      category: "Meeting",
      eventDate: "2026-12-25",
      recipients: [],
      reminders: [],
    });
    const res = await fetch(`${baseUrl}/api/events/${created.id}/cancel-series`, { method: "POST" });
    expect(res.status).toBe(400);
  });

  it("duplicates an event as a new draft", async () => {
    const created = await repo.create({
      name: "Original",
      category: "Meeting",
      eventDate: "2026-12-25",
      status: "active",
      recipients: [{ type: "email", value: "a@example.com" }],
      reminders: [{ offset: "on_day" }],
    });

    const res = await fetch(`${baseUrl}/api/events/${created.id}/duplicate`, { method: "POST" });
    expect(res.status).toBe(201);
    const copy = await res.json();
    expect(copy.id).not.toBe(created.id);
    expect(copy.name).toBe("Original (Copy)");
    expect(copy.status).toBe("draft");
  });

  it("retries a failed reminder via its own endpoint", async () => {
    const created = await repo.create({
      name: "Will Retry",
      category: "Meeting",
      eventDate: "2026-01-01",
      recipients: [],
      reminders: [{ offset: "custom", customDateTime: "2026-01-01T09:00" }],
    });
    const reminderId = created.reminders[0]!.id;
    await repo.applyReminderAttempt(reminderId, { kind: "failed", error: "boom" });

    const res = await fetch(`${baseUrl}/api/events/${created.id}/reminders/${reminderId}/retry`, { method: "POST" });
    expect(res.status).toBe(200);
    const retried = await res.json();
    expect(retried.status).toBe("scheduled");

    const badRetry = await fetch(`${baseUrl}/api/events/${created.id}/reminders/${reminderId}/retry`, { method: "POST" });
    expect(badRetry.status).toBe(409); // already "scheduled" again, not retryable a second time
  });

  it("exports events as CSV", async () => {
    await repo.create({ name: "CSV Event", category: "Meeting", eventDate: "2026-12-25", recipients: [], reminders: [] });

    const res = await fetch(`${baseUrl}/api/events/export`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/csv");
    const csv = await res.text();
    expect(csv).toContain("CSV Event");
  });

  it("lists distinct tags across every event", async () => {
    await repo.create({ name: "E1", category: "Meeting", eventDate: "2026-12-25", tags: ["Zeta", "Alpha"], recipients: [], reminders: [] });
    await repo.create({ name: "E2", category: "Meeting", eventDate: "2026-12-26", tags: ["Alpha", "Beta"], recipients: [], reminders: [] });

    const res = await fetch(`${baseUrl}/api/events/tags`);
    expect(res.status).toBe(200);
    expect((await res.json()).tags).toEqual(["Alpha", "Beta", "Zeta"]);
  });

  it("lists and marks in-app notifications read", async () => {
    const created = await notifications.create({ title: "Reminder sent", message: "Town Hall reminder delivered" });

    const listRes = await fetch(`${baseUrl}/api/notifications`);
    const { notifications: listed } = await listRes.json();
    expect(listed).toHaveLength(1);
    expect(listed[0].readAt).toBeNull();

    const readRes = await fetch(`${baseUrl}/api/notifications/${created.id}/read`, { method: "POST" });
    expect(readRes.status).toBe(204);

    const afterRes = await fetch(`${baseUrl}/api/notifications?unreadOnly=true`);
    const { notifications: afterRead } = await afterRes.json();
    expect(afterRead).toHaveLength(0);
  });
});
