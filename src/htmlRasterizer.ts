import { Browser, chromium } from "playwright";
import sharp from "sharp";

// Render at 2x and downsample with a sharper kernel than Chromium's own CSS
// image scaling would produce -- noticeably crisper photos/text in the final
// poster, at the cost of one extra resize pass.
const SUPERSAMPLE_FACTOR = 2;

export interface RasterizeOptions {
  width: number;
  height: number;
}

export interface HtmlRasterizer {
  renderPng(html: string, options: RasterizeOptions): Promise<Buffer>;
  dispose(): Promise<void>;
}

/**
 * Rasterizes HTML to PNG using a single headless Chromium instance, reused
 * across calls (one `browser.newPage()` per render, not one browser launch
 * per render) since this runs as part of a multi-employee batch.
 */
export class PlaywrightRasterizer implements HtmlRasterizer {
  private browserPromise: Promise<Browser> | null = null;

  private getBrowser(): Promise<Browser> {
    if (!this.browserPromise) {
      this.browserPromise = chromium.launch();
    }
    return this.browserPromise;
  }

  async renderPng(html: string, options: RasterizeOptions): Promise<Buffer> {
    const browser = await this.getBrowser();
    const page = await browser.newPage({
      viewport: { width: options.width, height: options.height },
      deviceScaleFactor: SUPERSAMPLE_FACTOR,
    });
    try {
      await page.setContent(html, { waitUntil: "load" });
      const raw = await page.screenshot({ type: "png" });
      return await sharp(raw).resize(options.width, options.height, { kernel: "lanczos3" }).png().toBuffer();
    } finally {
      await page.close();
    }
  }

  async dispose(): Promise<void> {
    if (this.browserPromise) {
      const browser = await this.browserPromise;
      await browser.close();
      this.browserPromise = null;
    }
  }
}
