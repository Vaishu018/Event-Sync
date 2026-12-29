import express from "express";
import type { Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mountEventSubResourceRoutes } from "../src/api/eventSubResourceRoutes.js";
import { EventAgendaItemService } from "../src/eventAgendaItemService.js";
import { EventAttachmentService } from "../src/eventAttachmentService.js";
import { EventPreparationTaskService } from "../src/eventPreparationTaskService.js";
import { EventService } from "../src/eventService.js";
import { InMemoryEventAgendaItemRepository } from "../src/inMemoryEventAgendaItemRepository.js";
import { InMemoryEventAttachmentRepository } from "../src/inMemoryEventAttachmentRepository.js";
import { InMemoryEventPreparationTaskRepository } from "../src/inMemoryEventPreparationTaskRepository.js";
import { InMemoryEventRepository } from "../src/inMemoryEventRepository.js";

describe("Event sub-resource routes", () => {
  let server: Server;
  let baseUrl: string;
  let eventRepo: InMemoryEventRepository;
  let eventService: EventService;
  let eventId: string;

  beforeEach(async () => {
    eventRepo = new InMemoryEventRepository();
    eventService = new EventService(eventRepo);
    const agendaItems = new EventAgendaItemService(new InMemoryEventAgendaItemRepository(), eventRepo);
    const preparationTasks = new EventPreparationTaskService(new InMemoryEventPreparationTaskRepository(), eventRepo);
    const attachments = new EventAttachmentService(new InMemoryEventAttachmentRepository(), eventRepo);

    const app = express();
    app.use(express.json());
    mountEventSubResourceRoutes(app, { agendaItems, preparationTasks, attachments });

    await new Promise<void>((resolve) => {
      server = app.listen(0, resolve);
    });
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    baseUrl = `http://127.0.0.1:${port}`;

    const event = await eventService.createEvent({ name: "Route Test Event", category: "Meeting", eventDate: "2026-09-01", recipients: [], reminders: [] });
    eventId = event.id;
  });

  afterEach(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  describe("agenda items", () => {
    it("creates, lists, updates, and deletes an agenda item", async () => {
      const createRes = await fetch(`${baseUrl}/api/events/${eventId}/agenda-items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: "Opening remarks" }),
      });
      expect(createRes.status).toBe(201);
      const created = await createRes.json();

      const listRes = await fetch(`${baseUrl}/api/events/${eventId}/agenda-items`);
      const { items } = await listRes.json();
      expect(items).toHaveLength(1);

      const updateRes = await fetch(`${baseUrl}/api/agenda-items/${created.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: "Updated remarks" }),
      });
      expect(updateRes.status).toBe(200);
      expect((await updateRes.json()).text).toBe("Updated remarks");

      const deleteRes = await fetch(`${baseUrl}/api/agenda-items/${created.id}`, { method: "DELETE" });
      expect(deleteRes.status).toBe(204);
    });

    it("returns 404 adding an agenda item to a nonexistent event", async () => {
      const res = await fetch(`${baseUrl}/api/events/00000000-0000-0000-0000-000000000000/agenda-items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: "Hi" }),
      });
      expect(res.status).toBe(404);
    });
  });

  describe("preparation tasks", () => {
    it("creates, lists, updates, and deletes a preparation task", async () => {
      const createRes = await fetch(`${baseUrl}/api/events/${eventId}/preparation-tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Book catering", dueDate: "2026-08-30" }),
      });
      expect(createRes.status).toBe(201);
      const created = await createRes.json();
      expect(created.status).toBe("pending");

      const listRes = await fetch(`${baseUrl}/api/events/${eventId}/preparation-tasks`);
      const { tasks } = await listRes.json();
      expect(tasks).toHaveLength(1);

      const updateRes = await fetch(`${baseUrl}/api/preparation-tasks/${created.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "done" }),
      });
      expect(updateRes.status).toBe(200);
      expect((await updateRes.json()).status).toBe("done");

      const deleteRes = await fetch(`${baseUrl}/api/preparation-tasks/${created.id}`, { method: "DELETE" });
      expect(deleteRes.status).toBe(204);
    });

    it("rejects an invalid due date with 400", async () => {
      const res = await fetch(`${baseUrl}/api/events/${eventId}/preparation-tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "X", dueDate: "nope" }),
      });
      expect(res.status).toBe(400);
    });
  });

  describe("attachments", () => {
    it("returns an empty list for an event with no attachments", async () => {
      const res = await fetch(`${baseUrl}/api/events/${eventId}/attachments`);
      expect(res.status).toBe(200);
      expect((await res.json()).attachments).toEqual([]);
    });

    it("uploads a file and lists it back with a URL, then deletes it", async () => {
      const form = new FormData();
      form.append("file", new Blob(["hello world"], { type: "text/plain" }), "notes.txt");

      const uploadRes = await fetch(`${baseUrl}/api/events/${eventId}/attachments`, { method: "POST", body: form });
      expect(uploadRes.status).toBe(201);
      const uploaded = await uploadRes.json();
      expect(uploaded.originalName).toBe("notes.txt");
      expect(uploaded.url).toContain("/uploads/event-attachments/");

      const listRes = await fetch(`${baseUrl}/api/events/${eventId}/attachments`);
      const { attachments } = await listRes.json();
      expect(attachments).toHaveLength(1);

      const deleteRes = await fetch(`${baseUrl}/api/attachments/${uploaded.id}`, { method: "DELETE" });
      expect(deleteRes.status).toBe(204);
    });

    it("rejects an upload with no file", async () => {
      const res = await fetch(`${baseUrl}/api/events/${eventId}/attachments`, { method: "POST", body: new FormData() });
      expect(res.status).toBe(400);
    });
  });
});
