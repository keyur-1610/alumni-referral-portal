import { z } from "zod";

export const MAX_MESSAGE_LENGTH = 1000;
export const MAX_RESPONSE_NOTE_LENGTH = 500;

/** Any public http(s) job posting link. Stored normalised to https:// when no scheme is typed. */
const jobUrlSchema = z
  .string()
  .trim()
  .optional()
  .transform((value, ctx) => {
    if (!value) return undefined;
    let url: URL;
    try {
      url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    } catch {
      ctx.addIssue({ code: "custom", message: "Enter a valid link to the job posting" });
      return z.NEVER;
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      ctx.addIssue({ code: "custom", message: "Enter a valid link to the job posting" });
      return z.NEVER;
    }
    if (!url.hostname.includes(".")) {
      ctx.addIssue({ code: "custom", message: "Enter a valid link to the job posting" });
      return z.NEVER;
    }
    if (url.href.length > 500) {
      ctx.addIssue({ code: "custom", message: "Link is too long" });
      return z.NEVER;
    }
    return url.href;
  });

export const referralRequestSchema = z.object({
  alumniId: z.uuid("Choose an alumnus to ask"),
  roleTitle: z
    .string({ error: "Enter the role you are applying for" })
    .trim()
    .min(2, "Enter the role you are applying for")
    .max(100, "Role must be at most 100 characters"),
  jobUrl: jobUrlSchema,
  message: z
    .string({ error: "Write a short message" })
    .trim()
    .min(30, "Write at least 30 characters so the alumnus knows why you are a fit")
    .max(MAX_MESSAGE_LENGTH, `Message must be at most ${MAX_MESSAGE_LENGTH} characters`),
});

export type ReferralRequestInput = z.infer<typeof referralRequestSchema>;

const responseNote = z
  .string()
  .trim()
  .max(MAX_RESPONSE_NOTE_LENGTH, `Note must be at most ${MAX_RESPONSE_NOTE_LENGTH} characters`)
  .optional()
  .transform((value) => (value ? value : undefined));

/** What an alumnus can do with a request they received. */
export const referralResponseSchema = z.object({
  requestId: z.uuid("Invalid request"),
  action: z.enum(["ACCEPT", "DECLINE", "MARK_REFERRED"], { error: "Choose an action" }),
  note: responseNote,
});

export type ReferralResponseInput = z.infer<typeof referralResponseSchema>;

export const ADMIN_REFERRAL_PAGE_SIZE = 20;
/** Requests unanswered for longer than this count as "waiting too long". */
export const STALE_AFTER_DAYS = 7;
/** Requests still waiting for the alumnus after this long expire. */
export const EXPIRE_AFTER_DAYS = 14;

const filterText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value ? value : undefined))
    .catch(undefined);

/** Query-string filters for the admin referrals page. Bad values fall back to defaults. */
export const adminReferralFilterSchema = z.object({
  status: z
    .enum(["PENDING", "ACCEPTED", "DECLINED", "REFERRED", "WITHDRAWN", "EXPIRED"])
    .optional()
    .catch(undefined),
  company: filterText(100),
  /** Part of the student's or the alumnus's name or email. */
  person: filterText(100),
  stale: z
    .string()
    .optional()
    .transform((value) => value === "1" || value === "on")
    .catch(false),
  page: z.coerce.number().int().min(1).max(1000).optional().default(1).catch(1),
});

export type AdminReferralFilter = z.infer<typeof adminReferralFilterSchema>;
