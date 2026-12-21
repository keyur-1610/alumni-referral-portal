import { execSync } from "node:child_process";
import pg from "pg";
import { E2E_S3 } from "../../playwright.config";
import { ensureBucket } from "../support/s3";

/** Fresh test database for every end-to-end run. */
export default async function globalSetup() {
  const url =
    process.env.TEST_DATABASE_URL ?? "postgresql://portal:portal@localhost:5433/alumni_portal_test";
  execSync("npx prisma migrate deploy", {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: url },
  });
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  await client.query(
    "TRUNCATE TABLE mock_interviews, interview_slots, referral_requests, resumes, student_profiles, alumni_profiles, verification_requests, sessions, verification_tokens, rate_limits, users CASCADE",
  );
  await client.end();
  await ensureBucket(E2E_S3);
}
