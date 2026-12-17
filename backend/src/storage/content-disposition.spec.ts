import { describe, expect, it } from "vitest";
import { attachmentDisposition } from "./content-disposition";

describe("attachmentDisposition", () => {
  it("keeps plain names", () => {
    expect(attachmentDisposition("talao.pdf")).toBe(`attachment; filename="talao.pdf"; filename*=UTF-8''talao.pdf`);
  });

  it("encodes accents and replaces them in the ASCII fallback", () => {
    expect(attachmentDisposition("análise.pdf")).toBe(
      `attachment; filename="an_lise.pdf"; filename*=UTF-8''an%C3%A1lise.pdf`,
    );
  });

  it("cannot break out of the header value", () => {
    const value = attachmentDisposition('a";\r\nSet-Cookie: x=1.pdf');
    expect(value).not.toMatch(/[\r\n]/);
    expect(value.startsWith('attachment; filename="a__')).toBe(true);
    expect(value).toContain("filename*=UTF-8''a%22%3B%0D%0ASet-Cookie%3A%20x%3D1.pdf");
  });
});
