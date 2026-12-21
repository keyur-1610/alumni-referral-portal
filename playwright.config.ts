import { defineConfig, devices } from "@playwright/test";
import { TEST_S3 } from "./tests/support/s3";

const PORT = 3100;
const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgresql://portal:portal@localhost:5433/alumni_portal_test";
export const E2E_ADMIN_EMAIL = "admin@e2e.test";
// A second admin, so specs do not share one address's login-code limit.
export const E2E_DIRECTORY_ADMIN_EMAIL = "directory-admin@e2e.test";
export const E2E_REFERRAL_ADMIN_EMAIL = "referral-admin@e2e.test";
export const E2E_INTERVIEW_ADMIN_EMAIL = "interview-admin@e2e.test";
export const E2E_OVERVIEW_ADMIN_EMAIL = "overview-admin@e2e.test";
export const E2E_EXPIRY_ADMIN_EMAIL = "expiry-admin@e2e.test";
/** A separate bucket from the unit tests. */
export const E2E_S3 = { ...TEST_S3, bucket: process.env.E2E_S3_BUCKET ?? "portal-e2e" };
export const E2E_CRON_SECRET = "e2e-cron-secret-that-is-at-least-32-chars";

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "mobile", use: { ...devices["Pixel 7"] } },
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    // Tests run against a production build; run `npm run build` first.
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      DATABASE_URL: TEST_DATABASE_URL,
      AUTH_SECRET: "e2e-secret-that-is-at-least-32-characters-long",
      AUTH_TRUST_HOST: "true",
      APP_URL: `http://localhost:${PORT}`,
      EMAIL_TRANSPORT: "outbox",
      ALLOW_OUTBOX_IN_PRODUCTION: "true",
      EMAIL_FROM: "E2E <e2e@example.com>",
      ADMIN_EMAILS: [
        E2E_ADMIN_EMAIL,
        E2E_DIRECTORY_ADMIN_EMAIL,
        E2E_REFERRAL_ADMIN_EMAIL,
        E2E_INTERVIEW_ADMIN_EMAIL,
        E2E_OVERVIEW_ADMIN_EMAIL,
        E2E_EXPIRY_ADMIN_EMAIL,
      ].join(","),
      // Resumes go through a real S3-compatible bucket (SeaweedFS from docker-compose.yml).
      STORAGE_DRIVER: "s3",
      S3_ENDPOINT: E2E_S3.endpoint,
      S3_REGION: E2E_S3.region,
      S3_BUCKET: E2E_S3.bucket,
      S3_ACCESS_KEY_ID: E2E_S3.accessKeyId,
      S3_SECRET_ACCESS_KEY: E2E_S3.secretAccessKey,
      CRON_SECRET: E2E_CRON_SECRET,
    },
  },
});
