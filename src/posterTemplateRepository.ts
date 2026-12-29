import { NewPosterTemplateInput, PosterTemplate } from "./posterTemplateTypes.js";

export class PosterTemplateNotFoundError extends Error {
  constructor(id: string) {
    super(`No poster template found with id ${id}`);
    this.name = "PosterTemplateNotFoundError";
  }
}

export interface PosterTemplateRepository {
  create(input: NewPosterTemplateInput): Promise<PosterTemplate>;
  list(): Promise<PosterTemplate[]>;
  findById(id: string): Promise<PosterTemplate | null>;
  /** The org-wide fallback used when an employee has no override — at most one template is ever marked default. */
  getDefault(): Promise<PosterTemplate | null>;
  /** Marks this template as the default, atomically clearing the flag from any other. Throws if the id doesn't exist. */
  setDefault(id: string): Promise<PosterTemplate>;
  delete(id: string): Promise<void>;
}
