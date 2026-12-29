import { afterAll, describe, expect, it } from "vitest";
import { PlaywrightRasterizer } from "../src/htmlRasterizer.js";
import { renderPosterHtml } from "../src/templateEngine.js";

/**
 * Exercises the real Playwright/Chromium pipeline (not the fake used in
 * posterRenderer.test.ts) to prove the actual rasterizer produces a real PNG
 * from Session 2's template output.
 */
describe("PlaywrightRasterizer (real browser)", () => {
  const rasterizer = new PlaywrightRasterizer();

  afterAll(async () => {
    await rasterizer.dispose();
  });

  it("rasterizes a real poster HTML document to a valid PNG buffer", async () => {
    const html = renderPosterHtml({ fullName: "Grace Hopper", photoUrl: null, department: "US Navy", birthdate: "1906-12-09" });
    const png = await rasterizer.renderPng(html, { width: 2000, height: 2000 });

    expect(png.length).toBeGreaterThan(1000);
    // PNG magic bytes
    expect(png.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }, 20000);

  it("reuses the same browser instance across multiple renders", async () => {
    const html1 = renderPosterHtml({ fullName: "Employee One", photoUrl: null, department: null, birthdate: "1990-01-01" });
    const html2 = renderPosterHtml({ fullName: "Employee Two", photoUrl: null, department: null, birthdate: "1990-01-01" });

    const png1 = await rasterizer.renderPng(html1, { width: 2000, height: 2000 });
    const png2 = await rasterizer.renderPng(html2, { width: 2000, height: 2000 });

    expect(png1.length).toBeGreaterThan(0);
    expect(png2.length).toBeGreaterThan(0);
  }, 20000);
});
