import { beforeEach, describe, expect, it } from "vitest";
import type { EmailMessage } from "@/lib/email";
import { AuthzError, isApprovedAlumni, type CurrentUser } from "@/server/authz";
import {
  confirmCollegeCode,
  listPendingVerifications,
  reviewVerification,
  startCollegeVerification,
  type VerificationDeps,
} from "@/server/verification";
import { createUser, db, resetDb } from "../support/db";

const COLLEGE = "2203031050123@paruluniversity.ac.in";

let sent: EmailMessage[];
let clock: Date;
let deps: VerificationDeps;

beforeEach(async () => {
  await resetDb();
  sent = [];
  clock = new Date("2026-12-13T10:00:00Z");
  deps = {
    db,
    sendEmail: async (message) => {
      sent.push(message);
    },
    secret: "test-secret-that-is-at-least-32-characters-long",
    appUrl: "http://localhost:3000",
    now: () => clock,
  };
});

function lastCode(): string {
  const code = sent.at(-1)?.text.match(/\b(\d{6})\b/)?.[1];
  if (!code) throw new Error("no code email sent");
  return code;
}

function wrong(code: string): string {
  return code === "000000" ? "111111" : "000000";
}

async function verifiedAlumnus(email = COLLEGE): Promise<CurrentUser> {
  const alumnus = await createUser({ role: "ALUMNI" });
  expect((await startCollegeVerification(alumnus, email, deps)).ok).toBe(true);
  expect((await confirmCollegeCode(alumnus, lastCode(), deps)).ok).toBe(true);
  return alumnus;
}

async function requestIdOf(user: CurrentUser): Promise<string> {
  const request = await db.verificationRequest.findFirstOrThrow({ where: { userId: user.id } });
  return request.id;
}

describe("permissions (enforced on the server)", () => {
  it("only alumni can start or confirm verification", async () => {
    const student = await createUser({ role: "STUDENT" });
    const admin = await createUser({ role: "ADMIN" });
    for (const actor of [null, student, admin]) {
      await expect(startCollegeVerification(actor, COLLEGE, deps)).rejects.toBeInstanceOf(
        AuthzError,
      );
      await expect(confirmCollegeCode(actor, "123456", deps)).rejects.toBeInstanceOf(AuthzError);
    }
  });

  it("only admins can list or review requests", async () => {
    const alumnus = await verifiedAlumnus();
    const requestId = await requestIdOf(alumnus);
    const student = await createUser({ role: "STUDENT" });
    for (const actor of [null, student, alumnus]) {
      await expect(listPendingVerifications(actor, deps)).rejects.toBeInstanceOf(AuthzError);
      await expect(
        reviewVerification(actor, { decision: "APPROVE", requestId }, deps),
      ).rejects.toBeInstanceOf(AuthzError);
    }
    expect(
      (await db.verificationRequest.findUniqueOrThrow({ where: { id: requestId } })).status,
    ).toBe("PENDING_REVIEW");
  });
});

describe("college email step", () => {
  it("rejects emails that are not 13-digit Parul addresses", async () => {
    const alumnus = await createUser({ role: "ALUMNI" });
    const result = await startCollegeVerification(alumnus, "asha@gmail.com", deps);
    expect(result.ok).toBe(false);
    expect(sent).toHaveLength(0);
  });

  it("emails a code to the college address and stores only a hash", async () => {
    const alumnus = await createUser({ role: "ALUMNI" });
    expect((await startCollegeVerification(alumnus, ` ${COLLEGE.toUpperCase()} `, deps)).ok).toBe(
      true,
    );
    expect(sent[0]?.to).toBe(COLLEGE);
    const request = await db.verificationRequest.findFirstOrThrow({
      where: { userId: alumnus.id },
    });
    expect(request).toMatchObject({ status: "PENDING_OTP", collegeEmail: COLLEGE, otpAttempts: 0 });
    expect(request.otpHash).not.toContain(lastCode());
  });

  it("moves to admin review after the right code", async () => {
    const alumnus = await verifiedAlumnus();
    const request = await db.verificationRequest.findFirstOrThrow({
      where: { userId: alumnus.id },
    });
    expect(request).toMatchObject({ status: "PENDING_REVIEW", otpHash: null, otpExpiresAt: null });
  });

  it("allows 5 attempts, then locks until a new code is requested", async () => {
    const alumnus = await createUser({ role: "ALUMNI" });
    await startCollegeVerification(alumnus, COLLEGE, deps);
    const code = lastCode();
    for (let i = 0; i < 5; i++) {
      expect((await confirmCollegeCode(alumnus, wrong(code), deps)).ok).toBe(false);
    }
    const locked = await confirmCollegeCode(alumnus, code, deps);
    expect(locked).toMatchObject({ ok: false, error: expect.stringContaining("Too many") });

    await startCollegeVerification(alumnus, COLLEGE, deps);
    expect((await confirmCollegeCode(alumnus, lastCode(), deps)).ok).toBe(true);
  });

  it("does not let parallel guesses exceed 5 attempts", async () => {
    const alumnus = await createUser({ role: "ALUMNI" });
    await startCollegeVerification(alumnus, COLLEGE, deps);
    const code = lastCode();
    const guesses = Array.from({ length: 40 }, (_, i) =>
      confirmCollegeCode(alumnus, String(100000 + i).replace(code, wrong(code)), deps),
    );
    await Promise.all(guesses);
    const request = await db.verificationRequest.findFirstOrThrow({
      where: { userId: alumnus.id },
    });
    expect(request.otpAttempts).toBe(5);
  });

  it("rejects an expired code", async () => {
    const alumnus = await createUser({ role: "ALUMNI" });
    await startCollegeVerification(alumnus, COLLEGE, deps);
    clock = new Date(clock.getTime() + 11 * 60 * 1000);
    const result = await confirmCollegeCode(alumnus, lastCode(), deps);
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining("expired") });
  });

  it("a new code replaces the old one", async () => {
    const alumnus = await createUser({ role: "ALUMNI" });
    await startCollegeVerification(alumnus, COLLEGE, deps);
    const oldCode = lastCode();
    await startCollegeVerification(alumnus, COLLEGE, deps);
    const newCode = lastCode();
    if (oldCode !== newCode) {
      expect((await confirmCollegeCode(alumnus, oldCode, deps)).ok).toBe(false);
    }
    expect((await confirmCollegeCode(alumnus, newCode, deps)).ok).toBe(true);
    expect(await db.verificationRequest.count({ where: { userId: alumnus.id } })).toBe(1);
  });

  it("limits how many codes can be requested", async () => {
    const alumnus = await createUser({ role: "ALUMNI" });
    for (let i = 0; i < 5; i++) {
      expect((await startCollegeVerification(alumnus, COLLEGE, deps)).ok).toBe(true);
    }
    const blocked = await startCollegeVerification(alumnus, COLLEGE, deps);
    expect(blocked).toMatchObject({ ok: false, error: expect.stringContaining("Too many") });
    expect(sent).toHaveLength(5);
  });

  it("cannot restart while waiting for review", async () => {
    const alumnus = await verifiedAlumnus();
    const result = await startCollegeVerification(alumnus, COLLEGE, deps);
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining("waiting") });
  });

  it("one college email cannot back two accounts", async () => {
    await verifiedAlumnus(COLLEGE);
    const other = await createUser({ role: "ALUMNI" });
    const result = await startCollegeVerification(other, COLLEGE, deps);
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining("already linked") });
  });

  it("if two accounts race for the same college email, only one reaches review", async () => {
    const first = await createUser({ role: "ALUMNI" });
    const second = await createUser({ role: "ALUMNI" });
    await startCollegeVerification(first, COLLEGE, deps);
    const firstCode = lastCode();
    await startCollegeVerification(second, COLLEGE, deps);
    const secondCode = lastCode();
    const results = await Promise.all([
      confirmCollegeCode(first, firstCode, deps),
      confirmCollegeCode(second, secondCode, deps),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await db.verificationRequest.count({ where: { status: "PENDING_REVIEW" } })).toBe(1);
  });
});

describe("admin review", () => {
  it("lists confirmed requests, oldest first", async () => {
    const admin = await createUser({ role: "ADMIN" });
    const a = await verifiedAlumnus("1111111111111@paruluniversity.ac.in");
    const b = await verifiedAlumnus("2222222222222@paruluniversity.ac.in");
    const unconfirmed = await createUser({ role: "ALUMNI" });
    await startCollegeVerification(unconfirmed, "3333333333333@paruluniversity.ac.in", deps);

    const list = await listPendingVerifications(admin, deps);
    expect(list.map((r) => r.user.id)).toEqual([a.id, b.id]);
  });

  it("approving makes the user an approved alumnus and emails them", async () => {
    const admin = await createUser({ role: "ADMIN" });
    const alumnus = await verifiedAlumnus();
    expect(await isApprovedAlumni(alumnus.id)).toBe(false);

    const result = await reviewVerification(
      admin,
      { decision: "APPROVE", requestId: await requestIdOf(alumnus) },
      deps,
    );
    expect(result).toEqual({ ok: true, data: { status: "APPROVED" } });
    expect(await isApprovedAlumni(alumnus.id)).toBe(true);
    expect(sent.at(-1)).toMatchObject({
      to: alumnus.email,
      subject: expect.stringContaining("approved"),
    });

    const request = await db.verificationRequest.findFirstOrThrow({
      where: { userId: alumnus.id },
    });
    expect(request).toMatchObject({ reviewedById: admin.id, reviewedAt: clock });
  });

  it("rejecting needs a reason, stores it, and lets the user try again", async () => {
    const admin = await createUser({ role: "ADMIN" });
    const alumnus = await verifiedAlumnus();
    const requestId = await requestIdOf(alumnus);

    const noReason = await reviewVerification(admin, { decision: "REJECT", requestId }, deps);
    expect(noReason.ok).toBe(false);

    const result = await reviewVerification(
      admin,
      { decision: "REJECT", requestId, note: "Graduation year does not match <b>records</b>" },
      deps,
    );
    expect(result.ok).toBe(true);
    expect(sent.at(-1)?.html).toContain("&lt;b&gt;records&lt;/b&gt;"); // note is escaped in HTML
    expect(await isApprovedAlumni(alumnus.id)).toBe(false);

    expect((await startCollegeVerification(alumnus, COLLEGE, deps)).ok).toBe(true);
    expect(await db.verificationRequest.count({ where: { userId: alumnus.id } })).toBe(2);
  });

  it("a request can only be decided once, even by two admins at the same time", async () => {
    const admin1 = await createUser({ role: "ADMIN" });
    const admin2 = await createUser({ role: "ADMIN" });
    const alumnus = await verifiedAlumnus();
    const requestId = await requestIdOf(alumnus);

    const results = await Promise.all([
      reviewVerification(admin1, { decision: "APPROVE", requestId }, deps),
      reviewVerification(admin2, { decision: "REJECT", requestId, note: "Not a graduate" }, deps),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });

  it("cannot review a request whose code is not confirmed", async () => {
    const admin = await createUser({ role: "ADMIN" });
    const alumnus = await createUser({ role: "ALUMNI" });
    await startCollegeVerification(alumnus, COLLEGE, deps);
    const result = await reviewVerification(
      admin,
      { decision: "APPROVE", requestId: await requestIdOf(alumnus) },
      deps,
    );
    expect(result.ok).toBe(false);
  });

  it("keeps the decision even if the notification email fails", async () => {
    const admin = await createUser({ role: "ADMIN" });
    const alumnus = await verifiedAlumnus();
    const failing = { ...deps, sendEmail: async () => Promise.reject(new Error("smtp down")) };
    const original = console.error;
    console.error = () => {};
    try {
      const result = await reviewVerification(
        admin,
        { decision: "APPROVE", requestId: await requestIdOf(alumnus) },
        failing,
      );
      expect(result.ok).toBe(true);
    } finally {
      console.error = original;
    }
    expect(await isApprovedAlumni(alumnus.id)).toBe(true);
  });
});
