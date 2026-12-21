import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import type { ReferralStatus } from "@/generated/prisma/enums";
import {
  ADMIN_REFERRAL_PAGE_SIZE,
  type AdminReferralFilter,
  adminReferralFilterSchema,
} from "@/lib/validation/referral";
import { AuthzError, type CurrentUser } from "@/server/authz";
import { listReferralsForAdmin, referralStats } from "@/server/referral";
import { createUser, db, resetDb } from "../support/db";

const NOW = new Date("2027-01-20T12:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const deps = { db, now: () => NOW };

let admin: CurrentUser;
let aarav: CurrentUser;
let diya: CurrentUser;
let priya: CurrentUser;
let arjun: CurrentUser;

async function person(role: "STUDENT" | "ALUMNI", name: string, email: string) {
  const user = await createUser({ role, email });
  await db.user.update({ where: { id: user.id }, data: { name } });
  return user;
}

async function request(
  student: CurrentUser,
  alumnus: CurrentUser,
  options: {
    company?: string;
    status?: ReferralStatus;
    daysAgo?: number;
    resumeDeleted?: boolean;
  } = {},
) {
  const resume = await db.resume.create({
    data: {
      userId: student.id,
      fileName: "cv.pdf",
      sizeBytes: 10,
      sha256: "x",
      storageKey: `resumes/${randomUUID()}.pdf`,
      // Every row is "replaced" so the one-current-resume index never gets in the way.
      replacedAt: NOW,
      deletedAt: options.resumeDeleted ? NOW : null,
    },
  });
  const status = options.status ?? "PENDING";
  return db.referralRequest.create({
    data: {
      studentId: student.id,
      alumniId: alumnus.id,
      resumeId: resume.id,
      company: options.company ?? "Infosys",
      roleTitle: "Engineer",
      message: "Please refer me, I have built the right projects for this role.",
      status,
      createdAt: new Date(NOW.getTime() - (options.daysAgo ?? 1) * DAY),
      respondedAt: status === "PENDING" || status === "WITHDRAWN" ? null : NOW,
    },
  });
}

const filter = (overrides: Partial<AdminReferralFilter> = {}): AdminReferralFilter => ({
  company: undefined,
  person: undefined,
  stale: false,
  page: 1,
  ...overrides,
});

beforeEach(async () => {
  await resetDb();
  admin = await createUser({ role: "ADMIN" });
  aarav = await person("STUDENT", "Aarav Shah", "2203031050101@paruluniversity.ac.in");
  diya = await person("STUDENT", "Diya Patel", "2203031050102@paruluniversity.ac.in");
  priya = await person("ALUMNI", "Priya Iyer", "priya.iyer@example.com");
  arjun = await person("ALUMNI", "Arjun Nair", "arjun.nair@example.com");
});

describe("adminReferralFilterSchema", () => {
  it("falls back to defaults for bad values", () => {
    expect(
      adminReferralFilterSchema.parse({ status: "LOST", page: "-3", stale: "yes", person: "  " }),
    ).toEqual({ status: undefined, company: undefined, person: undefined, stale: false, page: 1 });
  });

  it("reads good values", () => {
    expect(
      adminReferralFilterSchema.parse({
        status: "REFERRED",
        stale: "1",
        company: " TCS ",
        page: "2",
      }),
    ).toMatchObject({ status: "REFERRED", stale: true, company: "TCS", page: 2 });
  });
});

describe("listReferralsForAdmin", () => {
  it("is for admins only", async () => {
    for (const actor of [aarav, priya, null]) {
      await expect(listReferralsForAdmin(actor, filter(), deps)).rejects.toBeInstanceOf(AuthzError);
      await expect(referralStats(actor, deps)).rejects.toBeInstanceOf(AuthzError);
    }
  });

  it("lists every request newest first, including withdrawn ones", async () => {
    const old = await request(aarav, priya, { daysAgo: 5, status: "WITHDRAWN" });
    const recent = await request(diya, arjun, { daysAgo: 1, status: "REFERRED" });
    const page = await listReferralsForAdmin(admin, filter(), deps);
    expect(page.entries.map((e) => e.id)).toEqual([recent.id, old.id]);
    expect(page.entries[0]).toMatchObject({
      student: { name: "Diya Patel", email: "2203031050102@paruluniversity.ac.in" },
      alumnus: { name: "Arjun Nair", email: "arjun.nair@example.com" },
      message: expect.stringContaining("Please refer me"),
      waitingDays: null,
      stale: false,
    });
  });

  it("filters by status, company and person (name or email, either side)", async () => {
    const a = await request(aarav, priya, { company: "Infosys Ltd" });
    const b = await request(diya, arjun, { company: "TCS", status: "ACCEPTED" });
    const ids = async (f: Partial<AdminReferralFilter>) =>
      (await listReferralsForAdmin(admin, filter(f), deps)).entries.map((e) => e.id);

    expect(await ids({ status: "ACCEPTED" })).toEqual([b.id]);
    expect(await ids({ company: "infosys" })).toEqual([a.id]);
    expect(await ids({ person: "aarav" })).toEqual([a.id]);
    expect(await ids({ person: "ARJUN.NAIR@" })).toEqual([b.id]);
    expect(await ids({ person: "050102" })).toEqual([b.id]);
    expect(await ids({ person: "priya", status: "ACCEPTED" })).toEqual([]);
  });

  it("marks requests unanswered for more than 7 days, and filters them", async () => {
    const stale = await request(aarav, priya, { daysAgo: 10 });
    await request(diya, priya, { daysAgo: 3 });
    // Old but answered: not stale.
    await request(aarav, arjun, { daysAgo: 20, status: "DECLINED" });

    const all = await listReferralsForAdmin(admin, filter(), deps);
    const byId = new Map(all.entries.map((e) => [e.id, e]));
    expect(byId.get(stale.id)).toMatchObject({ stale: true, waitingDays: 10 });
    expect(all.entries.filter((e) => e.stale)).toHaveLength(1);

    const onlyStale = await listReferralsForAdmin(admin, filter({ stale: true }), deps);
    expect(onlyStale.entries.map((e) => e.id)).toEqual([stale.id]);
  });

  it("pages results and clamps a page past the end", async () => {
    for (let i = 0; i < ADMIN_REFERRAL_PAGE_SIZE + 3; i++) {
      // Closed requests, since a pair may have only one open request.
      await request(i % 2 ? aarav : diya, i % 3 ? priya : arjun, {
        daysAgo: i + 1,
        status: "DECLINED",
      });
    }
    const second = await listReferralsForAdmin(admin, filter({ page: 2 }), deps);
    expect(second).toMatchObject({ total: ADMIN_REFERRAL_PAGE_SIZE + 3, page: 2, pageCount: 2 });
    expect(second.entries).toHaveLength(3);
    const beyond = await listReferralsForAdmin(admin, filter({ page: 9 }), deps);
    expect(beyond.page).toBe(2);
  });

  it("says when the student has deleted the resume", async () => {
    await request(aarav, priya, { resumeDeleted: true });
    const [entry] = (await listReferralsForAdmin(admin, filter(), deps)).entries;
    expect(entry?.resume.available).toBe(false);
  });
});

describe("referralStats", () => {
  it("counts by status, the last 7 days and stale requests", async () => {
    await request(aarav, priya, { daysAgo: 10 });
    await request(diya, priya, { daysAgo: 2, status: "ACCEPTED" });
    await request(aarav, arjun, { daysAgo: 1, status: "REFERRED" });
    await request(diya, arjun, { daysAgo: 30, status: "WITHDRAWN" });
    expect(await referralStats(admin, deps)).toEqual({
      byStatus: { PENDING: 1, ACCEPTED: 1, DECLINED: 0, REFERRED: 1, WITHDRAWN: 1, EXPIRED: 0 },
      sentLastWeek: 2,
      stale: 1,
    });
  });
});
