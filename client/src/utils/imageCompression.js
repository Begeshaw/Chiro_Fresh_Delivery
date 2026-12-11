export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB

/**
 * Validates image MIME type and compresses large photos via Canvas before upload.
 * Keeps uploads fast on mobile connections while enforcing the 2 MB limit.
 */
export async function validateAndCompressImage(file) {
  if (!file) {
    throw new Error('No file selected');
  }

  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    throw new Error('Only JPG, PNG, or WebP images are allowed');
  }

  // Fallback for test environments without full Image/Canvas rendering
  if (typeof document === 'undefined' || typeof createImageBitmap === 'undefined') {
    if (file.size > MAX_IMAGE_BYTES) {
      throw new Error('Image must be 2 MB or smaller');
    }
    return file;
  }

  try {
    const bitmap = await createImageBitmap(file);
    const maxDimension = 1200;
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();

    const outputType = file.type === 'image/png' ? 'image/png' : 'image/webp';
    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, outputType, 0.82)
    );

    if (!blob) {
      if (file.size > MAX_IMAGE_BYTES) {
        throw new Error('Image must be 2 MB or smaller');
      }
      return file;
    }

    if (blob.size > MAX_IMAGE_BYTES) {
      throw new Error('Compressed image is still larger than 2 MB. Please choose a smaller photo.');
    }

    const ext = outputType === 'image/png' ? 'png' : 'webp';
    return new File([blob], `product.${ext}`, { type: outputType });
  } catch (err) {
    if (err.message?.includes('2 MB')) throw err;
    if (file.size > MAX_IMAGE_BYTES) {
      throw new Error('Image must be 2 MB or smaller');
    }
    return file;
  }
}
