import { z } from "zod";
import { COLLEGE_EMAIL_EXAMPLE, COLLEGE_EMAIL_PATTERN } from "@/config/college";

/** Shared by client forms and server actions. */
export const emailSchema = z
  .string({ error: "Enter your email address" })
  .trim()
  .toLowerCase()
  .min(1, "Enter your email address")
  .max(254, "Email address is too long")
  .pipe(z.email("Enter a valid email address"));

export const collegeEmailSchema = z
  .string({ error: "Enter your college email" })
  .trim()
  .toLowerCase()
  .regex(
    COLLEGE_EMAIL_PATTERN,
    `Use your college email: 13-digit enrollment number, e.g. ${COLLEGE_EMAIL_EXAMPLE}`,
  );

export const otpCodeSchema = z
  .string({ error: "Enter the 6-digit code" })
  .trim()
  .regex(/^\d{6}$/, "Enter the 6-digit code from the email");

export const roleChoiceSchema = z.enum(["STUDENT", "ALUMNI"], {
  error: "Choose Student or Alumni",
});

export const reviewDecisionSchema = z.discriminatedUnion("decision", [
  z.object({
    decision: z.literal("APPROVE"),
    requestId: z.uuid("Invalid request"),
  }),
  z.object({
    decision: z.literal("REJECT"),
    requestId: z.uuid("Invalid request"),
    note: z
      .string({ error: "Give a reason for rejecting" })
      .trim()
      .min(5, "Give a reason of at least 5 characters")
      .max(500, "Keep the reason under 500 characters"),
  }),
]);

export type ReviewDecision = z.infer<typeof reviewDecisionSchema>;
