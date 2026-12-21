import { z } from "zod";

/** Treats an empty value (as in .env.example) as not set. */
const emptyAsUnset = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema);

export const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
    AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters"),
    APP_URL: z.url(),
    // "outbox" writes to a local file; "resend" and "smtp" send real email.
    EMAIL_TRANSPORT: z.enum(["outbox", "resend", "smtp"]),
    RESEND_API_KEY: z.string().optional(),
    // Any SMTP server when EMAIL_TRANSPORT=smtp (e.g. Gmail with an app password). Empty means unset.
    SMTP_HOST: emptyAsUnset(z.string().min(1).optional()),
    // 465 = TLS from the start; 587 (or 25) = upgraded with STARTTLS.
    SMTP_PORT: emptyAsUnset(z.coerce.number().int().min(1).max(65535).default(465)),
    SMTP_USER: emptyAsUnset(z.string().min(1).optional()),
    SMTP_PASS: emptyAsUnset(z.string().min(1).optional()),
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
    // Where resumes are stored: "local" disk (development and tests) or an "s3" bucket.
    STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
    // Folder for uploaded files when STORAGE_DRIVER=local.
    UPLOAD_DIR: z.string().min(1).default(".uploads"),
    // S3-compatible bucket when STORAGE_DRIVER=s3 (e.g. Backblaze B2). Empty means unset.
    S3_ENDPOINT: emptyAsUnset(z.url().optional()),
    S3_REGION: emptyAsUnset(z.string().min(1).default("auto")),
    S3_BUCKET: emptyAsUnset(z.string().min(1).optional()),
    S3_ACCESS_KEY_ID: emptyAsUnset(z.string().min(1).optional()),
    S3_SECRET_ACCESS_KEY: emptyAsUnset(z.string().min(1).optional()),
    // Shared secret for scheduled jobs under /api/cron. Unset (or empty) switches them off.
    CRON_SECRET: emptyAsUnset(
      z.string().min(32, "CRON_SECRET must be at least 32 characters").optional(),
    ),
    // Lets CI run end-to-end tests against a production build with the outbox.
    ALLOW_OUTBOX_IN_PRODUCTION: z.stringbool().default(false),
    // Lets end-to-end tests run a production build with local-disk storage.
    ALLOW_LOCAL_STORAGE_IN_PRODUCTION: z.stringbool().default(false),
  })
  .superRefine((env, ctx) => {
    if (env.EMAIL_TRANSPORT === "resend" && !env.RESEND_API_KEY) {
      ctx.addIssue({
        code: "custom",
        path: ["RESEND_API_KEY"],
        message: "RESEND_API_KEY is required when EMAIL_TRANSPORT=resend",
      });
    }
    if (env.EMAIL_TRANSPORT === "smtp") {
      for (const key of ["SMTP_HOST", "SMTP_USER", "SMTP_PASS"] as const) {
        if (!env[key]) {
          ctx.addIssue({
            code: "custom",
            path: [key],
            message: `${key} is required when EMAIL_TRANSPORT=smtp`,
          });
        }
      }
    }
    if (env.STORAGE_DRIVER === "s3") {
      for (const key of [
        "S3_ENDPOINT",
        "S3_BUCKET",
        "S3_ACCESS_KEY_ID",
        "S3_SECRET_ACCESS_KEY",
      ] as const) {
        if (!env[key]) {
          ctx.addIssue({
            code: "custom",
            path: [key],
            message: `${key} is required when STORAGE_DRIVER=s3`,
          });
        }
      }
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
    // Hosts like Vercel have no lasting disk: uploads would disappear between requests.
    if (
      env.NODE_ENV === "production" &&
      !isBuild &&
      env.STORAGE_DRIVER === "local" &&
      !env.ALLOW_LOCAL_STORAGE_IN_PRODUCTION
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["STORAGE_DRIVER"],
        message: "STORAGE_DRIVER=local is not allowed in production; use s3",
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
