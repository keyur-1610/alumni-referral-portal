import { execSync } from "node:child_process";

/** Applies migrations to the test database once before the test run. */
export default function setup() {
  const url =
    process.env.TEST_DATABASE_URL ?? "postgresql://portal:portal@localhost:5433/alumni_portal_test";
  execSync("npx prisma migrate deploy", {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: url },
  });
}
