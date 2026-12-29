import { PNG } from "pngjs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const removeBackgroundMock = vi.fn();
vi.mock("@imgly/background-removal-node", () => ({
  removeBackground: (...args: unknown[]) => removeBackgroundMock(...args),
}));

const { removeBackgroundIfNeeded } = await import("../src/photoBackgroundRemoval.js");

function makeOpaquePng(width: number, height: number): Buffer {
  const png = new PNG({ width, height });
  for (let i = 0; i < png.data.length; i += 4) {
    png.data[i] = 10;
    png.data[i + 1] = 20;
    png.data[i + 2] = 30;
    png.data[i + 3] = 255;
  }
  return PNG.sync.write(png);
}

function makeCutoutPng(width: number, height: number): Buffer {
  const png = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const inside = x >= width / 4 && x <= (3 * width) / 4 && y >= height / 4 && y <= (3 * height) / 4;
      png.data[idx] = 200;
      png.data[idx + 1] = 150;
      png.data[idx + 2] = 100;
      png.data[idx + 3] = inside ? 255 : 0;
    }
  }
  return PNG.sync.write(png);
}

beforeEach(() => {
  removeBackgroundMock.mockReset();
});

describe("removeBackgroundIfNeeded", () => {
  it("skips segmentation for a PNG that already has real transparency", async () => {
    const buffer = makeCutoutPng(40, 40);
    const result = await removeBackgroundIfNeeded(buffer, "image/png");
    expect(result).toBeNull();
    expect(removeBackgroundMock).not.toHaveBeenCalled();
  });

  it("runs segmentation for an opaque PNG and returns the resulting buffer", async () => {
    const buffer = makeOpaquePng(40, 40);
    const fakeResultPng = makeCutoutPng(40, 40);
    removeBackgroundMock.mockResolvedValue({
      arrayBuffer: async () => fakeResultPng.buffer.slice(fakeResultPng.byteOffset, fakeResultPng.byteOffset + fakeResultPng.byteLength),
    });

    const result = await removeBackgroundIfNeeded(buffer, "image/png");
    const [calledWith, calledConfig] = removeBackgroundMock.mock.calls[0];
    // A raw Buffer carries no MIME type, so the real package can't tell what
    // format it's looking at ("Unsupported format: ") — it must be wrapped in
    // a Blob with the MIME type attached, not passed through as-is.
    expect(calledWith).toBeInstanceOf(Blob);
    expect((calledWith as Blob).type).toBe("image/png");
    expect(Buffer.from(await (calledWith as Blob).arrayBuffer())).toEqual(buffer);
    expect(calledConfig).toEqual(expect.objectContaining({ publicPath: expect.any(String) }));
    expect(result).toEqual(fakeResultPng);
  });

  it("runs segmentation for a JPEG upload", async () => {
    const buffer = Buffer.from("not a real jpeg, just exercising the call path");
    const fakeResultPng = makeCutoutPng(10, 10);
    removeBackgroundMock.mockResolvedValue({
      arrayBuffer: async () => fakeResultPng.buffer.slice(fakeResultPng.byteOffset, fakeResultPng.byteOffset + fakeResultPng.byteLength),
    });

    const result = await removeBackgroundIfNeeded(buffer, "image/jpeg");
    const [calledWith] = removeBackgroundMock.mock.calls[0];
    expect(calledWith).toBeInstanceOf(Blob);
    expect((calledWith as Blob).type).toBe("image/jpeg");
    expect(result).toEqual(fakeResultPng);
  });

  it("returns null instead of throwing when the model call fails", async () => {
    const buffer = makeOpaquePng(20, 20);
    removeBackgroundMock.mockRejectedValue(new Error("model blew up"));

    const result = await removeBackgroundIfNeeded(buffer, "image/png");
    expect(result).toBeNull();
  });
});
