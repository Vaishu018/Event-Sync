import jpeg from "jpeg-js";
import { PNG } from "pngjs";
import { describe, expect, it } from "vitest";
import { keyOutSolidBackground } from "../src/photoBackgroundKey.js";

function makeJpeg(width: number, height: number, paint: (x: number, y: number) => [number, number, number]): Buffer {
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = paint(x, y);
      const idx = (y * width + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  return jpeg.encode({ width, height, data }, 100).data as unknown as Buffer;
}

describe("keyOutSolidBackground", () => {
  it("keys out a uniform black fill (flattened JPEG export) into transparency", () => {
    const buffer = makeJpeg(60, 60, (x, y) => {
      const inside = x >= 20 && x <= 39 && y >= 20 && y <= 39;
      return inside ? [200, 120, 60] : [0, 0, 0];
    });

    const result = keyOutSolidBackground(buffer, "image/jpeg");
    expect(result).not.toBeNull();

    const png = PNG.sync.read(result!);
    // A corner (background) pixel should now be fully transparent.
    const cornerIdx = (2 * png.width + 2) * 4;
    expect(png.data[cornerIdx + 3]).toBe(0);
    // A subject pixel (well inside the painted rectangle) should stay opaque.
    const centerIdx = (30 * png.width + 30) * 4;
    expect(png.data[centerIdx + 3]).toBe(255);
  });

  it("returns null for a photo whose corners are not uniform (a real photographed scene)", () => {
    const buffer = makeJpeg(60, 60, (x, y) => [x * 4, y * 4, 128]);
    expect(keyOutSolidBackground(buffer, "image/jpeg")).toBeNull();
  });

  it("returns null for input it can't decode", () => {
    expect(keyOutSolidBackground(Buffer.from("not an image"), "image/jpeg")).toBeNull();
  });

  it("returns null for an unsupported mimetype", () => {
    const buffer = makeJpeg(20, 20, () => [10, 10, 10]);
    expect(keyOutSolidBackground(buffer, "image/gif")).toBeNull();
  });
});
