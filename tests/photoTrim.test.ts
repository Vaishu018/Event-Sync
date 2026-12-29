import { PNG } from "pngjs";
import { describe, expect, it } from "vitest";
import { trimTransparentPadding } from "../src/photoTrim.js";

function makePng(width: number, height: number, paint: (x: number, y: number) => [number, number, number, number]): Buffer {
  const png = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = paint(x, y);
      const idx = (y * width + x) * 4;
      png.data[idx] = r;
      png.data[idx + 1] = g;
      png.data[idx + 2] = b;
      png.data[idx + 3] = a;
    }
  }
  return PNG.sync.write(png);
}

describe("trimTransparentPadding", () => {
  it("crops away fully-transparent margins around an opaque region", () => {
    // 100x100 canvas, opaque 20x30 block at (40,50)-(59,79), transparent elsewhere.
    const buffer = makePng(100, 100, (x, y) => {
      const inside = x >= 40 && x <= 59 && y >= 50 && y <= 79;
      return inside ? [255, 0, 0, 255] : [0, 0, 0, 0];
    });

    const trimmed = trimTransparentPadding(buffer);
    const png = PNG.sync.read(trimmed);

    expect(png.width).toBe(20);
    expect(png.height).toBe(30);
    // Every pixel in the cropped result should be the opaque red we painted.
    expect(png.data[0]).toBe(255);
    expect(png.data[3]).toBe(255);
  });

  it("returns the image unchanged when it is fully opaque (nothing to trim)", () => {
    const buffer = makePng(10, 10, () => [10, 20, 30, 255]);
    const trimmed = trimTransparentPadding(buffer);
    expect(trimmed).toBe(buffer);
  });

  it("returns the input unchanged when it is not a valid PNG", () => {
    const buffer = Buffer.from("not a png");
    expect(trimTransparentPadding(buffer)).toBe(buffer);
  });

  it("returns the original buffer when the image is fully transparent", () => {
    const buffer = makePng(10, 10, () => [0, 0, 0, 0]);
    expect(trimTransparentPadding(buffer)).toBe(buffer);
  });
});
