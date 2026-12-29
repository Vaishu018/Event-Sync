import { removeBackground } from "@imgly/background-removal-node";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import { PNG } from "pngjs";

// The package's own default publicPath is `path.resolve("node_modules/...")`
// evaluated once against whatever `process.cwd()` happens to be at that
// moment — wrong (and permanently cached) if the server is ever started from
// a directory other than the project root. Resolving it from this module's
// own location instead makes it independent of the process's working
// directory. (`require.resolve` rather than `import.meta.resolve`: the
// latter isn't implemented by the vite-node runner the test suite runs on.)
const require = createRequire(import.meta.url);
const PACKAGE_DIST_DIR = dirname(require.resolve("@imgly/background-removal-node"));
const PUBLIC_PATH = `file://${PACKAGE_DIST_DIR}/`;

// Sampling every Nth pixel's alpha is enough to tell "already a cutout" from
// "opaque photo" without decoding + scanning the full pixel grid on every
// upload.
const SAMPLE_STRIDE = 97;
const TRANSPARENT_ALPHA_THRESHOLD = 250;
const ALREADY_CUTOUT_FRACTION = 0.02;

/**
 * True when a PNG already has a meaningful amount of transparency — i.e. it's
 * already a background-removed cutout someone uploaded directly, not a plain
 * opaque photo. Re-running segmentation on an existing cutout only risks
 * degrading it, so those are left alone.
 */
function alreadyHasTransparency(buffer: Buffer): boolean {
  let png: PNG;
  try {
    png = PNG.sync.read(buffer);
  } catch {
    return false;
  }
  const { data } = png;
  let sampled = 0;
  let transparentish = 0;
  for (let i = 3; i < data.length; i += 4 * SAMPLE_STRIDE) {
    sampled++;
    if (data[i]! < TRANSPARENT_ALPHA_THRESHOLD) transparentish++;
  }
  return sampled > 0 && transparentish / sampled > ALREADY_CUTOUT_FRACTION;
}

/**
 * Runs real ML-based background removal (full person segmentation, bundled
 * model, no network calls) on an uploaded employee photo. Returns null —
 * meaning "use the photo as uploaded" — when removal doesn't apply (a PNG
 * that's already a cutout) or when the model call fails for any reason, so a
 * bad/corrupt photo or a model hiccup never blocks an employee photo upload.
 */
export async function removeBackgroundIfNeeded(buffer: Buffer, mimetype: string): Promise<Buffer | null> {
  if (mimetype === "image/png" && alreadyHasTransparency(buffer)) return null;

  try {
    // A raw Buffer carries no MIME type, and the library's Buffer/ArrayBuffer
    // handling wraps it in a type-less Blob — its decoder then reads an empty
    // `blob.type` and rejects it as an unsupported format. Wrapping it in a
    // Blob with the real MIME type ourselves is what lets decoding work.
    const input = new Blob([buffer], { type: mimetype });
    const blob = await removeBackground(input, { publicPath: PUBLIC_PATH });
    return Buffer.from(await blob.arrayBuffer());
  } catch (err) {
    console.error("Background removal failed; using the uploaded photo as-is:", err);
    return null;
  }
}
