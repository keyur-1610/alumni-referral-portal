# Alumni Referral Portal

A web app where Parul University students ask verified alumni for job referrals.

**Status:** Module 1 (sign-in, roles, alumni verification) is done. Profiles, resumes and referrals come next.

## What works today

- **Sign in with a one-time code.** Users enter an email address and get a 6-digit code. There are no passwords.
- **Roles.** Students must sign in with their college email (`<13-digit enrollment number>@paruluniversity.ac.in`). Alumni sign in with any email address. Admins are set by the `ADMIN_EMAILS` variable.
- **Alumni verification.** An alumnus enters their college email, confirms a code sent to it, and an admin then approves or rejects the request in `/admin/verifications`. The alumnus gets an email with the result.

## Tech stack

| Area      | Choice                                                          |
| --------- | --------------------------------------------------------------- |
| Framework | Next.js (App Router, server actions), React, TypeScript         |
| Database  | PostgreSQL 17 with Prisma                                       |
| Auth      | Auth.js v5: email code sign-in, sessions stored in the database |
| UI        | Tailwind CSS v4, shadcn/ui                                      |
| Email     | Resend in production; a local file "outbox" in development      |
| Tests     | Vitest (unit, against a real test database), Playwright + axe   |

## Getting started

You need Node 26 (see `.nvmrc`) and Docker.

```bash
npm install
cp .env.example .env          # then set AUTH_SECRET: npx auth secret
docker compose up -d          # Postgres on port 5433, plus an empty test database
npm run db:migrate            # create the tables
npm run db:seed               # optional: demo students, alumni and requests
npm run dev                   # http://localhost:3000
```

**Signing in locally.** With `EMAIL_TRANSPORT="outbox"`, no email is sent. Each email is appended to `.outbox/emails.jsonl`; open that file to find your sign-in code. To sign in as an admin, use an address listed in `ADMIN_EMAILS`.

Postgres runs on port **5433**, not 5432, so it does not clash with a Postgres already installed on the machine.

## Environment variables

| Variable                     | Required       | What it does                                                                           |
| ---------------------------- | -------------- | -------------------------------------------------------------------------------------- |
| `DATABASE_URL`               | Yes            | Postgres connection string.                                                            |
| `AUTH_SECRET`                | Yes            | At least 32 characters. Generate with `npx auth secret`.                               |
| `AUTH_TRUST_HOST`            | Outside Vercel | Set to `true` for local development and CI.                                            |
| `APP_URL`                    | Yes            | Public base URL, used in links inside emails.                                          |
| `EMAIL_TRANSPORT`            | Yes            | `outbox` (writes to `.outbox/emails.jsonl`) or `resend` (sends real email).            |
| `RESEND_API_KEY`             | With `resend`  | Resend API key.                                                                        |
| `EMAIL_FROM`                 | Yes            | Sender, e.g. `Alumni Portal <noreply@your-domain>`.                                    |
| `ADMIN_EMAILS`               | No             | Comma-separated addresses that get the admin role when they first sign in.             |
| `ALLOW_OUTBOX_IN_PRODUCTION` | No             | Only for the end-to-end test run. The server refuses `outbox` in production otherwise. |
| `TEST_DATABASE_URL`          | No             | Database for tests. Defaults to `alumni_portal_test` on port 5433.                     |

All variables are checked at startup in `src/lib/env.ts`; a missing or invalid one stops the server with a message that lists each problem.

The college name, email domain and enrollment-number format are constants in `src/config/college.ts`, not environment variables, because the browser-side forms check them too.

## Scripts

| Command                             | What it does                                                                   |
| ----------------------------------- | ------------------------------------------------------------------------------ |
| `npm run dev`                       | Development server                                                             |
| `npm run check`                     | Lint, typecheck, formatting check and unit tests                               |
| `npm test`                          | Unit tests (needs the Docker database running)                                 |
| `npm run build && npm run test:e2e` | End-to-end tests against a production build, on a phone and a desktop viewport |
| `npm run db:migrate`                | Create and apply a migration after changing the schema                         |
| `npm run db:seed`                   | Load demo data (refuses to run in production)                                  |
| `npm run db:studio`                 | Browse the database                                                            |

GitHub Actions (`.github/workflows/ci.yml`) runs all of these on every pull request and on pushes to `main`.

## Architecture

```
src/
  app/              Pages and server actions, one folder per route
    (auth)/login    Email form and code form
    onboarding/     Choose student or alumni role
    alumni/verify   Alumni college-email verification
    admin/          Admin review queue
  server/           Business logic: authorization, onboarding, verification
    auth/adapter.ts Auth.js database adapter with login-attempt limits
  lib/              Database client, env checks, email, rate limiting, validation
  emails/           Email templates
  config/college.ts College-specific constants
prisma/             Schema, migrations, seed script
tests/unit          Vitest tests for src/server and src/lib
tests/e2e           Playwright tests for the main user flows
```

**Access control.** There is no Next.js middleware. Each page calls `guardPage()` and each server action calls `requireUser()` or `assertRole()` from `src/server/authz.ts`, so the check sits next to the code it protects.

**Sessions.** Sessions are rows in the `sessions` table, so deleting a row signs that user out at once.

**Rate limiting.** Counters live in the `rate_limits` table (there is no Redis). Each sign-in attempt is counted before the code is checked, and an address is locked after 5 attempts in 10 minutes.

**Database tables.** `users`, `verification_requests`, and three tables needed by the setup above: `sessions` and `verification_tokens` (Auth.js) and `rate_limits`.
