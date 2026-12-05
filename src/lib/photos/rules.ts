export const ALLOWED_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];
export const MAX_PHOTO_BYTES = 30 * 1024 * 1024;

const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
};

export function photoStoragePath(visitId: string, photoId: string, contentType: string) {
  return `${visitId}/${photoId}.${EXT[contentType] ?? "bin"}`;
}

export function extensionFor(contentType: string) {
  return EXT[contentType] ?? "bin";
}

/** Browsers sometimes report "" for HEIC; infer from the file name. */
export function inferContentType(file: { type: string; name: string }): string {
  if (file.type) return file.type === "image/jpg" ? "image/jpeg" : file.type;
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (ext === "heic") return "image/heic";
  if (ext === "heif") return "image/heif";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  return "";
}
