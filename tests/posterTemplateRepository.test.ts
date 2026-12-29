import { beforeEach, describe, expect, it } from "vitest";
import { InMemoryPosterTemplateRepository } from "../src/inMemoryPosterTemplateRepository.js";
import { PosterTemplateNotFoundError } from "../src/posterTemplateRepository.js";

describe("InMemoryPosterTemplateRepository", () => {
  let repo: InMemoryPosterTemplateRepository;

  beforeEach(() => {
    repo = new InMemoryPosterTemplateRepository();
  });

  it("makes the first uploaded template the default automatically", async () => {
    const first = await repo.create({ name: "January", imagePath: "/tmp/jan.png" });
    expect(first.isDefault).toBe(true);
    expect(await repo.getDefault()).toMatchObject({ id: first.id });
  });

  it("does not default subsequently uploaded templates", async () => {
    await repo.create({ name: "January", imagePath: "/tmp/jan.png" });
    const second = await repo.create({ name: "February", imagePath: "/tmp/feb.png" });
    expect(second.isDefault).toBe(false);
  });

  it("setDefault clears the flag from the previous default", async () => {
    const first = await repo.create({ name: "January", imagePath: "/tmp/jan.png" });
    const second = await repo.create({ name: "February", imagePath: "/tmp/feb.png" });

    await repo.setDefault(second.id);

    expect((await repo.findById(first.id))?.isDefault).toBe(false);
    expect((await repo.findById(second.id))?.isDefault).toBe(true);
    expect((await repo.getDefault())?.id).toBe(second.id);
  });

  it("throws PosterTemplateNotFoundError when setting a default for a nonexistent id", async () => {
    await expect(repo.setDefault("nonexistent-id")).rejects.toThrow(PosterTemplateNotFoundError);
  });

  it("returns null from getDefault when the library is empty", async () => {
    expect(await repo.getDefault()).toBeNull();
  });

  it("delete removes the template from list/findById", async () => {
    const template = await repo.create({ name: "January", imagePath: "/tmp/jan.png" });
    await repo.delete(template.id);

    expect(await repo.findById(template.id)).toBeNull();
    expect(await repo.list()).toEqual([]);
  });
});
