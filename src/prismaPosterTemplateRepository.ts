import type { PosterTemplate as PrismaPosterTemplate, PrismaClient } from "@prisma/client";
import { PosterTemplateNotFoundError, PosterTemplateRepository } from "./posterTemplateRepository.js";
import { NewPosterTemplateInput, PosterTemplate } from "./posterTemplateTypes.js";

function toDomain(row: PrismaPosterTemplate): PosterTemplate {
  return {
    id: row.id,
    name: row.name,
    imagePath: row.imagePath,
    isDefault: row.isDefault,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Production implementation of PosterTemplateRepository, backed by Postgres via Prisma. */
export class PrismaPosterTemplateRepository implements PosterTemplateRepository {
  constructor(private readonly client: PrismaClient) {}

  async create(input: NewPosterTemplateInput): Promise<PosterTemplate> {
    const count = await this.client.posterTemplate.count();
    const row = await this.client.posterTemplate.create({
      data: { name: input.name, imagePath: input.imagePath, isDefault: count === 0 },
    });
    return toDomain(row);
  }

  async list(): Promise<PosterTemplate[]> {
    const rows = await this.client.posterTemplate.findMany({ orderBy: { createdAt: "asc" } });
    return rows.map(toDomain);
  }

  async findById(id: string): Promise<PosterTemplate | null> {
    const row = await this.client.posterTemplate.findUnique({ where: { id } });
    return row ? toDomain(row) : null;
  }

  async getDefault(): Promise<PosterTemplate | null> {
    const row = await this.client.posterTemplate.findFirst({ where: { isDefault: true } });
    return row ? toDomain(row) : null;
  }

  async setDefault(id: string): Promise<PosterTemplate> {
    const existing = await this.client.posterTemplate.findUnique({ where: { id } });
    if (!existing) throw new PosterTemplateNotFoundError(id);

    const [, updated] = await this.client.$transaction([
      this.client.posterTemplate.updateMany({ where: { isDefault: true }, data: { isDefault: false } }),
      this.client.posterTemplate.update({ where: { id }, data: { isDefault: true } }),
    ]);
    return toDomain(updated);
  }

  async delete(id: string): Promise<void> {
    await this.client.posterTemplate.delete({ where: { id } });
  }
}
