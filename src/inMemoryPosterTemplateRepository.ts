import { randomUUID } from "node:crypto";
import { PosterTemplateNotFoundError, PosterTemplateRepository } from "./posterTemplateRepository.js";
import { NewPosterTemplateInput, PosterTemplate } from "./posterTemplateTypes.js";

/**
 * In-memory implementation of PosterTemplateRepository. Used in unit tests and
 * local development so the poster library can be exercised without a live
 * Postgres connection. PrismaPosterTemplateRepository is the production implementation.
 */
export class InMemoryPosterTemplateRepository implements PosterTemplateRepository {
  private templates = new Map<string, PosterTemplate>();

  async create(input: NewPosterTemplateInput): Promise<PosterTemplate> {
    const template: PosterTemplate = {
      id: randomUUID(),
      name: input.name,
      imagePath: input.imagePath,
      isDefault: this.templates.size === 0, // first upload becomes the default automatically
      createdAt: new Date().toISOString(),
    };
    this.templates.set(template.id, template);
    return template;
  }

  async list(): Promise<PosterTemplate[]> {
    return Array.from(this.templates.values()).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async findById(id: string): Promise<PosterTemplate | null> {
    return this.templates.get(id) ?? null;
  }

  async getDefault(): Promise<PosterTemplate | null> {
    return Array.from(this.templates.values()).find((t) => t.isDefault) ?? null;
  }

  async setDefault(id: string): Promise<PosterTemplate> {
    const target = this.templates.get(id);
    if (!target) throw new PosterTemplateNotFoundError(id);
    for (const t of this.templates.values()) {
      if (t.isDefault && t.id !== id) this.templates.set(t.id, { ...t, isDefault: false });
    }
    const updated = { ...target, isDefault: true };
    this.templates.set(id, updated);
    return updated;
  }

  async delete(id: string): Promise<void> {
    this.templates.delete(id);
  }

  /** Test helper: clears all state between tests. */
  clear(): void {
    this.templates.clear();
  }
}
