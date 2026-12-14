import { randomUUID } from "node:crypto";
import type { VerificationStatus } from "@/generated/prisma/enums";
import { collegeCodeEmail } from "@/emails/otp";
import { verificationResultEmail } from "@/emails/verification-result";
import { db, type DbClient } from "@/lib/db";
import { sendEmail as defaultSendEmail, type SendEmail } from "@/lib/email";
import { getEnv } from "@/lib/env";
import { generateOtp, hashOtp, OTP_MAX_ATTEMPTS, OTP_TTL_SECONDS, verifyOtp } from "@/lib/otp";
import { consumeRateLimit, minutesUntil, RATE_LIMITS } from "@/lib/rate-limit";
import { fail, isUniqueViolation, ok, type Result } from "@/lib/result";
import { collegeEmailSchema, otpCodeSchema, reviewDecisionSchema } from "@/lib/validation/auth";
import { assertRole, type CurrentUser } from "@/server/authz";

export type VerificationDeps = {
  db: DbClient;
  sendEmail: SendEmail;
  secret: string;
  appUrl: string;
  now: () => Date;
};

function defaultDeps(): VerificationDeps {
  const env = getEnv();
  return {
    db,
    sendEmail: defaultSendEmail,
    secret: env.AUTH_SECRET,
    appUrl: env.APP_URL,
    now: () => new Date(),
  };
}

const OPEN_STATUSES: VerificationStatus[] = ["PENDING_OTP", "PENDING_REVIEW"];
const CLAIMED_STATUSES: VerificationStatus[] = ["PENDING_REVIEW", "APPROVED"];
const EMAIL_TAKEN = "This college email is already linked to another account.";

function otpContext(requestId: string): string {
  return `college-verification:${requestId}`;
}

export type MyVerification = {
  status: VerificationStatus;
  collegeEmail: string;
  reviewNote: string | null;
  updatedAt: Date;
} | null;

/** The alumnus's latest verification request, for showing their progress. */
export async function getMyVerification(
  actor: CurrentUser | null,
  deps: Pick<VerificationDeps, "db"> = defaultDeps(),
): Promise<MyVerification> {
  const user = assertRole(actor, ["ALUMNI"]);
  return deps.db.verificationRequest.findFirst({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    select: { status: true, collegeEmail: true, reviewNote: true, updatedAt: true },
  });
}

/** Step 1: alumnus submits a college email; a code is emailed to it. */
export async function startCollegeVerification(
  actor: CurrentUser | null,
  rawCollegeEmail: unknown,
  deps: VerificationDeps = defaultDeps(),
): Promise<Result<{ collegeEmail: string }>> {
  const user = assertRole(actor, ["ALUMNI"]);
  const parsed = collegeEmailSchema.safeParse(rawCollegeEmail);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? "Invalid college email";
    return fail(message, { collegeEmail: message });
  }
  const collegeEmail = parsed.data;

  const latest = await deps.db.verificationRequest.findFirst({
    where: { userId: user.id, status: { in: [...OPEN_STATUSES, "APPROVED"] } },
    select: { id: true, status: true },
  });
  if (latest?.status === "APPROVED") return fail("Your alumni account is already verified.");
  if (latest?.status === "PENDING_REVIEW") {
    return fail("Your request is already waiting for an admin to review it.");
  }

  const taken = await deps.db.verificationRequest.findFirst({
    where: {
      collegeEmail: { equals: collegeEmail, mode: "insensitive" },
      status: { in: CLAIMED_STATUSES },
      userId: { not: user.id },
    },
    select: { id: true },
  });
  if (taken) return fail(EMAIL_TAKEN, { collegeEmail: EMAIL_TAKEN });

  const limit = await consumeRateLimit(
    `college-code:user:${user.id}`,
    RATE_LIMITS.collegeCodeByUser,
    deps.db,
  );
  if (!limit.allowed) {
    return fail(
      `Too many codes requested. Try again in ${minutesUntil(limit.retryAfterSeconds)} minutes.`,
    );
  }

  const code = generateOtp();
  const requestId = latest?.id ?? randomUUID();
  const otpFields = {
    collegeEmail,
    otpHash: hashOtp(code, otpContext(requestId), deps.secret),
    otpExpiresAt: new Date(deps.now().getTime() + OTP_TTL_SECONDS * 1000),
    otpAttempts: 0,
  };

  try {
    if (latest) {
      // Re-sending replaces the previous code and resets attempts.
      await deps.db.verificationRequest.update({ where: { id: latest.id }, data: otpFields });
    } else {
      await deps.db.verificationRequest.create({
        data: { id: requestId, userId: user.id, status: "PENDING_OTP", ...otpFields },
      });
    }
  } catch (error) {
    if (isUniqueViolation(error))
      return fail("A request is already in progress. Refresh the page.");
    throw error;
  }

  await deps.sendEmail(collegeCodeEmail(collegeEmail, code));
  return ok({ collegeEmail });
}

/** Step 2: alumnus enters the code; the request moves to the admin queue. */
export async function confirmCollegeCode(
  actor: CurrentUser | null,
  rawCode: unknown,
  deps: VerificationDeps = defaultDeps(),
): Promise<Result> {
  const user = assertRole(actor, ["ALUMNI"]);
  const parsed = otpCodeSchema.safeParse(rawCode);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? "Invalid code";
    return fail(message, { code: message });
  }

  const request = await deps.db.verificationRequest.findFirst({
    where: { userId: user.id, status: "PENDING_OTP" },
  });
  if (!request?.otpHash || !request.otpExpiresAt) {
    return fail("Enter your college email first to get a code.");
  }
  if (request.otpExpiresAt.getTime() < deps.now().getTime()) {
    return fail("This code has expired. Request a new one.");
  }

  // Claim an attempt atomically *before* checking, so parallel guesses
  // cannot exceed the limit.
  const claimed = await deps.db.verificationRequest.updateMany({
    where: { id: request.id, status: "PENDING_OTP", otpAttempts: { lt: OTP_MAX_ATTEMPTS } },
    data: { otpAttempts: { increment: 1 } },
  });
  if (claimed.count !== 1) {
    return fail("Too many wrong codes. Request a new code.");
  }

  if (!verifyOtp(parsed.data, otpContext(request.id), request.otpHash, deps.secret)) {
    const left = OTP_MAX_ATTEMPTS - (request.otpAttempts + 1);
    const message =
      left > 0
        ? `That code is wrong. ${left} ${left === 1 ? "attempt" : "attempts"} left.`
        : "That code is wrong. Request a new code.";
    return fail(message, { code: message });
  }

  try {
    const moved = await deps.db.verificationRequest.updateMany({
      where: { id: request.id, status: "PENDING_OTP" },
      data: { status: "PENDING_REVIEW", otpHash: null, otpExpiresAt: null },
    });
    if (moved.count !== 1) return fail("This request has changed. Refresh the page.");
  } catch (error) {
    if (isUniqueViolation(error)) return fail(EMAIL_TAKEN);
    throw error;
  }
  return ok();
}

export type PendingVerification = {
  id: string;
  collegeEmail: string;
  createdAt: Date;
  user: { id: string; email: string; name: string | null; createdAt: Date };
};

/** Admin queue: requests whose college email is confirmed, oldest first. */
export async function listPendingVerifications(
  actor: CurrentUser | null,
  deps: Pick<VerificationDeps, "db"> = defaultDeps(),
): Promise<PendingVerification[]> {
  assertRole(actor, ["ADMIN"]);
  return deps.db.verificationRequest.findMany({
    where: { status: "PENDING_REVIEW" },
    orderBy: { createdAt: "asc" },
    take: 100,
    select: {
      id: true,
      collegeEmail: true,
      createdAt: true,
      user: { select: { id: true, email: true, name: true, createdAt: true } },
    },
  });
}

/** Admin approves or rejects (with a reason). The alumnus is emailed either way. */
export async function reviewVerification(
  actor: CurrentUser | null,
  rawDecision: unknown,
  deps: VerificationDeps = defaultDeps(),
): Promise<Result<{ status: "APPROVED" | "REJECTED" }>> {
  const admin = assertRole(actor, ["ADMIN"]);
  const parsed = reviewDecisionSchema.safeParse(rawDecision);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const message = issue?.message ?? "Invalid decision";
    return fail(message, issue?.path[0] === "note" ? { note: message } : undefined);
  }
  const decision = parsed.data;
  const status = decision.decision === "APPROVE" ? "APPROVED" : "REJECTED";

  // Only a request still under review can be decided, so two admins cannot
  // both decide the same request.
  const updated = await deps.db.verificationRequest.updateMany({
    where: { id: decision.requestId, status: "PENDING_REVIEW" },
    data: {
      status,
      reviewedById: admin.id,
      reviewedAt: deps.now(),
      reviewNote: decision.decision === "REJECT" ? decision.note : null,
    },
  });
  if (updated.count !== 1) return fail("This request was already reviewed or no longer exists.");

  const request = await deps.db.verificationRequest.findUnique({
    where: { id: decision.requestId },
    select: { user: { select: { email: true } } },
  });
  if (request) {
    const result =
      decision.decision === "APPROVE"
        ? ({ approved: true } as const)
        : ({ approved: false, note: decision.note } as const);
    try {
      await deps.sendEmail(verificationResultEmail(request.user.email, result, deps.appUrl));
    } catch (error) {
      // The decision is saved; a failed notification must not undo it.
      console.error("Failed to send verification result email", error);
    }
  }
  return ok({ status });
}
