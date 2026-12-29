/**
 * Builds a `Content-Disposition: attachment` value with an ASCII fallback name and the full
 * UTF-8 name (RFC 6266 / RFC 8187), so the original name cannot break or inject header content.
 */
export function attachmentDisposition(filename: string): string {
  const fallback = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\;]/g, "_") || "download";
  const encoded = encodeURIComponent(filename).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}
