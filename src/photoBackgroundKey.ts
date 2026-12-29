import jpeg from "jpeg-js";
import { PNG } from "pngjs";

interface DecodedImage {
  width: number;
  height: number;
  data: Buffer | Uint8Array;
}

function decode(buffer: Buffer, mimetype: string): DecodedImage | null {
  try {
    if (mimetype === "image/png") {
      return PNG.sync.read(buffer);
    }
    if (mimetype === "image/jpeg" || mimetype === "image/jpg") {
      return jpeg.decode(buffer, { useTArray: true });
    }
  } catch {
    return null;
  }
  return null;
}

function colorAt(data: Buffer | Uint8Array, width: number, x: number, y: number): [number, number, number] {
  const i = (y * width + x) * 4;
  return [data[i]!, data[i + 1]!, data[i + 2]!];
}

function distance(a: [number, number, number], b: [number, number, number]): number {
  return Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
}

/**
 * Some background-removal tools export flattened JPEGs (no alpha support)
 * with the removed area filled solid black or white instead of a real
 * transparent PNG — the poster then shows that fill as an opaque rectangle
 * behind the cutout. Detects a near-uniform color across all four corners
 * and, if found, keys it out to real transparency (feathered, same approach
 * used for the master logo swap). Returns null when the corners aren't
 * uniform enough to be confident it's a synthetic fill rather than a real
 * photographed background (e.g. an ordinary indoor/studio photo), so normal
 * photos are left untouched.
 */
export function keyOutSolidBackground(buffer: Buffer, mimetype: string): Buffer | null {
  const decoded = decode(buffer, mimetype);
  if (!decoded) return null;
  const { width, height, data } = decoded;
  if (width < 8 || height < 8) return null;

  const inset = 2;
  const corners: [number, number, number][] = [
    colorAt(data, width, inset, inset),
    colorAt(data, width, width - 1 - inset, inset),
    colorAt(data, width, inset, height - 1 - inset),
    colorAt(data, width, width - 1 - inset, height - 1 - inset),
  ];

  const UNIFORMITY_TOLERANCE = 10;
  for (let i = 1; i < corners.length; i++) {
    if (distance(corners[0]!, corners[i]!) > UNIFORMITY_TOLERANCE) {
      return null; // corners disagree — looks like a real photographed background, leave it alone
    }
  }
  const bg = corners[0]!;

  const png = new PNG({ width, height });
  const LOW = 24;
  const HIGH = 60;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const srcIdx = (y * width + x) * 4;
      const dstIdx = srcIdx;
      const r = data[srcIdx]!;
      const g = data[srcIdx + 1]!;
      const b = data[srcIdx + 2]!;
      png.data[dstIdx] = r;
      png.data[dstIdx + 1] = g;
      png.data[dstIdx + 2] = b;

      const dist = distance([r, g, b], bg);
      let alpha = 255;
      if (dist < LOW) alpha = 0;
      else if (dist < HIGH) alpha = Math.round(((dist - LOW) / (HIGH - LOW)) * 255);
      png.data[dstIdx + 3] = alpha;
    }
  }

  return PNG.sync.write(png);
}
