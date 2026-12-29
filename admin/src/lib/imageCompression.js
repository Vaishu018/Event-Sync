/**
 * Resizes/compresses an uploaded image client-side to a JPEG Blob, longest
 * side <= maxDim. 1200px (not the old 360px) so the same upload still has
 * enough real detail for the poster's 840x1350 photo slot, not just the
 * dashboard's small thumbnails.
 */
export function compressImageFile(file, maxDim = 1200, quality = 0.88) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('That file is not an image.'));
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let { width, height } = img;
      if (width > height && width > maxDim) {
        height = Math.round((height / width) * maxDim);
        width = maxDim;
      } else if (height >= width && height > maxDim) {
        width = Math.round((width / height) * maxDim);
        height = maxDim;
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Could not process that image.'));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);

      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Could not process that image.'));
        },
        'image/jpeg',
        quality
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('That image could not be read. Try a different file.'));
    };

    img.src = objectUrl;
  });
}
