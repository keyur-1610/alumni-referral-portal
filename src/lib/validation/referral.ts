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
