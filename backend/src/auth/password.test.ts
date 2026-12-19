import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./password.js";

describe("password hashing", () => {
  it("does not store the password itself", async () => {
    const stored = await hashPassword("correct horse battery");
    expect(stored).not.toContain("correct horse battery");
    expect(stored.startsWith("$argon2id$")).toBe(true);
  });

  it("gives different hashes for the same password (random salt)", async () => {
    const a = await hashPassword("same-password-123");
    const b = await hashPassword("same-password-123");
    expect(a).not.toBe(b);
  });

  it("accepts the right password and rejects a wrong one", async () => {
    const stored = await hashPassword("right-password-123");
    expect(await verifyPassword(stored, "right-password-123")).toBe(true);
    expect(await verifyPassword(stored, "wrong-password-123")).toBe(false);
  });

  it("treats a malformed stored hash as a failed login", async () => {
    expect(await verifyPassword("not-a-hash", "anything")).toBe(false);
  });
});
