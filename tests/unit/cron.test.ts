import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EmailMessage } from "@/lib/email";
import { envSchema } from "@/lib/env";
import { checkCronRequest, runCronJob } from "@/server/cron";
import { expireOverdueReferrals, type ReferralDeps } from "@/server/referral";
import { createUser, db, resetDb } from "../support/db";

const SECRET = "s".repeat(40);
const request = (authorization?: string) =>
  new Request("http://localhost/api/cron/expire-referrals", {
    headers: authorization ? { authorization } : {},
  });

describe("checkCronRequest", () => {
  it("is switched off without a secret", () => {
    expect(checkCronRequest(request(`Bearer ${SECRET}`), undefined)).toBe("disabled");
  });

  it.each([
    ["no header", undefined],
    ["a wrong secret", `Bearer ${"x".repeat(40)}`],
    ["a prefix of the secret", `Bearer ${SECRET.slice(0, 20)}`],
    ["the secret without Bearer", SECRET],
    ["an empty bearer", "Bearer "],
  ])("refuses %s", (_label, header) => {
    expect(checkCronRequest(request(header), SECRET)).toBe("unauthorized");
  });

  it("accepts the right secret", () => {
    expect(checkCronRequest(request(`Bearer ${SECRET}`), SECRET)).toBe("ok");
  });
});

describe("runCronJob", () => {
  it("answers 404 when switched off and 401 for a bad secret, without running the job", async () => {
    const job = vi.fn(async () => ({ done: 1 }));
    const off = await runCronJob("test", request(`Bearer ${SECRET}`), undefined, job);
    expect(off.status).toBe(404);
    const bad = await runCronJob("test", request("Bearer nope"), SECRET, job);
    expect(bad.status).toBe(401);
    expect(job).not.toHaveBeenCalled();
  });

  it("runs the job and returns its result, never cached", async () => {
    const response = await runCronJob("test", request(`Bearer ${SECRET}`), SECRET, async () => ({
      done: 2,
    }));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ done: 2 });
  });
});

describe("CRON_SECRET", () => {
  const base = {
    DATABASE_URL: "postgresql://x",
    AUTH_SECRET: "a".repeat(32),
    APP_URL: "http://localhost:3000",
    EMAIL_TRANSPORT: "outbox",
    EMAIL_FROM: "Test <test@example.com>",
  };

  it("is optional, and empty means unset", () => {
    expect(envSchema.parse(base).CRON_SECRET).toBeUndefined();
    expect(envSchema.parse({ ...base, CRON_SECRET: "" }).CRON_SECRET).toBeUndefined();
  });

  it("must be at least 32 characters", () => {
    const result = envSchema.safeParse({ ...base, CRON_SECRET: "short" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["CRON_SECRET"]);
    expect(envSchema.parse({ ...base, CRON_SECRET: SECRET }).CRON_SECRET).toBe(SECRET);
  });
});

describe("the expire-referrals job", () => {
  beforeEach(resetDb);

  it("expires overdue requests and reports how many", async () => {
    const sent: EmailMessage[] = [];
    const deps: ReferralDeps = {
      db,
      sendEmail: async (m) => {
        sent.push(m);
      },
      appUrl: "http://localhost:3000",
      now: () => new Date(),
    };
    const student = await createUser({ role: "STUDENT" });
    const alumnus = await createUser({ role: "ALUMNI" });
    const resume = await db.resume.create({
      data: {
        userId: student.id,
        fileName: "cv.pdf",
        sizeBytes: 1,
        sha256: "x",
        storageKey: "resumes/cron-test.pdf",
      },
    });
    await db.referralRequest.create({
      data: {
        studentId: student.id,
        alumniId: alumnus.id,
        resumeId: resume.id,
        company: "Infosys",
        roleTitle: "Engineer",
        message: "An old request.",
        createdAt: new Date(Date.now() - 20 * 24 * 60 * 60 * 1000),
      },
    });

    const response = await runCronJob(
      "expire-referrals",
      request(`Bearer ${SECRET}`),
      SECRET,
      async () => ({
        expired: await expireOverdueReferrals(deps),
      }),
    );
    expect(await response.json()).toEqual({ expired: 1 });
    expect(sent.map((m) => m.to)).toEqual([student.email]);
  });
});
