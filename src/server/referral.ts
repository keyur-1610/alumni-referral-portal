import type { Prisma } from "@/generated/prisma/client";
import type { ReferralStatus } from "@/generated/prisma/enums";
import {
  newReferralRequestEmail,
  referralExpiredEmail,
  referralUpdateEmail,
} from "@/emails/referral";
import { db, type DbClient } from "@/lib/db";
import { sendEmail as defaultSendEmail, type SendEmail } from "@/lib/email";
import { getEnv } from "@/lib/env";
import { consumeRateLimit, minutesUntil, RATE_LIMITS } from "@/lib/rate-limit";
import { fail, fieldErrorsFrom, isUniqueViolation, ok, type Result } from "@/lib/result";
import {
  ADMIN_REFERRAL_PAGE_SIZE,
  type AdminReferralFilter,
  EXPIRE_AFTER_DAYS,
  referralRequestSchema,
  referralResponseSchema,
  STALE_AFTER_DAYS,
} from "@/lib/validation/referral";
import { assertRole, type CurrentUser } from "@/server/authz";

export type ReferralDeps = {
  db: DbClient;
  sendEmail: SendEmail;
  appUrl: string;
  now: () => Date;
};

function defaultDeps(): ReferralDeps {
  return { db, sendEmail: defaultSendEmail, appUrl: getEnv().APP_URL, now: () => new Date() };
}

/** Requests the alumnus can still act on. Only one per student and alumnus at a time. */
export const OPEN_STATUSES: ReferralStatus[] = ["PENDING", "ACCEPTED"];
/** A student may have at most this many open requests across all alumni. */
export const MAX_OPEN_REQUESTS = 10;
/** Lists show the most recent requests only. */
export const LIST_LIMIT = 100;

const NOT_AVAILABLE = "This alumnus is not taking referral requests right now.";
const DAY = 24 * 60 * 60 * 1000;
/** Statuses whose resume is no longer shared with the alumnus, and which leave the inbox. */
const HIDDEN_FROM_ALUMNUS: ReferralStatus[] = ["WITHDRAWN", "EXPIRED"];

/**
 * Closes requests that have waited more than EXPIRE_AFTER_DAYS for the alumnus and emails
 * each student. There is no scheduler, so this runs before referral reads and writes; each
 * row changes once even if two calls race, so a student is emailed once.
 */
export async function expireOverdueReferrals(deps: ReferralDeps = defaultDeps()): Promise<number> {
  const now = deps.now();
  const expired = await deps.db.referralRequest.updateManyAndReturn({
    where: {
      status: "PENDING",
      createdAt: { lt: new Date(now.getTime() - EXPIRE_AFTER_DAYS * DAY) },
    },
    data: { status: "EXPIRED", closedAt: now },
    select: { id: true },
  });
  if (expired.length === 0) return 0;

  const rows = await deps.db.referralRequest.findMany({
    where: { id: { in: expired.map((row) => row.id) }, student: { deletedAt: null } },
    select: {
      roleTitle: true,
      company: true,
      student: { select: { email: true } },
      alumnus: { select: { name: true } },
    },
  });
  for (const row of rows) {
    await sendSafely(
      deps.sendEmail,
      referralExpiredEmail(
        row.student.email,
        {
          alumnusName: row.alumnus.name ?? "The alumnus",
          roleTitle: row.roleTitle,
          company: row.company,
          days: EXPIRE_AFTER_DAYS,
        },
        deps.appUrl,
      ),
      "referral expired",
    );
  }
  return expired.length;
}

/** Runs the expiry first, for functions that take only a database client. */
async function expireWith(client: DbClient, now?: () => Date): Promise<void> {
  await expireOverdueReferrals({ ...defaultDeps(), db: client, ...(now ? { now } : {}) });
}

async function sendSafely(send: SendEmail, message: Parameters<SendEmail>[0], what: string) {
  try {
    await send(message);
  } catch (error) {
    // The change is saved; a failed notification must not undo it.
    console.error(`Failed to send ${what} email`, error);
  }
}

/** An approved alumnus with a profile, who is open to referrals. Null otherwise. */
async function findReferrer(client: DbClient, alumniId: string) {
  return client.alumniProfile.findFirst({
    where: {
      userId: alumniId,
      openToReferrals: true,
      user: {
        role: "ALUMNI",
        deletedAt: null,
        verificationRequests: { some: { status: "APPROVED" } },
      },
    },
    select: {
      userId: true,
      company: true,
      jobTitle: true,
      user: { select: { name: true, email: true } },
    },
  });
}

export type RequestFormContext =
  | { ok: false; reason: "NOT_AVAILABLE" }
  | {
      ok: true;
      alumnus: { id: string; name: string | null; company: string; jobTitle: string };
      /** Why the student cannot send yet, if anything. */
      blocker: "NO_PROFILE" | "NO_RESUME" | "ALREADY_OPEN" | "TOO_MANY_OPEN" | null;
      resume: { id: string; fileName: string } | null;
    };

/** What the "ask for a referral" page needs to know before showing the form. */
export async function getRequestFormContext(
  actor: CurrentUser | null,
  alumniId: string,
  client: DbClient = db,
): Promise<RequestFormContext> {
  const student = assertRole(actor, ["STUDENT"]);
  if (!/^[0-9a-f-]{36}$/i.test(alumniId)) return { ok: false, reason: "NOT_AVAILABLE" };
  const referrer = await findReferrer(client, alumniId);
  if (!referrer) return { ok: false, reason: "NOT_AVAILABLE" };
  await expireWith(client);

  const [profile, resume, openWithThis, openTotal] = await Promise.all([
    client.studentProfile.findUnique({ where: { userId: student.id }, select: { userId: true } }),
    client.resume.findFirst({
      where: { userId: student.id, replacedAt: null, deletedAt: null },
      select: { id: true, fileName: true },
    }),
    client.referralRequest.count({
      where: { studentId: student.id, alumniId, status: { in: OPEN_STATUSES } },
    }),
    client.referralRequest.count({
      where: { studentId: student.id, status: { in: OPEN_STATUSES } },
    }),
  ]);

  const blocker = !profile
    ? "NO_PROFILE"
    : !resume
      ? "NO_RESUME"
      : openWithThis > 0
        ? "ALREADY_OPEN"
        : openTotal >= MAX_OPEN_REQUESTS
          ? "TOO_MANY_OPEN"
          : null;

  return {
    ok: true,
    alumnus: {
      id: referrer.userId,
      name: referrer.user.name,
      company: referrer.company,
      jobTitle: referrer.jobTitle,
    },
    blocker,
    resume,
  };
}

/** A student asks an alumnus for a referral. Their current resume is attached. */
export async function createReferralRequest(
  actor: CurrentUser | null,
  raw: unknown,
  deps: ReferralDeps = defaultDeps(),
): Promise<Result<{ id: string }>> {
  const student = assertRole(actor, ["STUDENT"]);
  const parsed = referralRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrorsFrom(parsed.error.issues));
  }
  const input = parsed.data;

  const [profile, resume, referrer] = await Promise.all([
    deps.db.studentProfile.findUnique({
      where: { userId: student.id },
      select: { user: { select: { name: true } } },
    }),
    deps.db.resume.findFirst({
      where: { userId: student.id, replacedAt: null, deletedAt: null },
      select: { id: true },
    }),
    findReferrer(deps.db, input.alumniId),
  ]);
  if (!profile) return fail("Fill in your profile before asking for a referral.");
  if (!resume) return fail("Upload your resume before asking for a referral.");
  if (!referrer) return fail(NOT_AVAILABLE);
  // Expired requests no longer count as open.
  await expireOverdueReferrals(deps);

  const [openWithThis, openTotal] = await Promise.all([
    deps.db.referralRequest.count({
      where: { studentId: student.id, alumniId: referrer.userId, status: { in: OPEN_STATUSES } },
    }),
    deps.db.referralRequest.count({
      where: { studentId: student.id, status: { in: OPEN_STATUSES } },
    }),
  ]);
  if (openWithThis > 0) return fail("You already have an open request with this alumnus.");
  if (openTotal >= MAX_OPEN_REQUESTS) {
    return fail(
      `You have ${MAX_OPEN_REQUESTS} open requests. Withdraw one or wait for answers before sending more.`,
    );
  }

  // Counted only once the request is valid, so typos do not use up the daily allowance.
  const limit = await consumeRateLimit(
    `referral-request:${student.id}`,
    RATE_LIMITS.referralRequestByStudent,
    deps.db,
  );
  if (!limit.allowed) {
    const hours = Math.ceil(limit.retryAfterSeconds / 3600);
    return fail(
      hours > 1
        ? `You can send ${RATE_LIMITS.referralRequestByStudent.limit} requests a day. Try again in ${hours} hours.`
        : `You can send ${RATE_LIMITS.referralRequestByStudent.limit} requests a day. Try again in ${minutesUntil(limit.retryAfterSeconds)} minutes.`,
    );
  }

  let id: string;
  try {
    const created = await deps.db.referralRequest.create({
      data: {
        studentId: student.id,
        alumniId: referrer.userId,
        resumeId: resume.id,
        company: referrer.company,
        roleTitle: input.roleTitle,
        jobUrl: input.jobUrl ?? null,
        message: input.message,
      },
      select: { id: true },
    });
    id = created.id;
  } catch (error) {
    // Two submissions at the same moment: the partial unique index lets only one win.
    if (isUniqueViolation(error))
      return fail("You already have an open request with this alumnus.");
    throw error;
  }

  await sendSafely(
    deps.sendEmail,
    newReferralRequestEmail(
      referrer.user.email,
      {
        studentName: profile.user.name ?? "A student",
        roleTitle: input.roleTitle,
        company: referrer.company,
        message: input.message,
      },
      deps.appUrl,
    ),
    "new referral request",
  );
  return ok({ id });
}

/** A student cancels one of their open requests. */
export async function withdrawReferralRequest(
  actor: CurrentUser | null,
  requestId: unknown,
  deps: Pick<ReferralDeps, "db" | "now"> = defaultDeps(),
): Promise<Result> {
  const student = assertRole(actor, ["STUDENT"]);
  if (typeof requestId !== "string" || !/^[0-9a-f-]{36}$/i.test(requestId)) {
    return fail("This request no longer exists.");
  }
  await expireWith(deps.db, deps.now);
  const now = deps.now();
  const updated = await deps.db.referralRequest.updateMany({
    where: { id: requestId, studentId: student.id, status: { in: OPEN_STATUSES } },
    data: { status: "WITHDRAWN", closedAt: now },
  });
  if (updated.count !== 1) return fail("This request is already closed or no longer exists.");
  return ok();
}

/** Allowed changes for each alumnus action: from which statuses, to which status. */
const TRANSITIONS = {
  ACCEPT: { from: ["PENDING"], to: "ACCEPTED", closes: false },
  DECLINE: { from: ["PENDING"], to: "DECLINED", closes: true },
  MARK_REFERRED: { from: ["ACCEPTED"], to: "REFERRED", closes: true },
} as const satisfies Record<
  string,
  { from: ReferralStatus[]; to: ReferralStatus; closes: boolean }
>;

/** The alumnus a request was sent to accepts, declines or marks it referred. */
export async function respondToReferralRequest(
  actor: CurrentUser | null,
  raw: unknown,
  deps: ReferralDeps = defaultDeps(),
): Promise<Result<{ status: ReferralStatus }>> {
  const alumnus = assertRole(actor, ["ALUMNI"]);
  const parsed = referralResponseSchema.safeParse(raw);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrorsFrom(parsed.error.issues));
  }
  const { requestId, action, note } = parsed.data;
  const transition = TRANSITIONS[action];
  // An overdue request expires here rather than being accepted late.
  await expireOverdueReferrals(deps);
  const now = deps.now();

  // The status check sits in the WHERE clause, so a double click or two tabs
  // cannot apply the same change twice.
  const updated = await deps.db.referralRequest.updateMany({
    where: { id: requestId, alumniId: alumnus.id, status: { in: [...transition.from] } },
    data: {
      status: transition.to,
      respondedAt: now,
      ...(transition.closes ? { closedAt: now } : {}),
      ...(note ? { responseNote: note } : {}),
    },
  });
  if (updated.count !== 1) {
    return fail("This request was already answered, withdrawn, expired or no longer exists.");
  }

  const request = await deps.db.referralRequest.findUnique({
    where: { id: requestId },
    select: {
      roleTitle: true,
      company: true,
      student: { select: { email: true } },
      alumnus: { select: { name: true } },
    },
  });
  if (request) {
    await sendSafely(
      deps.sendEmail,
      referralUpdateEmail(
        request.student.email,
        {
          alumnusName: request.alumnus.name ?? "The alumnus",
          status: transition.to,
          roleTitle: request.roleTitle,
          company: request.company,
          note,
        },
        deps.appUrl,
      ),
      "referral update",
    );
  }
  return ok({ status: transition.to });
}

export type SentRequest = {
  id: string;
  status: ReferralStatus;
  company: string;
  roleTitle: string;
  jobUrl: string | null;
  message: string;
  responseNote: string | null;
  createdAt: Date;
  respondedAt: Date | null;
  alumnus: { id: string; name: string | null; jobTitle: string | null };
  resume: { id: string; fileName: string; available: boolean };
};

/** A student's own requests, open ones first, newest first. */
export async function listSentRequests(
  actor: CurrentUser | null,
  client: DbClient = db,
): Promise<SentRequest[]> {
  const student = assertRole(actor, ["STUDENT"]);
  await expireWith(client);
  const rows = await client.referralRequest.findMany({
    where: { studentId: student.id },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    take: LIST_LIMIT,
    select: {
      id: true,
      status: true,
      company: true,
      roleTitle: true,
      jobUrl: true,
      message: true,
      responseNote: true,
      createdAt: true,
      respondedAt: true,
      alumnus: {
        select: { id: true, name: true, alumniProfile: { select: { jobTitle: true } } },
      },
      resume: { select: { id: true, fileName: true, deletedAt: true } },
    },
  });
  return sortOpenFirst(
    rows.map(({ alumnus, resume, ...row }) => ({
      ...row,
      alumnus: {
        id: alumnus.id,
        name: alumnus.name,
        jobTitle: alumnus.alumniProfile?.jobTitle ?? null,
      },
      resume: { id: resume.id, fileName: resume.fileName, available: resume.deletedAt === null },
    })),
  );
}

export type ReceivedRequest = {
  id: string;
  status: ReferralStatus;
  company: string;
  roleTitle: string;
  jobUrl: string | null;
  message: string;
  responseNote: string | null;
  createdAt: Date;
  student: {
    name: string | null;
    email: string;
    branch: string | null;
    gradYear: number | null;
    skills: string[];
    bio: string | null;
    linkedinUrl: string | null;
    githubUrl: string | null;
  };
  resume: { id: string; fileName: string; available: boolean };
};

/**
 * Requests sent to this alumnus, open ones first. Withdrawn and expired requests are left
 * out: they are closed without the alumnus, and the resume is no longer shared.
 */
export async function listReceivedRequests(
  actor: CurrentUser | null,
  client: DbClient = db,
): Promise<ReceivedRequest[]> {
  const alumnus = assertRole(actor, ["ALUMNI"]);
  await expireWith(client);
  const rows = await client.referralRequest.findMany({
    where: {
      alumniId: alumnus.id,
      status: { notIn: HIDDEN_FROM_ALUMNUS },
      student: { deletedAt: null },
    },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    take: LIST_LIMIT,
    select: {
      id: true,
      status: true,
      company: true,
      roleTitle: true,
      jobUrl: true,
      message: true,
      responseNote: true,
      createdAt: true,
      student: {
        select: {
          name: true,
          email: true,
          studentProfile: {
            select: {
              branch: true,
              gradYear: true,
              skills: true,
              bio: true,
              linkedinUrl: true,
              githubUrl: true,
            },
          },
        },
      },
      resume: { select: { id: true, fileName: true, deletedAt: true } },
    },
  });
  return sortOpenFirst(
    rows.map(({ student, resume, ...row }) => ({
      ...row,
      student: {
        name: student.name,
        email: student.email,
        branch: student.studentProfile?.branch ?? null,
        gradYear: student.studentProfile?.gradYear ?? null,
        skills: student.studentProfile?.skills ?? [],
        bio: student.studentProfile?.bio ?? null,
        linkedinUrl: student.studentProfile?.linkedinUrl ?? null,
        githubUrl: student.studentProfile?.githubUrl ?? null,
      },
      resume: { id: resume.id, fileName: resume.fileName, available: resume.deletedAt === null },
    })),
  );
}

/** Keeps the newest-first order within each group. */
function sortOpenFirst<T extends { status: ReferralStatus }>(rows: T[]): T[] {
  const open = rows.filter((row) => OPEN_STATUSES.includes(row.status));
  const closed = rows.filter((row) => !OPEN_STATUSES.includes(row.status));
  return [...open, ...closed];
}

/** Counts by status, for dashboards. */
export async function countRequests(
  actor: CurrentUser | null,
  client: DbClient = db,
): Promise<Record<ReferralStatus, number>> {
  const user = assertRole(actor, ["STUDENT", "ALUMNI"]);
  await expireWith(client);
  const groups = await client.referralRequest.groupBy({
    by: ["status"],
    where:
      user.role === "STUDENT"
        ? { studentId: user.id }
        : { alumniId: user.id, student: { deletedAt: null } },
    _count: { _all: true },
  });
  const counts: Record<ReferralStatus, number> = {
    PENDING: 0,
    ACCEPTED: 0,
    DECLINED: 0,
    REFERRED: 0,
    WITHDRAWN: 0,
    EXPIRED: 0,
  };
  for (const group of groups) counts[group.status] = group._count._all;
  return counts;
}

/** True if `alumniId` received a request with this resume that is not withdrawn or expired. */
export async function canAlumnusSeeResume(
  alumniId: string,
  resumeId: string,
  client: DbClient = db,
): Promise<boolean> {
  await expireWith(client);
  const request = await client.referralRequest.findFirst({
    where: { alumniId, resumeId, status: { notIn: HIDDEN_FROM_ALUMNUS } },
    select: { id: true },
  });
  return request !== null;
}

// ---------------------------------------------------------------------------
// Admin overview (read-only)

/** Waiting for the alumnus for longer than STALE_AFTER_DAYS. */
function staleWhere(now: Date): Prisma.ReferralRequestWhereInput {
  return { status: "PENDING", createdAt: { lt: new Date(now.getTime() - STALE_AFTER_DAYS * DAY) } };
}

export type AdminReferral = {
  id: string;
  status: ReferralStatus;
  company: string;
  roleTitle: string;
  jobUrl: string | null;
  message: string;
  responseNote: string | null;
  createdAt: Date;
  respondedAt: Date | null;
  closedAt: Date | null;
  /** Whole days since it was sent, for requests still waiting for the alumnus. */
  waitingDays: number | null;
  stale: boolean;
  student: { name: string | null; email: string };
  alumnus: { name: string | null; email: string };
  resume: { id: string; fileName: string; available: boolean };
};

export type AdminReferralPage = {
  entries: AdminReferral[];
  total: number;
  page: number;
  pageCount: number;
};

/** Every referral request, newest first, with the admin page's filters. Admins only. */
export async function listReferralsForAdmin(
  actor: CurrentUser | null,
  filter: AdminReferralFilter,
  deps: Pick<ReferralDeps, "db" | "now"> = defaultDeps(),
): Promise<AdminReferralPage> {
  assertRole(actor, ["ADMIN"]);
  await expireWith(deps.db, deps.now);
  const now = deps.now();
  const person = filter.person
    ? ({ contains: filter.person, mode: "insensitive" } as const)
    : undefined;
  const and: Prisma.ReferralRequestWhereInput[] = [];
  if (filter.status) and.push({ status: filter.status });
  if (filter.company) and.push({ company: { contains: filter.company, mode: "insensitive" } });
  if (filter.stale) and.push(staleWhere(now));
  if (person) {
    and.push({
      OR: [
        { student: { name: person } },
        { student: { email: person } },
        { alumnus: { name: person } },
        { alumnus: { email: person } },
      ],
    });
  }
  const where: Prisma.ReferralRequestWhereInput = and.length ? { AND: and } : {};

  const total = await deps.db.referralRequest.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / ADMIN_REFERRAL_PAGE_SIZE));
  const page = Math.min(filter.page, pageCount);
  const rows = await deps.db.referralRequest.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    skip: (page - 1) * ADMIN_REFERRAL_PAGE_SIZE,
    take: ADMIN_REFERRAL_PAGE_SIZE,
    select: {
      id: true,
      status: true,
      company: true,
      roleTitle: true,
      jobUrl: true,
      message: true,
      responseNote: true,
      createdAt: true,
      respondedAt: true,
      closedAt: true,
      student: { select: { name: true, email: true } },
      alumnus: { select: { name: true, email: true } },
      resume: { select: { id: true, fileName: true, deletedAt: true } },
    },
  });

  const staleBefore = now.getTime() - STALE_AFTER_DAYS * DAY;
  return {
    entries: rows.map(({ resume, ...row }) => ({
      ...row,
      waitingDays:
        row.status === "PENDING"
          ? Math.max(0, Math.floor((now.getTime() - row.createdAt.getTime()) / DAY))
          : null,
      stale: row.status === "PENDING" && row.createdAt.getTime() < staleBefore,
      resume: { id: resume.id, fileName: resume.fileName, available: resume.deletedAt === null },
    })),
    total,
    page,
    pageCount,
  };
}

export type ReferralStats = {
  byStatus: Record<ReferralStatus, number>;
  sentLastWeek: number;
  stale: number;
};

/** Totals for the admin page and dashboard. Admins only. */
export async function referralStats(
  actor: CurrentUser | null,
  deps: Pick<ReferralDeps, "db" | "now"> = defaultDeps(),
): Promise<ReferralStats> {
  assertRole(actor, ["ADMIN"]);
  await expireWith(deps.db, deps.now);
  const now = deps.now();
  const [groups, sentLastWeek, stale] = await Promise.all([
    deps.db.referralRequest.groupBy({ by: ["status"], _count: { _all: true } }),
    deps.db.referralRequest.count({
      where: { createdAt: { gte: new Date(now.getTime() - 7 * DAY) } },
    }),
    deps.db.referralRequest.count({ where: staleWhere(now) }),
  ]);
  const byStatus: Record<ReferralStatus, number> = {
    PENDING: 0,
    ACCEPTED: 0,
    DECLINED: 0,
    REFERRED: 0,
    WITHDRAWN: 0,
    EXPIRED: 0,
  };
  for (const group of groups) byStatus[group.status] = group._count._all;
  return { byStatus, sentLastWeek, stale };
}
