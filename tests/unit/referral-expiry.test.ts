import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { EmailMessage } from "@/lib/email";
import { createLocalStorage } from "@/lib/storage";
import { EXPIRE_AFTER_DAYS } from "@/lib/validation/referral";
import type { CurrentUser } from "@/server/authz";
import {
  countRequests,
  createReferralRequest,
  expireOverdueReferrals,
  getRequestFormContext,
  listReceivedRequests,
  listReferralsForAdmin,
  listSentRequests,
  MAX_OPEN_REQUESTS,
  type ReferralDeps,
  referralStats,
  respondToReferralRequest,
} from "@/server/referral";
import { getResumeForDownload, type ResumeDeps, uploadResume } from "@/server/resume";
import { createUser, db, resetDb } from "../support/db";

const DAY = 24 * 60 * 60 * 1000;
let sent: EmailMessage[];
let deps: ReferralDeps;
let root: string;
let resumeDeps: ResumeDeps;

beforeEach(async () => {
  await resetDb();
  sent = [];
  deps = {
    db,
    sendEmail: async (message) => {
      sent.push(message);
    },
    appUrl: "http://localhost:3000",
    now: () => new Date(),
  };
  root = await mkdtemp(path.join(tmpdir(), "expiry-"));
  resumeDeps = { db, storage: createLocalStorage(root), now: () => new Date() };
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

let enrollment = 3000000000000;

async function student(): Promise<CurrentUser> {
  const user = await createUser({ role: "STUDENT" });
  await db.user.update({ where: { id: user.id }, data: { name: "Aarav Shah" } });
  await db.studentProfile.create({
    data: { userId: user.id, branch: "Information Technology", gradYear: 2027, skills: [] },
  });
  const file = new File(["%PDF-1.7\n% test\n"], "cv.pdf", { type: "application/pdf" });
  expect((await uploadResume(user, file, resumeDeps)).ok).toBe(true);
  return user;
}

async function alumnus(): Promise<CurrentUser> {
  const user = await createUser({ role: "ALUMNI" });
  await db.user.update({ where: { id: user.id }, data: { name: "Priya Iyer" } });
  enrollment += 1;
  await db.verificationRequest.create({
    data: {
      userId: user.id,
      collegeEmail: `${enrollment}@paruluniversity.ac.in`,
      status: "APPROVED",
    },
  });
  await db.alumniProfile.create({
    data: {
      userId: user.id,
      branch: "Information Technology",
      gradYear: 2020,
      company: "Infosys",
      jobTitle: "Engineer",
    },
  });
  return user;
}

/** Sends a request, then back-dates it by `ageDays`. */
async function send(from: CurrentUser, to: CurrentUser, ageDays: number): Promise<string> {
  const result = await createReferralRequest(
    from,
    {
      alumniId: to.id,
      roleTitle: "Software Engineer Intern",
      message: "I have built two full-stack projects with React and SQL and would love to apply.",
    },
    deps,
  );
  if (!result.ok) throw new Error(result.error);
  await db.referralRequest.update({
    where: { id: result.data.id },
    data: { createdAt: new Date(Date.now() - ageDays * DAY) },
  });
  sent = [];
  return result.data.id;
}

const statusOf = async (id: string) =>
  (await db.referralRequest.findUniqueOrThrow({ where: { id } })).status;

describe("expireOverdueReferrals", () => {
  it(`expires requests waiting more than ${EXPIRE_AFTER_DAYS} days and emails the student`, async () => {
    const s = await student();
    const fresh = await send(s, await alumnus(), EXPIRE_AFTER_DAYS - 1);
    const overdue = await send(s, await alumnus(), EXPIRE_AFTER_DAYS + 0.01);

    expect(await expireOverdueReferrals(deps)).toBe(1);
    expect(await statusOf(fresh)).toBe("PENDING");
    const row = await db.referralRequest.findUniqueOrThrow({ where: { id: overdue } });
    expect(row.status).toBe("EXPIRED");
    expect(row.closedAt).not.toBeNull();

    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toBe(s.email);
    expect(sent[0]?.subject).toBe("Your referral request to Priya Iyer expired");
    expect(sent[0]?.text).toContain(`within ${EXPIRE_AFTER_DAYS} days`);
  });

  it("never expires accepted requests", async () => {
    const s = await student();
    const a = await alumnus();
    const id = await send(s, a, 1);
    await respondToReferralRequest(a, { requestId: id, action: "ACCEPT" }, deps);
    await db.referralRequest.update({
      where: { id },
      data: { createdAt: new Date(Date.now() - 60 * DAY) },
    });
    expect(await expireOverdueReferrals(deps)).toBe(0);
    expect(await statusOf(id)).toBe("ACCEPTED");
  });

  it("expires each request once, even when called at the same moment", async () => {
    const s = await student();
    await send(s, await alumnus(), 30);
    const counts = await Promise.all([1, 2, 3].map(() => expireOverdueReferrals(deps)));
    expect(counts.reduce((a, b) => a + b, 0)).toBe(1);
    expect(sent).toHaveLength(1);
    expect(await expireOverdueReferrals(deps)).toBe(0);
    expect(sent).toHaveLength(1);
  });

  it("does not email students whose accounts were deleted", async () => {
    const s = await student();
    await send(s, await alumnus(), 30);
    await db.user.update({ where: { id: s.id }, data: { deletedAt: new Date() } });
    expect(await expireOverdueReferrals(deps)).toBe(1);
    expect(sent).toEqual([]);
  });
});

describe("after a request expires", () => {
  it("runs on its own when the app reads requests", async () => {
    const s = await student();
    const a = await alumnus();
    const id = await send(s, a, 20);
    // No explicit call: the student's list expires it first.
    const [mine] = await listSentRequests(s);
    expect(mine).toMatchObject({ id, status: "EXPIRED", alumnus: { id: a.id } });
    expect((await countRequests(s)).EXPIRED).toBe(1);
  });

  it("leaves the alumnus's inbox and stops sharing the resume", async () => {
    const s = await student();
    const a = await alumnus();
    const id = await send(s, a, 20);
    const { resumeId } = await db.referralRequest.findUniqueOrThrow({ where: { id } });
    expect(await listReceivedRequests(a)).toEqual([]);
    expect(await getResumeForDownload(a, resumeId, resumeDeps)).toBeNull();
    expect(await getResumeForDownload(s, resumeId, resumeDeps)).not.toBeNull();
  });

  it("cannot be accepted late", async () => {
    const s = await student();
    const a = await alumnus();
    const id = await send(s, a, 20);
    const result = await respondToReferralRequest(a, { requestId: id, action: "ACCEPT" }, deps);
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining("expired") });
    expect(await statusOf(id)).toBe("EXPIRED");
  });

  it("lets the student ask the same alumnus again, and frees an open slot", async () => {
    const s = await student();
    const a = await alumnus();
    await send(s, a, 20);
    const again = await createReferralRequest(
      s,
      {
        alumniId: a.id,
        roleTitle: "Backend Intern",
        message: "Asking again: I have since shipped a payments API in Node and Postgres.",
      },
      deps,
    );
    expect(again.ok).toBe(true);

    // Fill up to the open limit with overdue requests: they expire, so the form is not blocked.
    // Inserted directly, since the daily limit allows only 5 new requests through the service.
    const resume = await db.resume.findFirstOrThrow({ where: { userId: s.id, replacedAt: null } });
    for (let i = 0; i < MAX_OPEN_REQUESTS; i++) {
      await db.referralRequest.create({
        data: {
          studentId: s.id,
          alumniId: (await alumnus()).id,
          resumeId: resume.id,
          company: "Infosys",
          roleTitle: "Engineer",
          message: "An old request that nobody answered.",
          createdAt: new Date(Date.now() - 20 * DAY),
        },
      });
    }
    const context = await getRequestFormContext(s, (await alumnus()).id);
    expect(context).toMatchObject({ ok: true, blocker: null });
  });

  it("shows up for admins as Expired", async () => {
    const admin = await createUser({ role: "ADMIN" });
    const s = await student();
    const id = await send(s, await alumnus(), 20);
    await send(s, await alumnus(), 2);
    const page = await listReferralsForAdmin(admin, {
      status: "EXPIRED",
      stale: false,
      page: 1,
      company: undefined,
      person: undefined,
    });
    expect(page.entries.map((e) => e.id)).toEqual([id]);
    expect((await referralStats(admin)).byStatus).toMatchObject({ EXPIRED: 1, PENDING: 1 });
  });
});
