import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generateFallbackAvatar, resolvePhoto } from "../src/avatar.js";
import { UPLOADS_ROOT } from "../src/uploadsPath.js";

describe("generateFallbackAvatar", () => {
  it("produces a valid SVG data URI", () => {
    const uri = generateFallbackAvatar("Ada Lovelace");
    expect(uri).toMatch(/^data:image\/svg\+xml;base64,/);
    const svg = Buffer.from(uri.split(",")[1]!, "base64").toString("utf-8");
    expect(svg).toContain("<svg");
    expect(svg).toContain("AL"); // initials
  });

  it("is deterministic for the same name", () => {
    expect(generateFallbackAvatar("Grace Hopper")).toBe(generateFallbackAvatar("Grace Hopper"));
  });

  it("handles single-word names", () => {
    const uri = generateFallbackAvatar("Cher");
    const svg = Buffer.from(uri.split(",")[1]!, "base64").toString("utf-8");
    expect(svg).toContain("C");
  });

  it("escapes XML-sensitive characters safely", () => {
    expect(() => generateFallbackAvatar("<script>")).not.toThrow();
  });
});

describe("resolvePhoto", () => {
  it("returns the employee's own photo when present", () => {
    expect(resolvePhoto("Ada Lovelace", "https://example.com/ada.jpg")).toBe(
      "https://example.com/ada.jpg"
    );
  });

  it("falls back to a generated avatar when photo is missing", () => {
    expect(resolvePhoto("Ada Lovelace", null)).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(resolvePhoto("Ada Lovelace", undefined)).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(resolvePhoto("Ada Lovelace", "")).toMatch(/^data:image\/svg\+xml;base64,/);
  });

  describe("local /uploads/ photos", () => {
    // UPLOADS_ROOT is the real project uploads/ directory (shared with
    // whatever dev server may be running against this same checkout), not a
    // test-private sandbox — so cleanup here must remove only the exact file
    // this suite created, never the directory itself.
    const photosDir = join(UPLOADS_ROOT, "employee-photos");
    const testPhotoPath = join(photosDir, "test-photo.png");

    beforeAll(() => {
      mkdirSync(photosDir, { recursive: true });
      writeFileSync(testPhotoPath, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    });

    afterAll(() => {
      rmSync(testPhotoPath, { force: true });
    });

    it("inlines a local upload as a data URI instead of a relative path", () => {
      const result = resolvePhoto("Ada Lovelace", "/uploads/employee-photos/test-photo.png");
      expect(result).toMatch(/^data:image\/png;base64,/);
    });

    it("falls back to a generated avatar when the file doesn't exist on disk", () => {
      const result = resolvePhoto("Ada Lovelace", "/uploads/employee-photos/missing.png");
      expect(result).toMatch(/^data:image\/svg\+xml;base64,/);
    });

    it("rejects path-traversal attempts and falls back to a generated avatar", () => {
      const result = resolvePhoto("Ada Lovelace", "/uploads/../../etc/passwd");
      expect(result).toMatch(/^data:image\/svg\+xml;base64,/);
    });

    it("leaves external URLs untouched", () => {
      expect(resolvePhoto("Ada Lovelace", "https://example.com/ada.jpg")).toBe("https://example.com/ada.jpg");
    });
  });
});
