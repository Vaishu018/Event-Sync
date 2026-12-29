import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { upscaleAndSharpenIfNeeded } from "../src/photoSharpen.js";

async function makePng(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 4, background: { r: 100, g: 150, b: 200, alpha: 1 } },
  })
    .png()
    .toBuffer();
}

describe("upscaleAndSharpenIfNeeded", () => {
  it("upscales an under-sized image up to the poster's photo-slot width", async () => {
    const small = await makePng(200, 300);
    const result = await upscaleAndSharpenIfNeeded(small);
    const meta = await sharp(result).metadata();
    expect(meta.width).toBe(950);
    expect(meta.height).toBe(1425);
  });

  it("leaves an already-wide-enough image unchanged", async () => {
    const large = await makePng(1200, 800);
    const result = await upscaleAndSharpenIfNeeded(large);
    expect(result).toBe(large);
  });

  it("returns the input unchanged when it can't be decoded", async () => {
    const buffer = Buffer.from("not an image");
    expect(await upscaleAndSharpenIfNeeded(buffer)).toBe(buffer);
  });
});
