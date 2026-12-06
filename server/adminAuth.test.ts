import { describe, expect, it } from "vitest";
import { hashAdminPassword, verifyAdminPassword } from "./adminAuth";

describe("admin password hashing", () => {
  it("verifies the correct password and rejects incorrect or absent hashes", async () => {
    const password = "StrongPassword_2026!";
    const hash = await hashAdminPassword(password);

    expect(hash).toMatch(/^scrypt\$1\$/);
    await expect(verifyAdminPassword(password, hash)).resolves.toBe(true);
    await expect(verifyAdminPassword("different-password", hash)).resolves.toBe(false);
    await expect(verifyAdminPassword(password, null)).resolves.toBe(false);
  });

  it("requires a sufficiently long password and uses a new salt per hash", async () => {
    await expect(hashAdminPassword("short")).rejects.toThrow("12");

    const password = "StrongPassword_2026!";
    await expect(hashAdminPassword(password)).resolves.not.toBe(await hashAdminPassword(password));
  });
});
