export const ALLOWED_PRODUCT_IMAGES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_PRODUCT_IMAGE_BYTES = 2 * 1024 * 1024;
export const ALLOWED_VERIFICATION_DOCS = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
export const MAX_VERIFICATION_DOC_BYTES = 5 * 1024 * 1024;

export async function validateAndCompressProductImage(file) {
  if (!file) throw new Error('Please select an image');
  if (!ALLOWED_PRODUCT_IMAGES.includes(file.type)) {
    throw new Error('Only JPG, PNG, or WebP images are allowed');
  }

  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();

    const outputType = file.type === 'image/png' ? 'image/png' : 'image/webp';
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, outputType, 0.82));
    if (blob && blob.size <= MAX_PRODUCT_IMAGE_BYTES) {
      return new File([blob], `product.${outputType === 'image/png' ? 'png' : 'webp'}`, { type: outputType });
    }
  } catch {
    // Fall back to direct size check if canvas compression fails
  }

  if (file.size > MAX_PRODUCT_IMAGE_BYTES) {
    throw new Error('Image must be 2 MB or smaller');
  }
  return file;
}

export function validateVerificationFile(file) {
  if (!file) throw new Error('Please choose a verification document');
  if (!ALLOWED_VERIFICATION_DOCS.includes(file.type)) {
    throw new Error('Verification document must be JPG, PNG, WebP, or PDF');
  }
  if (file.size > MAX_VERIFICATION_DOC_BYTES) {
    throw new Error('Verification document must be 5 MB or smaller');
  }
  return file;
}
