import sharp from "sharp";

/** The poster's photo slot (`.photo-frame` in templates/poster.html) is this wide — anything narrower gets upscaled to fill it without stretching past its own resolution. */
const TARGET_MIN_WIDTH = 950;

/**
 * Low-resolution employee photos get stretched to fill the poster's photo
 * slot, and plain browser upscaling (bilinear/bicubic) blurs noticeably past
 * ~2x. Upscaling here with a sharper kernel and applying an unsharp mask
 * counteracts most of that softness. Returns the input unchanged if it's
 * already wide enough or its dimensions can't be read.
 */
export async function upscaleAndSharpenIfNeeded(buffer: Buffer): Promise<Buffer> {
  let width: number | undefined;
  try {
    const meta = await sharp(buffer).metadata();
    width = meta.width;
  } catch {
    return buffer;
  }
  if (!width || width >= TARGET_MIN_WIDTH) return buffer;

  const scale = TARGET_MIN_WIDTH / width;
  try {
    return await sharp(buffer)
      .resize(Math.round(width * scale), undefined, { kernel: sharp.kernel.lanczos3 })
      .sharpen({ sigma: 1.2, m1: 1.0, m2: 2.0 })
      .png()
      .toBuffer();
  } catch {
    return buffer;
  }
}
