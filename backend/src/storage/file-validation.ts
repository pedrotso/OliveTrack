/** BR-044 / SEC-05(c): at most 10 MB, counted as 10,000,000 bytes (not MiB). */
export const MAX_UPLOAD_BYTES = 10_000_000;

export const ACCEPTED_MEDIA_TYPES = ["application/pdf", "image/png", "image/jpeg"] as const;
export type AcceptedMediaType = (typeof ACCEPTED_MEDIA_TYPES)[number];

export type FileRejectionReason = "empty" | "too_large" | "unsupported_format";

export class FileValidationError extends Error {
  constructor(readonly reason: FileRejectionReason, message: string) {
    super(message);
    this.name = "FileValidationError";
  }
}

const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG = [0xff, 0xd8, 0xff];

const startsWith = (bytes: Uint8Array, signature: number[]) =>
  bytes.length >= signature.length && signature.every((byte, i) => bytes[i] === byte);

/**
 * Detects the format from the file content (magic bytes), never from the extension or the
 * client-declared MIME type. Returns null for any unsupported format.
 */
export function detectMediaType(bytes: Uint8Array): AcceptedMediaType | null {
  if (startsWith(bytes, PDF)) return "application/pdf";
  if (startsWith(bytes, PNG)) return "image/png";
  if (startsWith(bytes, JPEG)) return "image/jpeg";
  return null;
}

/** Validates size and format on the server. Throws FileValidationError on rejection. */
export function validateUpload(content: Uint8Array): AcceptedMediaType {
  if (content.length === 0) {
    throw new FileValidationError("empty", "The file is empty.");
  }
  if (content.length > MAX_UPLOAD_BYTES) {
    throw new FileValidationError("too_large", `The file exceeds ${MAX_UPLOAD_BYTES} bytes.`);
  }
  const mediaType = detectMediaType(content);
  if (!mediaType) {
    throw new FileValidationError("unsupported_format", "Only PDF, JPG/JPEG and PNG files are accepted.");
  }
  return mediaType;
}
