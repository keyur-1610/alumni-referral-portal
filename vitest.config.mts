import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgresql://portal:portal@localhost:5433/alumni_portal_test";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    // "server-only" throws outside Next's server bundle; it is a no-op in tests.
    alias: { "server-only": fileURLToPath(new URL("./tests/support/empty.ts", import.meta.url)) },
  },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    environment: "node",
    globalSetup: ["tests/support/global-setup.ts"],
    // Tests share one database, so files run one at a time.
    fileParallelism: false,
    env: {
      NODE_ENV: "test",
      DATABASE_URL: TEST_DATABASE_URL,
      AUTH_SECRET: "test-secret-that-is-at-least-32-characters-long",
      APP_URL: "http://localhost:3000",
      EMAIL_TRANSPORT: "outbox",
      EMAIL_FROM: "Test <test@example.com>",
      ADMIN_EMAILS: "admin@example.com",
    },
  },
});
