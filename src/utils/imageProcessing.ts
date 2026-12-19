/**
 * Client-side image optimization helpers for multi-image product uploads.
 */

export async function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (/^https?:\/\//i.test(src)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load this image for editing.'));
    img.src = src;
  });
}

export function canvasToDataUrl(
  canvas: HTMLCanvasElement,
  quality = 0.84
): string {
  const webp = canvas.toDataURL('image/webp', quality);
  if (webp.startsWith('data:image/webp')) {
    return webp;
  }
  return canvas.toDataURL('image/jpeg', quality);
}

export async function canvasToImageFile(
  canvas: HTMLCanvasElement,
  fileNameBase = 'product-image',
  quality = 0.86
): Promise<{ dataUrl: string; file: File }> {
  const dataUrl = canvasToDataUrl(canvas, quality);
  const mime = dataUrl.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg';
  const ext = mime === 'image/webp' ? 'webp' : 'jpg';
  const blob: Blob = await new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('Could not export the edited image.'));
      },
      mime,
      quality
    );
  });
  const file = new File([blob], `${fileNameBase}.${ext}`, { type: mime });
  return { dataUrl, file };
}

/**
 * Downscales and compresses an uploaded image File into a crisp data URL
 * so multiple product photos fit safely inside localStorage in preview mode.
 */
export async function optimizeImageFileToDataUrl(
  file: File,
  maxDimension = 960,
  quality = 0.8
): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const { naturalWidth, naturalHeight } = img;
    const scale = Math.min(1, maxDimension / Math.max(naturalWidth, naturalHeight));
    const width = Math.max(1, Math.round(naturalWidth * scale));
    const height = Math.max(1, Math.round(naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Image processing is not supported in this browser.');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return canvasToDataUrl(canvas, quality);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
