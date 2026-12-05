const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.82;

/**
 * Resizes and compresses JPEG/PNG/WebP photos in the browser to save storage
 * while keeping images clear. Falls back to the original file if compression
 * is unsupported (e.g. HEIC) or does not reduce size.
 */
export async function compressPhoto(
  file: File,
  inferredType: string,
): Promise<{ blob: Blob; type: string; name: string; size: number }> {
  const original = {
    blob: file,
    type: inferredType,
    name: file.name || "photo.jpg",
    size: file.size,
  };
  if (typeof document === "undefined" || !["image/jpeg", "image/png", "image/webp"].includes(inferredType)) {
    return original;
  }

  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return original;
    ctx.drawImage(bitmap, 0, 0, width, height);

    const compressed = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY),
    );
    if (!compressed || compressed.size >= file.size) return original;

    const baseName = original.name.replace(/\.[^.]+$/, "");
    return {
      blob: compressed,
      type: "image/jpeg",
      name: `${baseName}.jpg`,
      size: compressed.size,
    };
  } catch {
    return original;
  } finally {
    bitmap?.close();
  }
}
