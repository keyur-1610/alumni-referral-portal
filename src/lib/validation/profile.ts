import { z } from "zod";
import { BRANCHES } from "@/config/college";

export const MAX_SKILLS = 15;
export const MAX_SKILL_LENGTH = 30;

/** Empty or whitespace-only form fields become undefined. */
const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be at most ${max} characters`)
    .optional()
    .transform((value) => (value ? value : undefined));

const requiredText = (max: number, label: string) =>
  z
    .string({ error: `Enter your ${label.toLowerCase()}` })
    .trim()
    .min(1, `Enter your ${label.toLowerCase()}`)
    .max(max, `${label} must be at most ${max} characters`);

/** An https link whose host is `domain` or one of its subdomains. */
const profileUrl = (domain: string, label: string) =>
  z
    .string()
    .trim()
    .optional()
    .transform((value, ctx) => {
      if (!value) return undefined;
      let url: URL;
      try {
        url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
      } catch {
        ctx.addIssue({ code: "custom", message: `Enter a valid ${label} link` });
        return z.NEVER;
      }
      const host = url.hostname.toLowerCase();
      if (url.protocol !== "https:" || (host !== domain && !host.endsWith(`.${domain}`))) {
        ctx.addIssue({ code: "custom", message: `Use a link to your ${domain} profile` });
        return z.NEVER;
      }
      if (url.href.length > 200) {
        ctx.addIssue({ code: "custom", message: "Link is too long" });
        return z.NEVER;
      }
      return url.href;
    });

/** Comma-separated text → trimmed, de-duplicated (ignoring case) list. */
export const skillsSchema = z
  .string()
  .optional()
  .transform((value, ctx) => {
    const seen = new Set<string>();
    const skills: string[] = [];
    for (const raw of (value ?? "").split(",")) {
      const skill = raw.trim().replace(/\s+/g, " ");
      if (!skill || seen.has(skill.toLowerCase())) continue;
      if (skill.length > MAX_SKILL_LENGTH) {
        ctx.addIssue({
          code: "custom",
          message: `Each skill must be at most ${MAX_SKILL_LENGTH} characters`,
        });
        return z.NEVER;
      }
      seen.add(skill.toLowerCase());
      skills.push(skill);
    }
    if (skills.length > MAX_SKILLS) {
      ctx.addIssue({ code: "custom", message: `List at most ${MAX_SKILLS} skills` });
      return z.NEVER;
    }
    return skills;
  });

export function skillKey(skill: string): string {
  return skill.trim().replace(/\s+/g, " ").toLowerCase();
}

const branchSchema = z.enum(BRANCHES, { error: "Choose your branch" });

const yearSchema = (min: number, max: number) =>
  z.coerce
    .number({ error: "Enter a year" })
    .int("Enter a year")
    .min(min, `Year must be ${min} or later`)
    .max(max, `Year must be ${max} or earlier`);

const commonFields = {
  name: z
    .string({ error: "Enter your name" })
    .trim()
    .min(2, "Enter your full name")
    .max(80, "Name must be at most 80 characters"),
  branch: branchSchema,
  skills: skillsSchema,
  bio: optionalText(500, "About you"),
  linkedinUrl: profileUrl("linkedin.com", "LinkedIn"),
};

/** `currentYear` is passed in so tests do not depend on the date. */
export function studentProfileSchema(currentYear: number) {
  return z.object({
    ...commonFields,
    gradYear: yearSchema(currentYear - 1, currentYear + 6),
    githubUrl: profileUrl("github.com", "GitHub"),
  });
}

// An unchecked checkbox is simply missing from the form data.
const checkbox = z
  .unknown()
  .optional()
  .transform((value) => value === "on" || value === "true" || value === true);

export function alumniProfileSchema(currentYear: number) {
  return z.object({
    ...commonFields,
    gradYear: yearSchema(1960, currentYear),
    company: requiredText(100, "Company"),
    jobTitle: requiredText(100, "Job title"),
    location: optionalText(100, "Location"),
    openToReferrals: checkbox,
    openToInterviews: checkbox,
  });
}

export type StudentProfileInput = z.infer<ReturnType<typeof studentProfileSchema>>;
export type AlumniProfileInput = z.infer<ReturnType<typeof alumniProfileSchema>>;

export const DIRECTORY_PAGE_SIZE = 20;

/** Query-string filters for the alumni directory. Bad values fall back to defaults. */
export const directoryFilterSchema = z.object({
  company: z.string().trim().max(100).optional().catch(undefined),
  skill: z.string().trim().max(MAX_SKILL_LENGTH).optional().catch(undefined),
  open: z
    .string()
    .optional()
    .transform((value) => value === "1" || value === "on")
    .catch(false),
  page: z.coerce.number().int().min(1).max(1000).optional().default(1).catch(1),
});

export type DirectoryFilter = z.infer<typeof directoryFilterSchema>;
