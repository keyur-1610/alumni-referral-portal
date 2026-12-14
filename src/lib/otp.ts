import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

export const OTP_LENGTH = 6;
export const OTP_TTL_SECONDS = 10 * 60;
export const OTP_MAX_ATTEMPTS = 5;

/** Cryptographically random 6-digit code, e.g. "048213". */
export function generateOtp(): string {
  return randomInt(0, 10 ** OTP_LENGTH)
    .toString()
    .padStart(OTP_LENGTH, "0");
}

/**
 * Keyed hash of a code. `context` binds the code to one purpose and record,
 * so a hash can never be replayed elsewhere.
 */
export function hashOtp(code: string, context: string, secret: string): string {
  return createHmac("sha256", secret).update(`${context}:${code}`).digest("hex");
}

/** Constant-time comparison of a submitted code against a stored hash. */
export function verifyOtp(code: string, context: string, storedHash: string, secret: string) {
  const expected = Buffer.from(storedHash, "hex");
  const actual = Buffer.from(hashOtp(code, context, secret), "hex");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
