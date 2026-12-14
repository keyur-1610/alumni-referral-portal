import { beforeEach, describe, expect, it } from "vitest";
import { consumeRateLimit, resetRateLimit } from "@/lib/rate-limit";
import { db, resetDb } from "../support/db";

const rule = { limit: 3, windowSeconds: 60 };

describe("rate limit", () => {
  beforeEach(resetDb);

  it("allows hits up to the limit, then blocks", async () => {
    const results = [];
    for (let i = 0; i < 5; i++) results.push(await consumeRateLimit("k", rule));
    expect(results.map((r) => r.allowed)).toEqual([true, true, true, false, false]);
    expect(results[4]?.retryAfterSeconds).toBeGreaterThan(0);
    expect(results[4]?.retryAfterSeconds).toBeLessThanOrEqual(60);
  });

  it("keeps keys separate", async () => {
    for (let i = 0; i < 3; i++) await consumeRateLimit("a", rule);
    expect((await consumeRateLimit("a", rule)).allowed).toBe(false);
    expect((await consumeRateLimit("b", rule)).allowed).toBe(true);
  });

  it("starts a new window once the old one has passed", async () => {
    for (let i = 0; i < 4; i++) await consumeRateLimit("k", rule);
    await db.$executeRaw`UPDATE rate_limits SET window_start = now() - interval '61 seconds' WHERE key = 'k'`;
    const result = await consumeRateLimit("k", rule);
    expect(result).toMatchObject({ allowed: true, count: 1 });
  });

  it("reset clears the counter", async () => {
    for (let i = 0; i < 4; i++) await consumeRateLimit("k", rule);
    await resetRateLimit("k");
    expect((await consumeRateLimit("k", rule)).allowed).toBe(true);
  });

  it("never lets concurrent hits past the limit", async () => {
    const results = await Promise.all(
      Array.from({ length: 30 }, () => consumeRateLimit("burst", { limit: 5, windowSeconds: 60 })),
    );
    expect(results.filter((r) => r.allowed)).toHaveLength(5);
  });
});
