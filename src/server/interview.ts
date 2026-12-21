import type { Prisma } from "@/generated/prisma/client";
import type { InterviewStatus, InterviewType, Role } from "@/generated/prisma/enums";
import {
  interviewBookedEmail,
  interviewCancelledEmail,
  interviewFeedbackEmail,
} from "@/emails/interview";
import { db, type DbClient } from "@/lib/db";
import { sendEmail as defaultSendEmail, type SendEmail } from "@/lib/email";
import { getEnv } from "@/lib/env";
import { fail, fieldErrorsFrom, isUniqueViolation, ok, type Result } from "@/lib/result";
import {
  bookInterviewSchema,
  cancelInterviewSchema,
  interviewFeedbackSchema,
  interviewSlotSchema,
} from "@/lib/validation/interview";
import { assertRole, type CurrentUser, isApprovedAlumni } from "@/server/authz";

export type InterviewDeps = {
  db: DbClient;
  sendEmail: SendEmail;
  appUrl: string;
  now: () => Date;
};

function defaultDeps(): InterviewDeps {
  return { db, sendEmail: defaultSendEmail, appUrl: getEnv().APP_URL, now: () => new Date() };
}

/** A student may have this many upcoming interviews in total... */
export const MAX_UPCOMING_INTERVIEWS = 2;
/** ...and this many with any one alumnus. */
export const MAX_UPCOMING_PER_ALUMNUS = 1;
/** Students can book a slot until this long before it starts. */
export const BOOKING_CUTOFF_MINUTES = 60;
/** Free future slots an alumnus can have at once. */
export const MAX_OPEN_SLOTS = 30;
/** Lists show the most recent interviews only. */
export const LIST_LIMIT = 100;

const MINUTE = 60 * 1000;
const UUID = /^[0-9a-f-]{36}$/i;
const NOT_AVAILABLE = "This alumnus is not offering mock interviews right now.";

/** Bookings that hold their slot. A cancelled one frees it. */
const ACTIVE: Prisma.MockInterviewWhereInput = { status: { not: "CANCELLED" } };

async function sendSafely(send: SendEmail, message: Parameters<SendEmail>[0], what: string) {
  try {
    await send(message);
  } catch (error) {
    // The change is saved; a failed notification must not undo it.
    console.error(`Failed to send ${what} email`, error);
  }
}

/** Serialises work on one key until the transaction ends. */
async function lock(tx: Prisma.TransactionClient, key: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
}

/** An approved alumnus with a profile who offers mock interviews. Null otherwise. */
async function findInterviewer(client: Prisma.TransactionClient | DbClient, alumniId: string) {
  return client.alumniProfile.findFirst({
    where: {
      userId: alumniId,
      openToInterviews: true,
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

/** Upcoming bookings of a student: not yet started and not cancelled or marked. */
function upcomingOf(studentId: string, now: Date): Prisma.MockInterviewWhereInput {
  return { studentId, status: "BOOKED", slot: { startsAt: { gt: now } } };
}

// ---------------------------------------------------------------------------
// Slots (alumni)

/** An alumnus adds a time students can book. */
export async function createSlot(
  actor: CurrentUser | null,
  raw: unknown,
  deps: Pick<InterviewDeps, "db" | "now"> = defaultDeps(),
): Promise<Result<{ id: string }>> {
  const alumnus = assertRole(actor, ["ALUMNI"]);
  const now = deps.now();
  const parsed = interviewSlotSchema(now).safeParse(raw);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrorsFrom(parsed.error.issues));
  }
  const { startsAt, durationMin, meetingUrl } = parsed.data;
  const endsAt = new Date(startsAt.getTime() + durationMin * MINUTE);

  const [approved, profile] = await Promise.all([
    isApprovedAlumni(alumnus.id, deps.db),
    deps.db.alumniProfile.findUnique({ where: { userId: alumnus.id }, select: { userId: true } }),
  ]);
  if (!approved) return fail("Your alumni account is not verified yet.");
  if (!profile) return fail("Fill in your profile before adding interview times.");

  return deps.db.$transaction(async (tx) => {
    // One alumnus adds one slot at a time, so two tabs cannot add overlapping slots.
    await lock(tx, `interview-slots:${alumnus.id}`);
    const live = { alumniId: alumnus.id, deletedAt: null };
    const [overlapping, open] = await Promise.all([
      tx.interviewSlot.count({
        where: { ...live, startsAt: { lt: endsAt }, endsAt: { gt: startsAt } },
      }),
      tx.interviewSlot.count({
        where: { ...live, startsAt: { gt: now }, interviews: { none: ACTIVE } },
      }),
    ]);
    if (overlapping > 0) {
      return fail("Check the highlighted fields.", {
        startsAt: "This overlaps another of your interview times",
      });
    }
    if (open >= MAX_OPEN_SLOTS) {
      return fail(`You can have ${MAX_OPEN_SLOTS} free times at once. Remove one to add another.`);
    }
    const slot = await tx.interviewSlot.create({
      data: { alumniId: alumnus.id, startsAt, endsAt, meetingUrl },
      select: { id: true },
    });
    return ok({ id: slot.id });
  });
}

/** An alumnus removes a free slot. A booked slot must be cancelled instead. */
export async function deleteSlot(
  actor: CurrentUser | null,
  slotId: unknown,
  deps: Pick<InterviewDeps, "db" | "now"> = defaultDeps(),
): Promise<Result> {
  const alumnus = assertRole(actor, ["ALUMNI"]);
  if (typeof slotId !== "string" || !UUID.test(slotId)) return fail("This time no longer exists.");
  const now = deps.now();
  return deps.db.$transaction(async (tx) => {
    // Row lock shared with bookInterview, so a booking cannot land on a slot being removed.
    await tx.$queryRaw`SELECT id FROM interview_slots WHERE id = ${slotId}::uuid FOR UPDATE`;
    const updated = await tx.interviewSlot.updateMany({
      where: { id: slotId, alumniId: alumnus.id, deletedAt: null, interviews: { none: ACTIVE } },
      data: { deletedAt: now },
    });
    if (updated.count !== 1) {
      return fail("This time is booked or no longer exists. Cancel the interview instead.");
    }
    return ok();
  });
}

export type MySlot = {
  id: string;
  startsAt: Date;
  endsAt: Date;
  meetingUrl: string;
  booking: { studentName: string | null; type: InterviewType } | null;
};

/** An alumnus's slots that have not ended yet, soonest first. */
export async function listMySlots(
  actor: CurrentUser | null,
  deps: Pick<InterviewDeps, "db" | "now"> = defaultDeps(),
): Promise<MySlot[]> {
  const alumnus = assertRole(actor, ["ALUMNI"]);
  const rows = await deps.db.interviewSlot.findMany({
    where: { alumniId: alumnus.id, deletedAt: null, endsAt: { gt: deps.now() } },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    take: LIST_LIMIT,
    select: {
      id: true,
      startsAt: true,
      endsAt: true,
      meetingUrl: true,
      interviews: {
        where: ACTIVE,
        take: 1,
        select: { type: true, student: { select: { name: true } } },
      },
    },
  });
  return rows.map(({ interviews, ...slot }) => {
    const booking = interviews[0];
    return {
      ...slot,
      booking: booking ? { studentName: booking.student.name, type: booking.type } : null,
    };
  });
}

// ---------------------------------------------------------------------------
// Booking (students)

export type BookingContext =
  | { ok: false; reason: "NOT_AVAILABLE" }
  | {
      ok: true;
      alumnus: { id: string; name: string | null; company: string; jobTitle: string };
      /** Why the student cannot book yet, if anything. */
      blocker: "NO_PROFILE" | "ALREADY_BOOKED" | "TOO_MANY_UPCOMING" | null;
      slots: { id: string; startsAt: Date; endsAt: Date }[];
    };

/** Free slots a student can still book: not deleted, not taken, not too close to starting. */
function bookableSlots(alumniId: string, now: Date): Prisma.InterviewSlotWhereInput {
  return {
    alumniId,
    deletedAt: null,
    startsAt: { gte: new Date(now.getTime() + BOOKING_CUTOFF_MINUTES * MINUTE) },
    interviews: { none: ACTIVE },
  };
}

/** What the booking page needs before showing the form. */
export async function getBookingContext(
  actor: CurrentUser | null,
  alumniId: string,
  deps: Pick<InterviewDeps, "db" | "now"> = defaultDeps(),
): Promise<BookingContext> {
  const student = assertRole(actor, ["STUDENT"]);
  if (!UUID.test(alumniId)) return { ok: false, reason: "NOT_AVAILABLE" };
  const interviewer = await findInterviewer(deps.db, alumniId);
  if (!interviewer) return { ok: false, reason: "NOT_AVAILABLE" };
  const now = deps.now();

  const [profile, withThis, total, slots] = await Promise.all([
    deps.db.studentProfile.findUnique({ where: { userId: student.id }, select: { userId: true } }),
    deps.db.mockInterview.count({ where: { ...upcomingOf(student.id, now), alumniId } }),
    deps.db.mockInterview.count({ where: upcomingOf(student.id, now) }),
    deps.db.interviewSlot.findMany({
      where: bookableSlots(alumniId, now),
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      take: LIST_LIMIT,
      select: { id: true, startsAt: true, endsAt: true },
    }),
  ]);

  const blocker = !profile
    ? "NO_PROFILE"
    : withThis >= MAX_UPCOMING_PER_ALUMNUS
      ? "ALREADY_BOOKED"
      : total >= MAX_UPCOMING_INTERVIEWS
        ? "TOO_MANY_UPCOMING"
        : null;

  return {
    ok: true,
    alumnus: {
      id: interviewer.userId,
      name: interviewer.user.name,
      company: interviewer.company,
      jobTitle: interviewer.jobTitle,
    },
    blocker,
    slots,
  };
}

/** A student books a free slot. Confirmed at once, and both sides get an email. */
export async function bookInterview(
  actor: CurrentUser | null,
  raw: unknown,
  deps: InterviewDeps = defaultDeps(),
): Promise<Result<{ id: string }>> {
  const student = assertRole(actor, ["STUDENT"]);
  const parsed = bookInterviewSchema.safeParse(raw);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrorsFrom(parsed.error.issues));
  }
  const input = parsed.data;
  const now = deps.now();

  const profile = await deps.db.studentProfile.findUnique({
    where: { userId: student.id },
    select: { user: { select: { name: true, email: true } } },
  });
  if (!profile) return fail("Fill in your profile before booking a mock interview.");

  let outcome: Result<{
    id: string;
    slot: { startsAt: Date; endsAt: Date; meetingUrl: string };
    alumnus: { name: string | null; email: string };
  }>;
  try {
    outcome = await deps.db.$transaction(async (tx) => {
      // The student's bookings are counted and created one at a time, so the limits hold
      // even with two tabs; the slot row lock stops two students taking one slot.
      await lock(tx, `interview-student:${student.id}`);
      await tx.$queryRaw`SELECT id FROM interview_slots WHERE id = ${input.slotId}::uuid FOR UPDATE`;

      const slot = await tx.interviewSlot.findUnique({
        where: { id: input.slotId },
        select: {
          alumniId: true,
          startsAt: true,
          endsAt: true,
          meetingUrl: true,
          deletedAt: true,
          interviews: { where: ACTIVE, select: { id: true } },
        },
      });
      if (!slot || slot.deletedAt) return fail("This time is no longer available.");
      const interviewer = await findInterviewer(tx, slot.alumniId);
      if (!interviewer) return fail(NOT_AVAILABLE);
      if (slot.interviews.length > 0) {
        return fail("Someone else just booked this time. Choose another.");
      }
      if (slot.startsAt.getTime() < now.getTime() + BOOKING_CUTOFF_MINUTES * MINUTE) {
        return fail(
          `Times can be booked until ${BOOKING_CUTOFF_MINUTES} minutes before they start. Choose another.`,
        );
      }

      const [withThis, total] = await Promise.all([
        tx.mockInterview.count({
          where: { ...upcomingOf(student.id, now), alumniId: slot.alumniId },
        }),
        tx.mockInterview.count({ where: upcomingOf(student.id, now) }),
      ]);
      if (withThis >= MAX_UPCOMING_PER_ALUMNUS) {
        return fail("You already have an upcoming interview with this alumnus.");
      }
      if (total >= MAX_UPCOMING_INTERVIEWS) {
        return fail(
          `You can have ${MAX_UPCOMING_INTERVIEWS} upcoming interviews at a time. Cancel one or wait until one has taken place.`,
        );
      }

      const created = await tx.mockInterview.create({
        data: {
          slotId: input.slotId,
          studentId: student.id,
          alumniId: slot.alumniId,
          type: input.type,
          focusNote: input.focusNote ?? null,
        },
        select: { id: true },
      });
      return ok({
        id: created.id,
        slot: { startsAt: slot.startsAt, endsAt: slot.endsAt, meetingUrl: slot.meetingUrl },
        alumnus: { name: interviewer.user.name, email: interviewer.user.email },
      });
    });
  } catch (error) {
    // Backstop for the partial unique index (one active booking per slot).
    if (isUniqueViolation(error))
      return fail("Someone else just booked this time. Choose another.");
    throw error;
  }
  if (!outcome.ok) return outcome;

  const { slot, alumnus } = outcome.data;
  const shared = {
    startsAt: slot.startsAt,
    endsAt: slot.endsAt,
    type: input.type,
    meetingUrl: slot.meetingUrl,
    focusNote: input.focusNote,
  };
  await sendSafely(
    deps.sendEmail,
    interviewBookedEmail(
      alumnus.email,
      { ...shared, recipient: "ALUMNI", otherName: profile.user.name ?? "A student" },
      deps.appUrl,
    ),
    "interview booked (alumnus)",
  );
  await sendSafely(
    deps.sendEmail,
    interviewBookedEmail(
      profile.user.email,
      { ...shared, recipient: "STUDENT", otherName: alumnus.name ?? "the alumnus" },
      deps.appUrl,
    ),
    "interview booked (student)",
  );
  return ok({ id: outcome.data.id });
}

// ---------------------------------------------------------------------------
// Cancelling and marking

/**
 * The student or the alumnus cancels a booked interview before it starts. A student's
 * cancellation frees the slot for others; an alumnus's removes the slot too.
 */
export async function cancelInterview(
  actor: CurrentUser | null,
  raw: unknown,
  deps: InterviewDeps = defaultDeps(),
): Promise<Result> {
  const user = assertRole(actor, ["STUDENT", "ALUMNI"]);
  const parsed = cancelInterviewSchema.safeParse(raw);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrorsFrom(parsed.error.issues));
  }
  const { interviewId, reason } = parsed.data;
  const now = deps.now();
  const mine = user.role === "STUDENT" ? { studentId: user.id } : { alumniId: user.id };

  const cancelled = await deps.db.$transaction(async (tx) => {
    // The status check sits in the WHERE clause, so a double click cannot cancel twice.
    const updated = await tx.mockInterview.updateMany({
      where: { id: interviewId, ...mine, status: "BOOKED", slot: { startsAt: { gt: now } } },
      data: {
        status: "CANCELLED",
        cancelledBy: user.role as Role,
        cancelReason: reason ?? null,
        cancelledAt: now,
      },
    });
    if (updated.count !== 1) return null;
    const interview = await tx.mockInterview.findUniqueOrThrow({
      where: { id: interviewId },
      select: {
        slotId: true,
        slot: { select: { startsAt: true, endsAt: true } },
        student: { select: { name: true, email: true } },
        alumnus: { select: { name: true, email: true } },
      },
    });
    if (user.role === "ALUMNI") {
      await tx.interviewSlot.update({ where: { id: interview.slotId }, data: { deletedAt: now } });
    }
    return interview;
  });
  if (!cancelled) {
    return fail("This interview has already started, been cancelled or no longer exists.");
  }

  const [by, other] =
    user.role === "STUDENT"
      ? [cancelled.student, cancelled.alumnus]
      : [cancelled.alumnus, cancelled.student];
  await sendSafely(
    deps.sendEmail,
    interviewCancelledEmail(
      other.email,
      {
        startsAt: cancelled.slot.startsAt,
        endsAt: cancelled.slot.endsAt,
        byName: by.name ?? (user.role === "STUDENT" ? "The student" : "The alumnus"),
        reason,
      },
      deps.appUrl,
    ),
    "interview cancelled",
  );
  return ok();
}

/** The alumnus marks an interview that has started as completed, with feedback. */
export async function submitInterviewFeedback(
  actor: CurrentUser | null,
  raw: unknown,
  deps: InterviewDeps = defaultDeps(),
): Promise<Result> {
  const alumnus = assertRole(actor, ["ALUMNI"]);
  const parsed = interviewFeedbackSchema.safeParse(raw);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrorsFrom(parsed.error.issues));
  }
  const { interviewId, ...feedback } = parsed.data;
  const now = deps.now();

  const updated = await deps.db.mockInterview.updateMany({
    where: {
      id: interviewId,
      alumniId: alumnus.id,
      status: "BOOKED",
      slot: { startsAt: { lte: now } },
    },
    data: { status: "COMPLETED", markedAt: now, ...feedback },
  });
  if (updated.count !== 1) {
    return fail("This interview has not started yet, was already marked or no longer exists.");
  }

  const interview = await deps.db.mockInterview.findUnique({
    where: { id: interviewId },
    select: {
      slot: { select: { startsAt: true, endsAt: true } },
      student: { select: { email: true } },
      alumnus: { select: { name: true } },
    },
  });
  if (interview) {
    await sendSafely(
      deps.sendEmail,
      interviewFeedbackEmail(
        interview.student.email,
        {
          startsAt: interview.slot.startsAt,
          endsAt: interview.slot.endsAt,
          alumnusName: interview.alumnus.name ?? "The alumnus",
        },
        deps.appUrl,
      ),
      "interview feedback",
    );
  }
  return ok();
}

/** The alumnus marks that the student did not turn up. */
export async function markInterviewNoShow(
  actor: CurrentUser | null,
  interviewId: unknown,
  deps: Pick<InterviewDeps, "db" | "now"> = defaultDeps(),
): Promise<Result> {
  const alumnus = assertRole(actor, ["ALUMNI"]);
  if (typeof interviewId !== "string" || !UUID.test(interviewId)) {
    return fail("This interview no longer exists.");
  }
  const now = deps.now();
  const updated = await deps.db.mockInterview.updateMany({
    where: {
      id: interviewId,
      alumniId: alumnus.id,
      status: "BOOKED",
      slot: { startsAt: { lte: now } },
    },
    data: { status: "NO_SHOW", markedAt: now },
  });
  if (updated.count !== 1) {
    return fail("This interview has not started yet, was already marked or no longer exists.");
  }
  return ok();
}

// ---------------------------------------------------------------------------
// Lists

export type InterviewItem = {
  id: string;
  status: InterviewStatus;
  type: InterviewType;
  focusNote: string | null;
  startsAt: Date;
  endsAt: Date;
  meetingUrl: string;
  /** Booked and not started: can still be cancelled. */
  upcoming: boolean;
  /** Booked and started: waiting for the alumnus to mark it. */
  awaitingOutcome: boolean;
  cancelledBy: Role | null;
  cancelReason: string | null;
  feedback: {
    communication: number;
    problemSolving: number;
    technical: number;
    notes: string;
  } | null;
  /** The other person: the alumnus for a student, the student for an alumnus. */
  other: { name: string | null; email: string; detail: string | null };
};

/**
 * The signed-in user's interviews: upcoming first (soonest first), then the rest (newest
 * first). Alumni do not see bookings by students whose accounts were deleted.
 */
export async function listMyInterviews(
  actor: CurrentUser | null,
  deps: Pick<InterviewDeps, "db" | "now"> = defaultDeps(),
): Promise<InterviewItem[]> {
  const user = assertRole(actor, ["STUDENT", "ALUMNI"]);
  const now = deps.now();
  const rows = await deps.db.mockInterview.findMany({
    where:
      user.role === "STUDENT"
        ? { studentId: user.id }
        : { alumniId: user.id, student: { deletedAt: null } },
    orderBy: [{ slot: { startsAt: "desc" } }, { id: "asc" }],
    take: LIST_LIMIT,
    select: {
      id: true,
      status: true,
      type: true,
      focusNote: true,
      cancelledBy: true,
      cancelReason: true,
      ratingCommunication: true,
      ratingProblemSolving: true,
      ratingTechnical: true,
      feedbackNotes: true,
      slot: { select: { startsAt: true, endsAt: true, meetingUrl: true } },
      student: {
        select: { name: true, email: true, studentProfile: { select: { branch: true } } },
      },
      alumnus: {
        select: {
          name: true,
          email: true,
          alumniProfile: { select: { jobTitle: true, company: true } },
        },
      },
    },
  });

  const items = rows.map((row): InterviewItem => {
    const started = row.slot.startsAt <= now;
    const other =
      user.role === "STUDENT"
        ? {
            name: row.alumnus.name,
            email: row.alumnus.email,
            detail: row.alumnus.alumniProfile
              ? `${row.alumnus.alumniProfile.jobTitle} at ${row.alumnus.alumniProfile.company}`
              : null,
          }
        : {
            name: row.student.name,
            email: row.student.email,
            detail: row.student.studentProfile?.branch ?? null,
          };
    const hasFeedback =
      row.status === "COMPLETED" &&
      row.ratingCommunication !== null &&
      row.ratingProblemSolving !== null &&
      row.ratingTechnical !== null &&
      row.feedbackNotes !== null;
    return {
      id: row.id,
      status: row.status,
      type: row.type,
      focusNote: row.focusNote,
      startsAt: row.slot.startsAt,
      endsAt: row.slot.endsAt,
      meetingUrl: row.slot.meetingUrl,
      upcoming: row.status === "BOOKED" && !started,
      awaitingOutcome: row.status === "BOOKED" && started,
      cancelledBy: row.cancelledBy,
      cancelReason: row.cancelReason,
      feedback: hasFeedback
        ? {
            communication: row.ratingCommunication!,
            problemSolving: row.ratingProblemSolving!,
            technical: row.ratingTechnical!,
            notes: row.feedbackNotes!,
          }
        : null,
      other,
    };
  });

  const upcoming = items.filter((item) => item.upcoming).reverse();
  const rest = items.filter((item) => !item.upcoming);
  return [...upcoming, ...rest];
}

export type InterviewCounts = { upcoming: number; awaitingOutcome: number; completed: number };

/** Counts for the dashboard. */
export async function countInterviews(
  actor: CurrentUser | null,
  deps: Pick<InterviewDeps, "db" | "now"> = defaultDeps(),
): Promise<InterviewCounts> {
  const user = assertRole(actor, ["STUDENT", "ALUMNI"]);
  const now = deps.now();
  const mine: Prisma.MockInterviewWhereInput =
    user.role === "STUDENT"
      ? { studentId: user.id }
      : { alumniId: user.id, student: { deletedAt: null } };
  const [upcoming, awaitingOutcome, completed] = await Promise.all([
    deps.db.mockInterview.count({
      where: { ...mine, status: "BOOKED", slot: { startsAt: { gt: now } } },
    }),
    deps.db.mockInterview.count({
      where: { ...mine, status: "BOOKED", slot: { startsAt: { lte: now } } },
    }),
    deps.db.mockInterview.count({ where: { ...mine, status: "COMPLETED" } }),
  ]);
  return { upcoming, awaitingOutcome, completed };
}
