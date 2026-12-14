import { describe, expect, it } from "vitest";
import { generateOtp, hashOtp, verifyOtp } from "@/lib/otp";

const SECRET = "a-secret-that-is-at-least-32-characters";

describe("otp", () => {
  it("generates 6-digit numeric codes, keeping leading zeros", () => {
    for (let i = 0; i < 500; i++) expect(generateOtp()).toMatch(/^\d{6}$/);
  });

  it("generates varied codes", () => {
    const codes = new Set(Array.from({ length: 200 }, generateOtp));
    expect(codes.size).toBeGreaterThan(190);
  });

  it("verifies the right code and rejects a wrong one", () => {
    const hash = hashOtp("123456", "ctx", SECRET);
    expect(hash).not.toContain("123456");
    expect(verifyOtp("123456", "ctx", hash, SECRET)).toBe(true);
    expect(verifyOtp("123457", "ctx", hash, SECRET)).toBe(false);
  });

  it("binds a code to its context and secret", () => {
    const hash = hashOtp("123456", "request-a", SECRET);
    expect(verifyOtp("123456", "request-b", hash, SECRET)).toBe(false);
    expect(verifyOtp("123456", "request-a", hash, `${SECRET}x`)).toBe(false);
  });

  it("rejects a malformed stored hash without throwing", () => {
    expect(verifyOtp("123456", "ctx", "abc", SECRET)).toBe(false);
  });
});
