import { z } from "zod";

export const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
    AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters"),
    APP_URL: z.url(),
    EMAIL_TRANSPORT: z.enum(["outbox", "resend"]),
    RESEND_API_KEY: z.string().optional(),
    EMAIL_FROM: z.string().min(1),
    ADMIN_EMAILS: z
      .string()
      .default("")
      .transform((value) =>
        value
          .split(",")
          .map((email) => email.trim().toLowerCase())
          .filter(Boolean),
      ),
    // Folder for uploaded files (resumes). Local disk only, for development and testing.
    UPLOAD_DIR: z.string().min(1).default(".uploads"),
    // Shared secret for scheduled jobs under /api/cron. Unset (or empty) switches them off.
    CRON_SECRET: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z.string().min(32, "CRON_SECRET must be at least 32 characters").optional(),
    ),
    // Lets CI run end-to-end tests against a production build with the outbox.
    ALLOW_OUTBOX_IN_PRODUCTION: z.stringbool().default(false),
  })
  .superRefine((env, ctx) => {
    if (env.EMAIL_TRANSPORT === "resend" && !env.RESEND_API_KEY) {
      ctx.addIssue({
        code: "custom",
        path: ["RESEND_API_KEY"],
        message: "RESEND_API_KEY is required when EMAIL_TRANSPORT=resend",
      });
    }
    // Checked when the server runs, not during `next build` (which also sets NODE_ENV=production).
    const isBuild = process.env.NEXT_PHASE === "phase-production-build";
    if (
      env.NODE_ENV === "production" &&
      !isBuild &&
      env.EMAIL_TRANSPORT === "outbox" &&
      !env.ALLOW_OUTBOX_IN_PRODUCTION
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["EMAIL_TRANSPORT"],
        message: "EMAIL_TRANSPORT=outbox is not allowed in production",
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

let cached: Env | undefined;

/** Validated server environment. Throws a readable error listing every bad variable. */
export function getEnv(): Env {
  if (cached) return cached;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid environment variables:\n${details}`);
  }
  cached = parsed.data;
  return cached;
}
