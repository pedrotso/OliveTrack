import { describe, expect, it } from "vitest";
import { FileValidationError, MAX_UPLOAD_BYTES, detectMediaType, validateUpload } from "./file-validation";

const pdf = (size = 64) => {
  const content = Buffer.alloc(size, 0x20);
  Buffer.from("%PDF-1.7\n").copy(content);
  return content;
};
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]);

const rejection = (content: Buffer) => {
  try {
    validateUpload(content);
  } catch (e) {
    expect(e).toBeInstanceOf(FileValidationError);
    return (e as FileValidationError).reason;
  }
  throw new Error("Expected the upload to be rejected.");
};

describe("file validation", () => {
  it("detects PDF, PNG and JPEG from the content", () => {
    expect(detectMediaType(pdf())).toBe("application/pdf");
    expect(detectMediaType(png)).toBe("image/png");
    expect(detectMediaType(jpeg)).toBe("image/jpeg");
  });

  it("rejects an executable renamed with a .pdf extension", () => {
    const windowsExecutable = Buffer.from("MZ\x90\x00\x03\x00\x00\x00", "latin1");
    expect(rejection(windowsExecutable)).toBe("unsupported_format");
  });

  it("rejects formats outside PDF, JPG/JPEG and PNG", () => {
    const gif = Buffer.from("GIF89a", "latin1");
    const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
    const text = Buffer.from("plain text");
    expect(rejection(gif)).toBe("unsupported_format");
    expect(rejection(zip)).toBe("unsupported_format");
    expect(rejection(text)).toBe("unsupported_format");
  });

  it("rejects a truncated signature", () => {
    expect(rejection(Buffer.from([0x89, 0x50, 0x4e]))).toBe("unsupported_format");
  });

  it("rejects an empty file", () => {
    expect(rejection(Buffer.alloc(0))).toBe("empty");
  });

  it("accepts exactly 10,000,000 bytes and rejects 10,000,001", () => {
    expect(MAX_UPLOAD_BYTES).toBe(10_000_000);
    expect(validateUpload(pdf(10_000_000))).toBe("application/pdf");
    expect(rejection(pdf(10_000_001))).toBe("too_large");
  });
});
