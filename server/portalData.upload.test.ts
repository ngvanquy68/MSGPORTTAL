import { describe, expect, it } from "vitest";
import { validateContentUpload } from "./portalData";

describe("validateContentUpload", () => {
  it("accepts supported files when the declared type matches their signature", () => {
    expect(validateContentUpload(Buffer.from("%PDF-1.7"), "application/pdf")).toMatchObject({
      mimeType: "application/pdf",
      extension: "pdf",
    });
    expect(validateContentUpload(
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      "image/png",
    )).toMatchObject({ mimeType: "image/png", extension: "png" });
  });

  it("rejects unsupported types and mismatched file signatures", () => {
    expect(() => validateContentUpload(Buffer.from("<svg/>"), "image/svg+xml")).toThrow(
      "Chỉ chấp nhận PDF hoặc ảnh JPG, PNG, GIF và WebP hợp lệ.",
    );
    expect(() => validateContentUpload(Buffer.from("%PDF-1.7"), "image/png")).toThrow(
      "Chỉ chấp nhận PDF hoặc ảnh JPG, PNG, GIF và WebP hợp lệ.",
    );
  });

  it("rejects files larger than 20 MB", () => {
    expect(() => validateContentUpload(Buffer.alloc(20 * 1024 * 1024 + 1), "application/pdf")).toThrow(
      "Kích thước tệp không được vượt quá 20 MB.",
    );
  });
});
