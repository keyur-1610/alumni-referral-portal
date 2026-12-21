import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { EmailMessage } from "@/lib/email";
import { createLocalStorage } from "@/lib/storage";
import { AuthzError, type CurrentUser } from "@/server/authz";
import {
  countRequests,
  createReferralRequest,
  getRequestFormContext,
  listReceivedRequests,
  listSentRequests,
  MAX_OPEN_REQUESTS,
  type ReferralDeps,
  respondToReferralRequest,
  withdrawReferralRequest,
} from "@/server/referral";
import { deleteResume, getResumeForDownload, type ResumeDeps, uploadResume } from "@/server/resume";
import { createUser, db, resetDb } from "../support/db";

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
  root = await mkdtemp(path.join(tmpdir(), "referrals-"));
  resumeDeps = { db, storage: createLocalStorage(root), now: () => new Date() };
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

let enrollment = 1000000000000;

async function student(options: { profile?: boolean; resume?: boolean } = {}) {
  const user = await createUser({ role: "STUDENT" });
  await db.user.update({ where: { id: user.id }, data: { name: "Aarav Shah" } });
  if (options.profile !== false) {
    await db.studentProfile.create({
      data: { userId: user.id, branch: "Information Technology", gradYear: 2027, skills: ["SQL"] },
    });
  }
  if (options.resume !== false) {
    const file = new File(["%PDF-1.7\n% test\n"], "cv.pdf", { type: "application/pdf" });
    expect((await uploadResume(user, file, resumeDeps)).ok).toBe(true);
  }
  return user;
}

async function alumnus(
  options: { approved?: boolean; open?: boolean; profile?: boolean } = {},
): Promise<CurrentUser> {
  const user = await createUser({ role: "ALUMNI" });
  await db.user.update({ where: { id: user.id }, data: { name: "Priya Iyer" } });
  enrollment += 1;
  await db.verificationRequest.create({
    data: {
      userId: user.id,
      collegeEmail: `${enrollment}@paruluniversity.ac.in`,
      status: options.approved === false ? "PENDING_REVIEW" : "APPROVED",
    },
  });
  if (options.profile !== false) {
    await db.alumniProfile.create({
      data: {
        userId: user.id,
        branch: "Information Technology",
        gradYear: 2020,
        company: "Infosys",
        jobTitle: "Engineer",
        openToReferrals: options.open !== false,
      },
    });
  }
  return user;
}

const input = (alumniId: string, overrides: Record<string, unknown> = {}) => ({
  alumniId,
  roleTitle: "Software Engineer Intern",
  jobUrl: "careers.example.com/jobs/42",
  message: "I have built two full-stack projects with React and SQL and would love to apply.",
  ...overrides,
});

async function send(from: CurrentUser, to: CurrentUser) {
  const result = await createReferralRequest(from, input(to.id), deps);
  if (!result.ok) throw new Error(result.error);
  return result.data.id;
}

describe("createReferralRequest", () => {
  it("creates a pending request with the current resume and emails the alumnus", async () => {
    const s = await student();
    const a = await alumnus();
    const id = await send(s, a);
    const row = await db.referralRequest.findUniqueOrThrow({ where: { id } });
    const resume = await db.resume.findFirstOrThrow({ where: { userId: s.id } });
    expect(row).toMatchObject({
      studentId: s.id,
      alumniId: a.id,
      resumeId: resume.id,
      company: "Infosys",
      status: "PENDING",
      jobUrl: "https://careers.example.com/jobs/42",
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toBe(a.email);
    expect(sent[0]?.subject).toContain("Aarav Shah");
  });

  it("escapes the student's message in the email HTML", async () => {
    const s = await student();
    const a = await alumnus();
    await createReferralRequest(
      s,
      input(a.id, { message: "<script>alert(1)</script> I would really like this role please." }),
      deps,
    );
    expect(sent[0]?.html).not.toContain("<script>");
    expect(sent[0]?.html).toContain("&lt;script&gt;");
  });

  it("validates fields", async () => {
    const s = await student();
    const a = await alumnus();
    const result = await createReferralRequest(
      s,
      input(a.id, { roleTitle: "", message: "too short", jobUrl: "javascript:alert(1)" }),
      deps,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(Object.keys(result.fieldErrors ?? {}).sort()).toEqual([
        "jobUrl",
        "message",
        "roleTitle",
      ]);
    }
  });

  it("needs a profile and a resume", async () => {
    const a = await alumnus();
    const noProfile = await student({ profile: false });
    const noResume = await student({ resume: false });
    expect(await createReferralRequest(noProfile, input(a.id), deps)).toMatchObject({ ok: false });
    expect(await createReferralRequest(noResume, input(a.id), deps)).toMatchObject({ ok: false });
    expect(await db.referralRequest.count()).toBe(0);
  });

  it("refuses alumni who are unverified, not open, without a profile, or deleted", async () => {
    const s = await student();
    const targets = [
      await alumnus({ approved: false }),
      await alumnus({ open: false }),
      await alumnus({ profile: false }),
    ];
    const deleted = await alumnus();
    await db.user.update({ where: { id: deleted.id }, data: { deletedAt: new Date() } });
    targets.push(deleted);
    targets.push(await student()); // a student is not a referrer
    for (const target of targets) {
      expect((await createReferralRequest(s, input(target.id), deps)).ok).toBe(false);
    }
    expect(await db.referralRequest.count()).toBe(0);
    expect(sent).toHaveLength(0);
  });

  it("allows one open request per alumnus, and a new one after the old one closes", async () => {
    const s = await student();
    const a = await alumnus();
    const first = await send(s, a);
    expect((await createReferralRequest(s, input(a.id), deps)).ok).toBe(false);
    expect((await withdrawReferralRequest(s, first, deps)).ok).toBe(true);
    expect((await createReferralRequest(s, input(a.id), deps)).ok).toBe(true);
  });

  it("lets only one of two simultaneous requests through", async () => {
    const s = await student();
    const a = await alumnus();
    const results = await Promise.all([
      createReferralRequest(s, input(a.id), deps),
      createReferralRequest(s, input(a.id), deps),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await db.referralRequest.count()).toBe(1);
  });

  it(`limits a student to ${MAX_OPEN_REQUESTS} open requests`, async () => {
    const s = await student();
    for (let i = 0; i < MAX_OPEN_REQUESTS; i += 1) {
      // Bypass the daily limit to reach the open-request cap.
      await db.rateLimit.deleteMany();
      await send(s, await alumnus());
    }
    await db.rateLimit.deleteMany();
    const result = await createReferralRequest(s, input((await alumnus()).id), deps);
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.error).toContain(`${MAX_OPEN_REQUESTS} open requests`);
  });

  it("limits a student to 5 new requests a day", async () => {
    const s = await student();
    for (let i = 0; i < 5; i += 1) await send(s, await alumnus());
    const result = await createReferralRequest(s, input((await alumnus()).id), deps);
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.error).toContain("5 requests a day");
  });

  it("does not count invalid submissions against the daily limit", async () => {
    const s = await student();
    const a = await alumnus();
    for (let i = 0; i < 6; i += 1) {
      await createReferralRequest(s, input(a.id, { message: "short" }), deps);
    }
    expect((await createReferralRequest(s, input(a.id), deps)).ok).toBe(true);
  });

  it("is only for students", async () => {
    const a = await alumnus();
    const other = await alumnus();
    await expect(createReferralRequest(a, input(other.id), deps)).rejects.toThrow(AuthzError);
    await expect(createReferralRequest(null, input(other.id), deps)).rejects.toThrow(AuthzError);
  });

  it("still saves the request when the email fails", async () => {
    const s = await student();
    const a = await alumnus();
    const failing = {
      ...deps,
      sendEmail: async () => {
        throw new Error("smtp down");
      },
    };
    const original = console.error;
    console.error = () => {};
    try {
      expect((await createReferralRequest(s, input(a.id), failing)).ok).toBe(true);
    } finally {
      console.error = original;
    }
    expect(await db.referralRequest.count()).toBe(1);
  });
});

describe("respondToReferralRequest", () => {
  it("moves PENDING → ACCEPTED → REFERRED and emails the student each time", async () => {
    const s = await student();
    const a = await alumnus();
    const id = await send(s, a);
    sent = [];

    const accepted = await respondToReferralRequest(
      a,
      { requestId: id, action: "ACCEPT", note: "Send me the job ID." },
      deps,
    );
    expect(accepted).toEqual({ ok: true, data: { status: "ACCEPTED" } });
    let row = await db.referralRequest.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ status: "ACCEPTED", responseNote: "Send me the job ID." });
    expect(row.respondedAt).not.toBeNull();
    expect(row.closedAt).toBeNull();

    const referred = await respondToReferralRequest(
      a,
      { requestId: id, action: "MARK_REFERRED" },
      deps,
    );
    expect(referred.ok).toBe(true);
    row = await db.referralRequest.findUniqueOrThrow({ where: { id } });
    // A later action without a note keeps the earlier note.
    expect(row).toMatchObject({ status: "REFERRED", responseNote: "Send me the job ID." });
    expect(row.closedAt).not.toBeNull();

    expect(sent.map((m) => [m.to, m.subject])).toEqual([
      [s.email, "Priya Iyer accepted your referral request"],
      [s.email, "Priya Iyer referred you"],
    ]);
  });

  it("can decline a pending request", async () => {
    const s = await student();
    const a = await alumnus();
    const id = await send(s, a);
    const result = await respondToReferralRequest(a, { requestId: id, action: "DECLINE" }, deps);
    expect(result).toEqual({ ok: true, data: { status: "DECLINED" } });
  });

  it("rejects changes that skip or reverse a step", async () => {
    const s = await student();
    const a = await alumnus();
    const id = await send(s, a);
    // Cannot mark referred before accepting.
    expect(
      (await respondToReferralRequest(a, { requestId: id, action: "MARK_REFERRED" }, deps)).ok,
    ).toBe(false);
    await respondToReferralRequest(a, { requestId: id, action: "DECLINE" }, deps);
    // A declined request is closed.
    for (const action of ["ACCEPT", "DECLINE", "MARK_REFERRED"]) {
      expect((await respondToReferralRequest(a, { requestId: id, action }, deps)).ok).toBe(false);
    }
  });

  it("cannot answer a withdrawn request", async () => {
    const s = await student();
    const a = await alumnus();
    const id = await send(s, a);
    await withdrawReferralRequest(s, id, deps);
    expect((await respondToReferralRequest(a, { requestId: id, action: "ACCEPT" }, deps)).ok).toBe(
      false,
    );
  });

  it("applies a double click only once", async () => {
    const s = await student();
    const a = await alumnus();
    const id = await send(s, a);
    sent = [];
    const results = await Promise.all([
      respondToReferralRequest(a, { requestId: id, action: "ACCEPT" }, deps),
      respondToReferralRequest(a, { requestId: id, action: "ACCEPT" }, deps),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(sent).toHaveLength(1);
  });

  it("only lets the alumnus the request was sent to answer it", async () => {
    const s = await student();
    const a = await alumnus();
    const other = await alumnus();
    const id = await send(s, a);
    expect(
      (await respondToReferralRequest(other, { requestId: id, action: "ACCEPT" }, deps)).ok,
    ).toBe(false);
    await expect(
      respondToReferralRequest(s, { requestId: id, action: "ACCEPT" }, deps),
    ).rejects.toThrow(AuthzError);
  });

  it("validates the action and note length", async () => {
    const s = await student();
    const a = await alumnus();
    const id = await send(s, a);
    expect((await respondToReferralRequest(a, { requestId: id, action: "DELETE" }, deps)).ok).toBe(
      false,
    );
    const long = await respondToReferralRequest(
      a,
      { requestId: id, action: "ACCEPT", note: "x".repeat(501) },
      deps,
    );
    expect(long.ok).toBe(false);
    if (!long.ok) expect(long.fieldErrors?.note).toBeDefined();
  });
});

describe("withdrawReferralRequest", () => {
  it("withdraws pending and accepted requests only, and only the student's own", async () => {
    const s = await student();
    const other = await student();
    const a = await alumnus();
    const id = await send(s, a);
    expect((await withdrawReferralRequest(other, id, deps)).ok).toBe(false);
    await respondToReferralRequest(a, { requestId: id, action: "ACCEPT" }, deps);
    expect((await withdrawReferralRequest(s, id, deps)).ok).toBe(true);
    expect((await withdrawReferralRequest(s, id, deps)).ok).toBe(false);
    expect((await withdrawReferralRequest(s, "not-a-uuid", deps)).ok).toBe(false);
    const row = await db.referralRequest.findUniqueOrThrow({ where: { id } });
    expect(row.status).toBe("WITHDRAWN");
    expect(row.closedAt).not.toBeNull();
  });
});

describe("resume access", () => {
  it("lets the alumnus download the attached resume, even after it is replaced", async () => {
    const s = await student();
    const a = await alumnus();
    const stranger = await alumnus();
    const id = await send(s, a);
    const { resumeId } = await db.referralRequest.findUniqueOrThrow({ where: { id } });

    expect(await getResumeForDownload(a, resumeId, resumeDeps)).not.toBeNull();
    expect(await getResumeForDownload(stranger, resumeId, resumeDeps)).toBeNull();

    const newer = new File(["%PDF-1.7\n% newer\n"], "new.pdf", { type: "application/pdf" });
    await uploadResume(s, newer, resumeDeps);
    expect(await getResumeForDownload(a, resumeId, resumeDeps)).not.toBeNull();
    // The new resume was never sent to this alumnus.
    const current = await db.resume.findFirstOrThrow({
      where: { userId: s.id, replacedAt: null },
    });
    expect(await getResumeForDownload(a, current.id, resumeDeps)).toBeNull();
  });

  it("stops access once the student withdraws or deletes the resume", async () => {
    const s = await student();
    const a = await alumnus();
    const id = await send(s, a);
    const { resumeId } = await db.referralRequest.findUniqueOrThrow({ where: { id } });
    await withdrawReferralRequest(s, id, deps);
    expect(await getResumeForDownload(a, resumeId, resumeDeps)).toBeNull();

    const s2 = await student();
    const id2 = await send(s2, a);
    const { resumeId: resumeId2 } = await db.referralRequest.findUniqueOrThrow({
      where: { id: id2 },
    });
    await deleteResume(s2, resumeDeps);
    expect(await getResumeForDownload(a, resumeId2, resumeDeps)).toBeNull();
    const [received] = await listReceivedRequests(a, db);
    expect(received?.resume.available).toBe(false);
  });
});

describe("lists and counts", () => {
  it("shows students their own requests and alumni theirs, open first, without withdrawn ones in the inbox", async () => {
    const s = await student();
    const a = await alumnus();
    const b = await alumnus();
    const first = await send(s, a);
    await respondToReferralRequest(a, { requestId: first, action: "DECLINE" }, deps);
    const second = await send(s, b);
    const s2 = await student();
    const withdrawn = await send(s2, a);
    await withdrawReferralRequest(s2, withdrawn, deps);
    const open = await send(s2, a);

    expect((await listSentRequests(s)).map((r) => r.id)).toEqual([second, first]);
    expect((await listReceivedRequests(a)).map((r) => r.id)).toEqual([open, first]);
    expect(await countRequests(s)).toMatchObject({ PENDING: 1, DECLINED: 1 });
    expect(await countRequests(a)).toMatchObject({ PENDING: 1, DECLINED: 1, WITHDRAWN: 1 });
    await expect(listReceivedRequests(s)).rejects.toThrow(AuthzError);
    await expect(listSentRequests(a)).rejects.toThrow(AuthzError);
  });
});

describe("getRequestFormContext", () => {
  it("explains why a student cannot send yet", async () => {
    const a = await alumnus();
    expect(await getRequestFormContext(await student({ profile: false }), a.id)).toMatchObject({
      ok: true,
      blocker: "NO_PROFILE",
    });
    expect(await getRequestFormContext(await student({ resume: false }), a.id)).toMatchObject({
      ok: true,
      blocker: "NO_RESUME",
    });
    const s = await student();
    expect(await getRequestFormContext(s, a.id)).toMatchObject({ ok: true, blocker: null });
    await send(s, a);
    expect(await getRequestFormContext(s, a.id)).toMatchObject({
      ok: true,
      blocker: "ALREADY_OPEN",
    });
    expect(await getRequestFormContext(s, (await alumnus({ open: false })).id)).toEqual({
      ok: false,
      reason: "NOT_AVAILABLE",
    });
    expect(await getRequestFormContext(s, "nope")).toEqual({ ok: false, reason: "NOT_AVAILABLE" });
  });
});
