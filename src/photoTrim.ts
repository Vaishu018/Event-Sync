import { PNG } from "pngjs";

/**
 * Crops away fully-transparent padding around a background-removed employee
 * cutout, so it scales up to fill its slot on the poster instead of floating
 * small inside empty margins. No-op for images with no transparent border
 * (e.g. plain opaque photos) since their bounding box is the full image.
 */
export function trimTransparentPadding(buffer: Buffer): Buffer {
  let png: PNG;
  try {
    png = PNG.sync.read(buffer);
  } catch {
    return buffer;
  }

  const { width, height, data } = png;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const alpha = data[(y * width + x) * 4 + 3];
      if (alpha !== undefined && alpha > 0) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < 0 || maxY < 0) {
    return buffer;
  }
  if (minX === 0 && minY === 0 && maxX === width - 1 && maxY === height - 1) {
    return buffer;
  }

  const cropWidth = maxX - minX + 1;
  const cropHeight = maxY - minY + 1;
  const cropped = new PNG({ width: cropWidth, height: cropHeight });
  PNG.bitblt(png, cropped, minX, minY, cropWidth, cropHeight, 0, 0);

  return PNG.sync.write(cropped);
}
