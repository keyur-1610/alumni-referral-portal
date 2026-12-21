import { beforeEach, describe, expect, it } from "vitest";
import type { EmailMessage } from "@/lib/email";
import { formatTimeRange, parseLocalDateTime, toLocalInputValue } from "@/lib/time";
import { interviewFeedbackSchema, interviewSlotSchema } from "@/lib/validation/interview";
import { AuthzError, type CurrentUser } from "@/server/authz";
import {
  bookInterview,
  cancelInterview,
  countInterviews,
  createSlot,
  deleteSlot,
  getBookingContext,
  type InterviewDeps,
  listMyInterviews,
  listMySlots,
  markInterviewNoShow,
  submitInterviewFeedback,
} from "@/server/interview";
import { saveAlumniProfile, searchAlumni } from "@/server/profile";
import { createUser, db, resetDb } from "../support/db";

// 11:30 IST on Sunday 10 January 2027.
const START = new Date("2027-01-10T06:00:00Z");
let clock: Date;
let sent: EmailMessage[];
let deps: InterviewDeps;

beforeEach(async () => {
  await resetDb();
  clock = START;
  sent = [];
  deps = {
    db,
    sendEmail: async (message) => {
      sent.push(message);
    },
    appUrl: "http://localhost:3000",
    now: () => clock,
  };
});

let enrollment = 2000000000000;
let names = 0;

async function student(options: { profile?: boolean } = {}): Promise<CurrentUser> {
  const user = await createUser({ role: "STUDENT" });
  names += 1;
  await db.user.update({ where: { id: user.id }, data: { name: `Student ${names}` } });
  if (options.profile !== false) {
    await db.studentProfile.create({
      data: { userId: user.id, branch: "Information Technology", gradYear: 2027, skills: [] },
    });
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
        openToInterviews: options.open !== false,
      },
    });
  }
  return user;
}

const MEET = "https://meet.example.com/abc-defg-hij";

/** Adds a slot at `local` (IST, "YYYY-MM-DDTHH:mm") and returns its id. */
async function slot(owner: CurrentUser, local: string, durationMin = 45): Promise<string> {
  const result = await createSlot(owner, { startsAt: local, durationMin, meetingUrl: MEET }, deps);
  if (!result.ok) throw new Error(`${result.error} ${JSON.stringify(result.fieldErrors)}`);
  return result.data.id;
}

async function book(who: CurrentUser, slotId: string, extra: Record<string, unknown> = {}) {
  const result = await bookInterview(who, { slotId, type: "TECHNICAL", ...extra }, deps);
  if (!result.ok) throw new Error(result.error);
  return result.data.id;
}

const feedback = (interviewId: string, overrides: Record<string, unknown> = {}) => ({
  interviewId,
  ratingCommunication: "4",
  ratingProblemSolving: "3",
  ratingTechnical: "5",
  feedbackNotes: "Clear thinking. Practise talking through edge cases before coding.",
  ...overrides,
});

describe("time helpers", () => {
  it("reads datetime-local values as IST", () => {
    expect(parseLocalDateTime("2027-01-10T18:30")?.toISOString()).toBe("2027-01-10T13:00:00.000Z");
  });

  it.each(["2027-02-31T10:00", "2027-01-10 18:30", "2027-01-10T25:00", "", "tomorrow"])(
    "rejects %j",
    (value) => {
      expect(parseLocalDateTime(value)).toBeNull();
    },
  );

  it("formats in IST, the same on any machine", () => {
    const start = new Date("2027-01-10T13:00:00Z");
    expect(toLocalInputValue(start)).toBe("2027-01-10T18:30");
    const text = formatTimeRange(start, new Date("2027-01-10T13:45:00Z"));
    expect(text).toContain("10 Jan 2027");
    expect(text).toMatch(/6:30 pm to 7:15 pm IST$/i);
  });
});

describe("slot validation", () => {
  const schema = interviewSlotSchema(START);
  const valid = { startsAt: "2027-01-11T10:00", durationMin: "45", meetingUrl: MEET };

  it("accepts a valid slot and adds https:// to a bare link", () => {
    const parsed = schema.parse({ ...valid, meetingUrl: "zoom.us/j/123" });
    expect(parsed.meetingUrl).toBe("https://zoom.us/j/123");
    expect(parsed.durationMin).toBe(45);
  });

  it.each([
    ["less than 2 hours ahead", { startsAt: "2027-01-10T13:00" }, "startsAt"],
    ["more than 30 days ahead", { startsAt: "2027-02-10T12:00" }, "startsAt"],
    ["an odd length", { durationMin: "50" }, "durationMin"],
    ["an http link", { meetingUrl: "http://meet.example.com/x" }, "meetingUrl"],
    ["no link", { meetingUrl: "" }, "meetingUrl"],
  ])("rejects %s", (_label, overrides, field) => {
    const result = schema.safeParse({ ...valid, ...overrides });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path[0]).toBe(field);
  });

  it("rejects ratings outside 1 to 5 and short feedback", () => {
    const id = "00000000-0000-4000-8000-000000000000";
    for (const value of ["0", "6", "", "2.5"]) {
      expect(
        interviewFeedbackSchema.safeParse(feedback(id, { ratingTechnical: value })).success,
      ).toBe(false);
    }
    expect(
      interviewFeedbackSchema.safeParse(feedback(id, { feedbackNotes: "Good job" })).success,
    ).toBe(false);
  });
});

describe("createSlot", () => {
  it("adds a slot for a verified alumnus", async () => {
    const a = await alumnus();
    const id = await slot(a, "2027-01-11T10:00", 30);
    const row = await db.interviewSlot.findUniqueOrThrow({ where: { id } });
    expect(row.startsAt.toISOString()).toBe("2027-01-11T04:30:00.000Z");
    expect(row.endsAt.toISOString()).toBe("2027-01-11T05:00:00.000Z");
    expect(row.meetingUrl).toBe(MEET);
  });

  it("needs a verified alumnus with a profile", async () => {
    const input = { startsAt: "2027-01-11T10:00", durationMin: 45, meetingUrl: MEET };
    expect(await createSlot(await alumnus({ approved: false }), input, deps)).toMatchObject({
      ok: false,
      error: "Your alumni account is not verified yet.",
    });
    expect((await createSlot(await alumnus({ profile: false }), input, deps)).ok).toBe(false);
    await expect(createSlot(await student(), input, deps)).rejects.toBeInstanceOf(AuthzError);
  });

  it("refuses overlapping slots but allows back-to-back ones", async () => {
    const a = await alumnus();
    await slot(a, "2027-01-11T10:00", 60);
    const overlap = await createSlot(
      a,
      { startsAt: "2027-01-11T10:30", durationMin: 30, meetingUrl: MEET },
      deps,
    );
    expect(overlap).toMatchObject({ ok: false, fieldErrors: { startsAt: expect.any(String) } });
    await slot(a, "2027-01-11T11:00", 30);
    await slot(a, "2027-01-11T09:15", 45);
  });

  it("ignores removed slots and other alumni when checking overlaps", async () => {
    const a = await alumnus();
    const b = await alumnus();
    const id = await slot(a, "2027-01-11T10:00");
    expect((await deleteSlot(a, id, deps)).ok).toBe(true);
    await slot(a, "2027-01-11T10:00");
    await slot(b, "2027-01-11T10:00");
  });

  it("does not create overlapping slots when two arrive at once", async () => {
    const a = await alumnus();
    const results = await Promise.all(
      ["2027-01-11T10:00", "2027-01-11T10:15", "2027-01-11T10:30"].map((startsAt) =>
        createSlot(a, { startsAt, durationMin: 60, meetingUrl: MEET }, deps),
      ),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await db.interviewSlot.count()).toBe(1);
  });
});

describe("deleteSlot", () => {
  it("removes a free slot of one's own only", async () => {
    const a = await alumnus();
    const other = await alumnus();
    const id = await slot(a, "2027-01-11T10:00");
    expect((await deleteSlot(other, id, deps)).ok).toBe(false);
    expect((await deleteSlot(a, id, deps)).ok).toBe(true);
    expect((await deleteSlot(a, id, deps)).ok).toBe(false);
    expect(await listMySlots(a, deps)).toEqual([]);
  });

  it("refuses a booked slot", async () => {
    const a = await alumnus();
    const id = await slot(a, "2027-01-11T10:00");
    await book(await student(), id);
    expect((await deleteSlot(a, id, deps)).ok).toBe(false);
    const [mine] = await listMySlots(a, deps);
    expect(mine?.booking).toMatchObject({ type: "TECHNICAL" });
  });

  it("rejects ids that are not uuids", async () => {
    expect((await deleteSlot(await alumnus(), "../x", deps)).ok).toBe(false);
  });
});

describe("getBookingContext", () => {
  it("lists only free slots that can still be booked, soonest first", async () => {
    const a = await alumnus();
    const later = await slot(a, "2027-01-12T10:00");
    const soon = await slot(a, "2027-01-10T14:00");
    const taken = await slot(a, "2027-01-11T10:00");
    const removed = await slot(a, "2027-01-13T10:00");
    await book(await student(), taken);
    await deleteSlot(a, removed, deps);

    const s = await student();
    let context = await getBookingContext(s, a.id, deps);
    expect(context.ok && context.slots.map((x) => x.id)).toEqual([soon, later]);

    // 13:30 IST: the 14:00 slot is inside the one-hour booking cutoff.
    clock = new Date("2027-01-10T08:00:00Z");
    context = await getBookingContext(s, a.id, deps);
    expect(context.ok && context.slots.map((x) => x.id)).toEqual([later]);
  });

  it("is not available for alumni who do not offer interviews", async () => {
    const s = await student();
    for (const a of [
      await alumnus({ open: false }),
      await alumnus({ approved: false }),
      await alumnus({ profile: false }),
    ]) {
      expect(await getBookingContext(s, a.id, deps)).toEqual({
        ok: false,
        reason: "NOT_AVAILABLE",
      });
    }
    expect(await getBookingContext(s, "not-a-uuid", deps)).toEqual({
      ok: false,
      reason: "NOT_AVAILABLE",
    });
  });

  it("explains why a student cannot book", async () => {
    const a = await alumnus();
    await slot(a, "2027-01-11T10:00");
    const noProfile = await getBookingContext(await student({ profile: false }), a.id, deps);
    expect(noProfile.ok && noProfile.blocker).toBe("NO_PROFILE");

    const s = await student();
    await book(s, await slot(a, "2027-01-12T10:00"));
    const again = await getBookingContext(s, a.id, deps);
    expect(again.ok && again.blocker).toBe("ALREADY_BOOKED");

    const b = await alumnus();
    await book(s, await slot(b, "2027-01-12T10:00"));
    const third = await alumnus();
    const full = await getBookingContext(s, third.id, deps);
    expect(full.ok && full.blocker).toBe("TOO_MANY_UPCOMING");
  });
});

describe("bookInterview", () => {
  it("books a free slot and emails both people the link in IST", async () => {
    const a = await alumnus();
    const s = await student();
    const slotId = await slot(a, "2027-01-11T18:30");
    const id = await book(s, slotId, { type: "HR", focusNote: "Salary talk" });

    const row = await db.mockInterview.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({
      slotId,
      studentId: s.id,
      alumniId: a.id,
      type: "HR",
      focusNote: "Salary talk",
      status: "BOOKED",
    });
    expect(sent.map((m) => m.to).sort()).toEqual([a.email, s.email].sort());
    for (const message of sent) {
      expect(message.text).toContain(MEET);
      expect(message.text).toMatch(/6:30 pm to 7:15 pm IST/i);
    }
    expect(sent.find((m) => m.to === a.email)?.text).toContain("Salary talk");
  });

  it("escapes the student's note in the email HTML", async () => {
    const a = await alumnus();
    await book(await student(), await slot(a, "2027-01-11T10:00"), {
      focusNote: "<img src=x onerror=alert(1)>",
    });
    for (const message of sent) {
      expect(message.html).not.toContain("<img");
    }
  });

  it("validates the form", async () => {
    const result = await bookInterview(
      await student(),
      { slotId: "nope", type: "CODING", focusNote: "x".repeat(501) },
      deps,
    );
    expect(result).toMatchObject({
      ok: false,
      fieldErrors: {
        slotId: expect.any(String),
        type: expect.any(String),
        focusNote: expect.any(String),
      },
    });
  });

  it("lets only one student take a slot, and frees it when they cancel", async () => {
    const a = await alumnus();
    const slotId = await slot(a, "2027-01-11T10:00");
    const first = await student();
    const second = await student();
    const id = await book(first, slotId);
    expect(await bookInterview(second, { slotId, type: "HR" }, deps)).toMatchObject({
      ok: false,
      error: "Someone else just booked this time. Choose another.",
    });
    expect((await cancelInterview(first, { interviewId: id }, deps)).ok).toBe(true);
    await book(second, slotId);
  });

  it("lets only one of two students booking at the same moment win", async () => {
    const a = await alumnus();
    const slotId = await slot(a, "2027-01-11T10:00");
    const students = await Promise.all([student(), student(), student()]);
    const results = await Promise.all(
      students.map((s) => bookInterview(s, { slotId, type: "TECHNICAL" }, deps)),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await db.mockInterview.count()).toBe(1);
  });

  it("allows one upcoming interview per alumnus and two in total, even in parallel", async () => {
    const s = await student();
    const a = await alumnus();
    await book(s, await slot(a, "2027-01-11T10:00"));
    expect(
      await bookInterview(s, { slotId: await slot(a, "2027-01-12T10:00"), type: "HR" }, deps),
    ).toMatchObject({
      ok: false,
      error: "You already have an upcoming interview with this alumnus.",
    });

    const others = await Promise.all([alumnus(), alumnus(), alumnus()]);
    const slots = await Promise.all(others.map((o) => slot(o, "2027-01-13T10:00")));
    const results = await Promise.all(
      slots.map((slotId) => bookInterview(s, { slotId, type: "HR" }, deps)),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await db.mockInterview.count({ where: { studentId: s.id } })).toBe(2);
  });

  it("does not count interviews that have already started towards the limits", async () => {
    const s = await student();
    const a = await alumnus();
    await book(s, await slot(a, "2027-01-10T14:00"));
    const next = await slot(a, "2027-01-11T10:00");
    clock = new Date("2027-01-10T09:00:00Z"); // 14:30 IST
    await book(s, next);
  });

  it("refuses slots that start within the hour, are removed, or whose alumnus stopped offering", async () => {
    const s = await student();
    const a = await alumnus();
    const soon = await slot(a, "2027-01-10T14:00");
    clock = new Date("2027-01-10T08:00:00Z"); // 13:30 IST
    expect((await bookInterview(s, { slotId: soon, type: "HR" }, deps)).ok).toBe(false);

    const removed = await slot(a, "2027-01-11T10:00");
    await deleteSlot(a, removed, deps);
    expect(await bookInterview(s, { slotId: removed, type: "HR" }, deps)).toMatchObject({
      ok: false,
      error: "This time is no longer available.",
    });

    const open = await slot(a, "2027-01-12T10:00");
    await db.alumniProfile.update({ where: { userId: a.id }, data: { openToInterviews: false } });
    expect(await bookInterview(s, { slotId: open, type: "HR" }, deps)).toMatchObject({
      ok: false,
      error: "This alumnus is not offering mock interviews right now.",
    });
  });

  it("needs a student profile", async () => {
    const a = await alumnus();
    const slotId = await slot(a, "2027-01-11T10:00");
    expect(
      (await bookInterview(await student({ profile: false }), { slotId, type: "HR" }, deps)).ok,
    ).toBe(false);
    await expect(bookInterview(a, { slotId, type: "HR" }, deps)).rejects.toBeInstanceOf(AuthzError);
  });
});

describe("cancelInterview", () => {
  it("lets the student cancel; the slot opens again and the alumnus is told why", async () => {
    const a = await alumnus();
    const s = await student();
    const slotId = await slot(a, "2027-01-11T10:00");
    const id = await book(s, slotId);
    sent = [];
    expect((await cancelInterview(s, { interviewId: id, reason: "Exam moved" }, deps)).ok).toBe(
      true,
    );
    expect(await db.mockInterview.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: "CANCELLED",
      cancelledBy: "STUDENT",
      cancelReason: "Exam moved",
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toBe(a.email);
    expect(sent[0]?.text).toContain("Exam moved");
    const context = await getBookingContext(await student(), a.id, deps);
    expect(context.ok && context.slots.map((x) => x.id)).toEqual([slotId]);
  });

  it("lets the alumnus cancel; the slot is removed and the student is told", async () => {
    const a = await alumnus();
    const s = await student();
    const slotId = await slot(a, "2027-01-11T10:00");
    const id = await book(s, slotId);
    sent = [];
    expect((await cancelInterview(a, { interviewId: id }, deps)).ok).toBe(true);
    expect(
      (await db.interviewSlot.findUniqueOrThrow({ where: { id: slotId } })).deletedAt,
    ).not.toBeNull();
    expect(sent.map((m) => m.to)).toEqual([s.email]);
    expect(sent[0]?.subject).toBe("Priya Iyer cancelled your mock interview");
  });

  it("refuses after the start, twice, or by someone else", async () => {
    const a = await alumnus();
    const s = await student();
    const id = await book(s, await slot(a, "2027-01-11T10:00"));
    expect((await cancelInterview(await student(), { interviewId: id }, deps)).ok).toBe(false);
    expect((await cancelInterview(await alumnus(), { interviewId: id }, deps)).ok).toBe(false);

    clock = new Date("2027-01-11T04:31:00Z"); // 10:01 IST
    expect((await cancelInterview(s, { interviewId: id }, deps)).ok).toBe(false);

    clock = START;
    expect((await cancelInterview(s, { interviewId: id }, deps)).ok).toBe(true);
    expect((await cancelInterview(s, { interviewId: id }, deps)).ok).toBe(false);
  });
});

describe("feedback and no-shows", () => {
  async function bookedInterview() {
    const a = await alumnus();
    const s = await student();
    const id = await book(s, await slot(a, "2027-01-11T10:00"));
    sent = [];
    return { a, s, id };
  }

  it("can only be given once the interview has started", async () => {
    const { a, id } = await bookedInterview();
    expect((await submitInterviewFeedback(a, feedback(id), deps)).ok).toBe(false);
    expect((await markInterviewNoShow(a, id, deps)).ok).toBe(false);
  });

  it("completes the interview, stores the ratings and tells the student", async () => {
    const { a, s, id } = await bookedInterview();
    clock = new Date("2027-01-11T05:30:00Z");
    expect((await submitInterviewFeedback(a, feedback(id), deps)).ok).toBe(true);
    expect(await db.mockInterview.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: "COMPLETED",
      ratingCommunication: 4,
      ratingProblemSolving: 3,
      ratingTechnical: 5,
    });
    expect(sent.map((m) => m.to)).toEqual([s.email]);
    expect(sent[0]?.text).not.toContain("edge cases"); // the feedback stays on the site

    const [item] = await listMyInterviews(s, deps);
    expect(item?.feedback).toEqual({
      communication: 4,
      problemSolving: 3,
      technical: 5,
      notes: "Clear thinking. Practise talking through edge cases before coding.",
    });
    expect((await submitInterviewFeedback(a, feedback(id), deps)).ok).toBe(false);
    expect((await markInterviewNoShow(a, id, deps)).ok).toBe(false);
  });

  it("marks a no-show without emailing anyone", async () => {
    const { a, id } = await bookedInterview();
    clock = new Date("2027-01-11T05:30:00Z");
    expect((await markInterviewNoShow(a, id, deps)).ok).toBe(true);
    expect((await db.mockInterview.findUniqueOrThrow({ where: { id } })).status).toBe("NO_SHOW");
    expect(sent).toEqual([]);
  });

  it("only the alumnus of the interview can mark it", async () => {
    const { s, id } = await bookedInterview();
    clock = new Date("2027-01-11T05:30:00Z");
    expect((await submitInterviewFeedback(await alumnus(), feedback(id), deps)).ok).toBe(false);
    expect((await markInterviewNoShow(await alumnus(), id, deps)).ok).toBe(false);
    await expect(submitInterviewFeedback(s, feedback(id), deps)).rejects.toBeInstanceOf(AuthzError);
  });

  it("returns field errors for bad feedback", async () => {
    const { a, id } = await bookedInterview();
    clock = new Date("2027-01-11T05:30:00Z");
    const result = await submitInterviewFeedback(
      a,
      feedback(id, { ratingCommunication: "", feedbackNotes: "ok" }),
      deps,
    );
    expect(result).toMatchObject({
      ok: false,
      fieldErrors: { ratingCommunication: "Rate communication", feedbackNotes: expect.any(String) },
    });
  });
});

describe("listMyInterviews and countInterviews", () => {
  it("shows upcoming interviews soonest first, then the rest newest first", async () => {
    const s = await student();
    const [a, b, c] = await Promise.all([alumnus(), alumnus(), alumnus()]);
    const past = await book(s, await slot(a, "2027-01-10T14:00"));
    clock = new Date("2027-01-10T09:00:00Z"); // 14:30 IST: the first one has started
    const later = await book(s, await slot(b, "2027-01-15T10:00"));
    const sooner = await book(s, await slot(c, "2027-01-12T10:00"));

    const items = await listMyInterviews(s, deps);
    expect(items.map((i) => i.id)).toEqual([sooner, later, past]);
    expect(items[2]).toMatchObject({ upcoming: false, awaitingOutcome: true });
    expect(items[0]).toMatchObject({ upcoming: true, other: { detail: "Engineer at Infosys" } });
    expect(await countInterviews(s, deps)).toEqual({
      upcoming: 2,
      awaitingOutcome: 1,
      completed: 0,
    });
    expect(await countInterviews(a, deps)).toEqual({
      upcoming: 0,
      awaitingOutcome: 1,
      completed: 0,
    });
  });

  it("hides bookings by deleted students from the alumnus", async () => {
    const a = await alumnus();
    const s = await student();
    await book(s, await slot(a, "2027-01-11T10:00"));
    await db.user.update({ where: { id: s.id }, data: { deletedAt: new Date() } });
    expect(await listMyInterviews(a, deps)).toEqual([]);
  });
});

describe("open to mock interviews", () => {
  it("is saved with the alumni profile and shown in the directory", async () => {
    const a = await alumnus({ profile: false });
    const result = await saveAlumniProfile(a, {
      name: "Priya Iyer",
      branch: "Information Technology",
      gradYear: "2020",
      company: "Infosys",
      jobTitle: "Engineer",
      skills: "",
      openToInterviews: "on",
    });
    expect(result.ok).toBe(true);
    const page = await searchAlumni(await createUser({ role: "ADMIN" }), { page: 1, open: false });
    expect(page.entries[0]).toMatchObject({ openToReferrals: false, openToInterviews: true });
  });
});
