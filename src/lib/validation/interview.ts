import { z } from "zod";
import { TIME_ZONE } from "@/config/college";
import { parseLocalDateTime } from "@/lib/time";

export const INTERVIEW_DURATIONS = [30, 45, 60] as const;

export const INTERVIEW_TYPES = {
  TECHNICAL: "Technical",
  HR: "HR",
  BEHAVIOURAL: "Behavioural",
} as const;

export type InterviewTypeKey = keyof typeof INTERVIEW_TYPES;

/** Slots start at least this long after they are added... */
export const MIN_LEAD_HOURS = 2;
/** ...and at most this far ahead. */
export const MAX_DAYS_AHEAD = 30;
export const MAX_FOCUS_NOTE_LENGTH = 500;
export const MAX_CANCEL_REASON_LENGTH = 300;
export const MIN_FEEDBACK_LENGTH = 20;
export const MAX_FEEDBACK_LENGTH = 2000;

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** A video-call link. https only, since it is opened by both people. */
const meetingUrlSchema = z
  .string({ error: "Enter the meeting link" })
  .trim()
  .min(1, "Enter the meeting link")
  .transform((value, ctx) => {
    let url: URL;
    try {
      url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    } catch {
      ctx.addIssue({ code: "custom", message: "Enter a valid meeting link" });
      return z.NEVER;
    }
    if (url.protocol !== "https:" || !url.hostname.includes(".")) {
      ctx.addIssue({ code: "custom", message: "Enter a valid https:// meeting link" });
      return z.NEVER;
    }
    if (url.href.length > 500) {
      ctx.addIssue({ code: "custom", message: "Link is too long" });
      return z.NEVER;
    }
    return url.href;
  });

/** `now` is passed in so the allowed window is testable. */
export function interviewSlotSchema(now: Date) {
  return z.object({
    startsAt: z.string({ error: "Choose a date and time" }).transform((value, ctx) => {
      const date = parseLocalDateTime(value);
      if (!date) {
        ctx.addIssue({ code: "custom", message: "Choose a date and time" });
        return z.NEVER;
      }
      if (date.getTime() < now.getTime() + MIN_LEAD_HOURS * HOUR) {
        ctx.addIssue({
          code: "custom",
          message: `Choose a time at least ${MIN_LEAD_HOURS} hours from now (${TIME_ZONE.label})`,
        });
        return z.NEVER;
      }
      if (date.getTime() > now.getTime() + MAX_DAYS_AHEAD * DAY) {
        ctx.addIssue({
          code: "custom",
          message: `Choose a time within the next ${MAX_DAYS_AHEAD} days`,
        });
        return z.NEVER;
      }
      return date;
    }),
    durationMin: z.coerce
      .number({ error: "Choose a length" })
      .refine((value) => (INTERVIEW_DURATIONS as readonly number[]).includes(value), {
        message: "Choose a length",
      }),
    meetingUrl: meetingUrlSchema,
  });
}

export type InterviewSlotInput = z.infer<ReturnType<typeof interviewSlotSchema>>;

const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be at most ${max} characters`)
    .optional()
    .transform((value) => (value ? value : undefined));

export const bookInterviewSchema = z.object({
  slotId: z.uuid("Choose a time"),
  type: z.enum(["TECHNICAL", "HR", "BEHAVIOURAL"], { error: "Choose an interview type" }),
  focusNote: optionalText(MAX_FOCUS_NOTE_LENGTH, "Note"),
});

export type BookInterviewInput = z.infer<typeof bookInterviewSchema>;

export const cancelInterviewSchema = z.object({
  interviewId: z.uuid("Invalid interview"),
  reason: optionalText(MAX_CANCEL_REASON_LENGTH, "Reason"),
});

/** The three feedback ratings, in the order they are shown. */
export const RATINGS = [
  { name: "ratingCommunication", key: "communication", label: "Communication" },
  { name: "ratingProblemSolving", key: "problemSolving", label: "Problem solving" },
  { name: "ratingTechnical", key: "technical", label: "Technical depth" },
] as const;

const rating = (label: string) =>
  z.coerce
    .number({ error: `Rate ${label}` })
    .int(`Rate ${label}`)
    .min(1, `Rate ${label}`)
    .max(5, `Rate ${label}`);

/** The alumnus marks a held interview completed, with feedback for the student. */
export const interviewFeedbackSchema = z.object({
  interviewId: z.uuid("Invalid interview"),
  ratingCommunication: rating("communication"),
  ratingProblemSolving: rating("problem solving"),
  ratingTechnical: rating("technical depth"),
  feedbackNotes: z
    .string({ error: "Write some feedback" })
    .trim()
    .min(MIN_FEEDBACK_LENGTH, `Write at least ${MIN_FEEDBACK_LENGTH} characters of feedback`)
    .max(MAX_FEEDBACK_LENGTH, `Feedback must be at most ${MAX_FEEDBACK_LENGTH} characters`),
});

export type InterviewFeedbackInput = z.infer<typeof interviewFeedbackSchema>;
