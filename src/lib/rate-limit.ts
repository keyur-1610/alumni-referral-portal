import { db, type DbClient } from "@/lib/db";

export type RateLimitRule = { limit: number; windowSeconds: number };

export const RATE_LIMITS = {
  /** Login code emails per address. */
  loginCodeByEmail: { limit: 5, windowSeconds: 60 * 60 },
  /** Login code emails per IP address. */
  loginCodeByIp: { limit: 20, windowSeconds: 60 * 60 },
  /** Login code attempts per address (counts every attempt, including the right one). */
  loginCodeAttempts: { limit: 5, windowSeconds: 10 * 60 },
  /** College email verification codes per user. */
  collegeCodeByUser: { limit: 5, windowSeconds: 60 * 60 },
  /** Resume uploads per user. */
  resumeUploadByUser: { limit: 10, windowSeconds: 60 * 60 },
  /** New referral requests per student. */
  referralRequestByStudent: { limit: 5, windowSeconds: 24 * 60 * 60 },
} as const satisfies Record<string, RateLimitRule>;

export type RateLimitResult = { allowed: boolean; count: number; retryAfterSeconds: number };

/**
 * Counts one hit against `key` and says whether it is within the limit.
 * A single atomic upsert, so concurrent requests cannot slip past the limit.
 */
export async function consumeRateLimit(
  key: string,
  rule: RateLimitRule,
  client: DbClient = db,
): Promise<RateLimitResult> {
  const rows = await client.$queryRaw<{ count: number; retry_after: number }[]>`
    INSERT INTO rate_limits (key, count, window_start, updated_at)
    VALUES (${key}, 1, now(), now())
    ON CONFLICT (key) DO UPDATE SET
      count = CASE
        WHEN rate_limits.window_start <= now() - make_interval(secs => ${rule.windowSeconds}::int)
        THEN 1 ELSE rate_limits.count + 1 END,
      window_start = CASE
        WHEN rate_limits.window_start <= now() - make_interval(secs => ${rule.windowSeconds}::int)
        THEN now() ELSE rate_limits.window_start END,
      updated_at = now()
    RETURNING count,
      GREATEST(0, CEIL(EXTRACT(EPOCH FROM (
        window_start + make_interval(secs => ${rule.windowSeconds}::int) - now()
      ))))::int AS retry_after`;
  const row = rows[0];
  if (!row) throw new Error("Rate limit upsert returned no row");
  return {
    allowed: row.count <= rule.limit,
    count: row.count,
    retryAfterSeconds: row.retry_after,
  };
}

export async function resetRateLimit(key: string, client: DbClient = db): Promise<void> {
  await client.rateLimit.deleteMany({ where: { key } });
}

export function minutesUntil(seconds: number): number {
  return Math.max(1, Math.ceil(seconds / 60));
}
