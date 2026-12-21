# Parul Alumni Connect

A web app where Parul University students ask verified alumni for job referrals.

**Status:** Module 1 (sign-in, roles, alumni verification), Module 2 (profiles, resumes, alumni directory), Module 3 (referral requests) and Module 4 (mock interviews) are done.

## What works today

- **Sign in with a one-time code.** Users enter an email address and get a 6-digit code. There are no passwords.
- **Roles.** Students must sign in with their college email (`<13-digit enrollment number>@paruluniversity.ac.in`). Alumni sign in with any email address. Admins are set by the `ADMIN_EMAILS` variable.
- **Alumni verification.** An alumnus enters their college email, confirms a code sent to it, and an admin then approves or rejects the request in `/admin/verifications`. The alumnus gets an email with the result.
- **Profiles.** Students and alumni fill in a profile at `/profile`: name, branch, graduation year, skills, a short bio and links. Alumni also add their company, job title and whether they are open to referrals.
- **Resumes.** Students upload a PDF resume (up to 5 MB) and can replace or delete it. Only the student, admins and alumni the student sent it to with a referral request can download it. Uploading a new resume keeps the old one as "replaced", so a referral request keeps pointing at the exact file the student sent.
- **Alumni directory.** Students and admins search verified alumni at `/alumni` by company (part of the name) and skill (whole skill), and can show only alumni open to referrals.
- **Referral requests.** From an alumnus's card in the directory, a student asks for a referral: the role, an optional job link and a message. Their current resume is attached. The alumnus answers at `/referrals/inbox`, and the student tracks every request at `/referrals`. The alumnus gets an email for each new request, and the student gets one for each answer.

  | From               | To        | Who                                     |
  | ------------------ | --------- | --------------------------------------- |
  | Waiting for reply  | Accepted  | Alumnus                                 |
  | Waiting for reply  | Declined  | Alumnus                                 |
  | Accepted           | Referred  | Alumnus                                 |
  | Waiting / Accepted | Withdrawn | Student                                 |
  | Waiting            | Expired   | Automatic, after 14 days with no answer |

  Rules: the student needs a profile and a resume; the alumnus must be verified and open to referrals; one open request per student and alumnus; at most 10 open requests and 5 new requests a day per student. Withdrawing a request also removes the alumnus's access to the resume.

  **Expiry.** A request still waiting for an answer after 14 days (`EXPIRE_AFTER_DAYS` in `src/lib/validation/referral.ts`) expires. The student gets an email and can ask the same alumnus again straight away; an expired request no longer counts towards their open requests. The alumnus no longer sees it, and can no longer download the resume. Accepted requests never expire. There is no scheduler yet, so expiry runs as a quick database update before any referral page or action reads or changes requests (`expireOverdueReferrals` in `src/server/referral.ts`). The page is always right. Emails go out from the daily job (see Scheduled jobs below), or earlier if someone uses the referral pages first.

- **Admin referral overview.** Admins see every referral request at `/admin/referrals`: totals by status, how many were sent in the last 7 days, and how many have waited more than 7 days for a reply. They can filter by status, company, a student's or alumnus's name or email, and "waiting more than 7 days". Each request shows both people, the dates, the student's message, the alumnus's note and the resume. The page is read-only. The admin dashboard links to it.
- **Mock interviews.** An alumnus turns on "Open to mock interviews" in their profile and adds the times they are free at `/interviews/slots`: a start time, a length (30, 45 or 60 minutes) and a video-call link they paste in. Students book a free time from the alumnus's card in the directory, choosing Technical, HR or Behavioural and saying what they want to practise. The booking is confirmed at once and both people get an email with the time and link. Either side can cancel until the interview starts. Once it has started, the alumnus marks it a no-show or sends feedback: a 1–5 rating for communication, problem solving and technical depth, plus written notes. The student reads it at `/interviews`.

  | From   | To        | Who                                     |
  | ------ | --------- | --------------------------------------- |
  | Booked | Cancelled | Student or alumnus, before it starts    |
  | Booked | Completed | Alumnus, after it starts, with feedback |
  | Booked | No-show   | Alumnus, after it starts                |

  Rules: times start at least 2 hours ahead and at most 30 days ahead, and one alumnus's times cannot overlap; an alumnus can have up to 30 free times at once. Students need a profile, can book until 1 hour before the start, and can have 2 upcoming interviews in total and 1 with any one alumnus. If the student cancels, the time opens up for others; if the alumnus cancels, the time is removed. All times are entered and shown in IST (`TIME_ZONE` in `src/config/college.ts`). There is no calendar or video-call integration.

## Branding

The product is **Parul Alumni Connect**. Its name, tagline and colours live in `src/config/brand.ts`, and the theme tokens in `src/app/globals.css` use the same values.

| Colour     | Hex       | Used for                            |
| ---------- | --------- | ----------------------------------- |
| Navy       | `#13294B` | Primary buttons, header, headings   |
| Amber      | `#F2A900` | The logo's dot and small highlights |
| Amber text | `#B7791F` | Amber for large text on white       |
| Mist       | `#F7F8FA` | Page background                     |
| Ink        | `#0F172A` | Body text                           |

Headings use Space Grotesk and body text uses Inter. The logo is drawn in `src/components/logo.tsx`; the favicon (`src/app/icon.svg`, `favicon.ico`), home-screen icon (`apple-icon.tsx`) and link preview (`opengraph-image.tsx`) use the same mark.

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
docker compose up -d          # Postgres on port 5433 (plus a test database) and S3 storage on 8333
npm run db:migrate            # create the tables
npm run db:seed               # optional: demo students, alumni, resumes, referrals and interviews
npm run dev                   # http://localhost:3000
```

**Signing in locally.** With `EMAIL_TRANSPORT="outbox"`, no email is sent. Each email is appended to `.outbox/emails.jsonl`; open that file to find your sign-in code. To sign in as an admin, use an address listed in `ADMIN_EMAILS`.

Postgres runs on port **5433**, not 5432, so it does not clash with a Postgres already installed on the machine.

## Environment variables

| Variable                            | Required       | What it does                                                                                  |
| ----------------------------------- | -------------- | --------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                      | Yes            | Postgres connection string.                                                                   |
| `AUTH_SECRET`                       | Yes            | At least 32 characters. Generate with `npx auth secret`.                                      |
| `AUTH_TRUST_HOST`                   | Outside Vercel | Set to `true` for local development and CI.                                                   |
| `APP_URL`                           | Yes            | Public base URL, used in links inside emails.                                                 |
| `EMAIL_TRANSPORT`                   | Yes            | `outbox` (writes to `.outbox/emails.jsonl`), `smtp` or `resend` (both send real email).       |
| `SMTP_HOST`                         | With `smtp`    | SMTP server, e.g. `smtp.gmail.com`.                                                           |
| `SMTP_PORT`                         | No             | `465` (default, TLS) or `587` (STARTTLS, which is then required).                             |
| `SMTP_USER`                         | With `smtp`    | SMTP login, usually the full email address.                                                   |
| `SMTP_PASS`                         | With `smtp`    | SMTP password. For Gmail, an app password (see below).                                        |
| `RESEND_API_KEY`                    | With `resend`  | Resend API key.                                                                               |
| `EMAIL_FROM`                        | Yes            | Sender, e.g. `Parul Alumni Connect <noreply@your-domain>`.                                    |
| `ADMIN_EMAILS`                      | No             | Comma-separated addresses that get the admin role when they first sign in.                    |
| `STORAGE_DRIVER`                    | No             | `local` (default, development only) or `s3`. Production refuses `local`.                      |
| `UPLOAD_DIR`                        | No             | Folder for resumes with the `local` driver. Defaults to `.uploads`.                           |
| `S3_ENDPOINT`                       | With `s3`      | Bucket endpoint, e.g. `https://s3.us-west-004.backblazeb2.com`.                               |
| `S3_REGION`                         | No             | Bucket region, e.g. `us-west-004`. Defaults to `auto`.                                        |
| `S3_BUCKET`                         | With `s3`      | Bucket name. Keep the bucket private.                                                         |
| `S3_ACCESS_KEY_ID`                  | With `s3`      | Access key for the bucket.                                                                    |
| `S3_SECRET_ACCESS_KEY`              | With `s3`      | Secret for that key.                                                                          |
| `ALLOW_LOCAL_STORAGE_IN_PRODUCTION` | No             | Only for trying a production build locally with the `local` driver.                           |
| `CRON_SECRET`                       | No             | Secret for scheduled jobs, at least 32 characters. Empty switches them off (they answer 404). |
| `ALLOW_OUTBOX_IN_PRODUCTION`        | No             | Only for the end-to-end test run. The server refuses `outbox` in production otherwise.        |
| `TEST_DATABASE_URL`                 | No             | Database for tests. Defaults to `alumni_portal_test` on port 5433.                            |

### Sending real email

Set `EMAIL_TRANSPORT` to `smtp` to send through any SMTP server with Nodemailer, or to `resend` to use [Resend](https://resend.com).

**Gmail (no domain needed):**

1. Turn on 2-Step Verification for the Google account.
2. Create an app password: Google Account → Security → App passwords. Your normal password will not work.
3. Set:

   ```env
   EMAIL_TRANSPORT="smtp"
   SMTP_HOST="smtp.gmail.com"
   SMTP_PORT="465"
   SMTP_USER="yourname@gmail.com"
   SMTP_PASS="abcd efgh ijkl mnop"
   EMAIL_FROM="Parul Alumni Connect <yourname@gmail.com>"
   ```

Gmail sends only as your own address, so `EMAIL_FROM` must use it, and a personal account can send to about 500 recipients a day. Other providers (Brevo, Zoho, Outlook, a college mail server) work the same way with their own host, port and login. For better delivery to strict college mail servers, send from your own verified domain later.

If sending fails, the login page says the code could not be sent and the server log shows the reason code, e.g. `Email send failed: EAUTH` for a wrong user or password.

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
    alumni/         Alumni directory (search by company and skill)
    profile/        Profile form and resume upload
    referrals/      Student's requests; new/ request form; inbox/ alumnus's inbox
    interviews/     Both sides' interviews; slots/ alumnus's times; book/[alumniId] booking form
    resumes/[id]    Resume download (owner, admins, alumni it was sent to)
    admin/          verifications/ review queue; referrals/ read-only overview of all requests
  server/           Business logic: authorization, onboarding, verification, profiles, resumes, referrals, interviews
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

**File storage.** Resumes are stored through the `FileStorage` interface in `src/lib/storage.ts`. With `STORAGE_DRIVER=local` (the default) they go to `UPLOAD_DIR` on disk, which is fine for development. Hosts without a lasting disk, such as Vercel, need `STORAGE_DRIVER=s3`: any S3-compatible bucket works, and the server refuses to start in production with `local`. Files are checked to really be PDFs (not only named `.pdf`), are always downloaded rather than shown inline, and are served only through `/resumes/[id]`, which checks who is asking and then reads the file from storage. The bucket stays private, and there are no public or signed links.

Setting up a free Backblaze B2 bucket (10 GB free, no card needed at the time of writing):

1. Create a Backblaze account and a **private** bucket, e.g. `portal-resumes`. Note its endpoint, e.g. `s3.us-west-004.backblazeb2.com`.
2. Under Application Keys, add a key limited to that bucket with read and write access.
3. Set `STORAGE_DRIVER=s3`, `S3_ENDPOINT=https://<endpoint>`, `S3_REGION=<the part after "s3.", e.g. us-west-004>`, `S3_BUCKET`, `S3_ACCESS_KEY_ID` (the keyID) and `S3_SECRET_ACCESS_KEY` (the applicationKey).

Cloudflare R2 also works: use `https://<account-id>.r2.cloudflarestorage.com` as the endpoint and `auto` as the region.

Locally, `docker compose up -d` also starts SeaweedFS, an S3-compatible server on port 8333 (keys in `docker/s3.json`). The storage tests and the end-to-end run use it, so the S3 driver is tested against a real S3 API.

**Double bookings.** A partial unique index allows one booking per slot that is not cancelled. Bookings also take a per-student Postgres advisory lock and a row lock on the slot, so the "2 upcoming" limit holds even with two tabs, and a slot cannot be booked while it is being removed. Adding a time takes a per-alumnus lock, so two times added at once cannot overlap.

**Scheduled jobs.** `GET /api/cron/expire-referrals` expires overdue referral requests and emails the students, then answers `{ "expired": <count> }`. It runs only for requests with `Authorization: Bearer <CRON_SECRET>`, and answers 404 when `CRON_SECRET` is not set. `vercel.json` runs it daily at 09:00 IST (`30 3 * * *` UTC); on Vercel, set `CRON_SECRET` and Vercel Cron sends the header itself. Elsewhere, call it from any scheduler:

```bash
curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://your-domain/api/cron/expire-referrals
```

Pages also expire requests when they read them, so a missed run only delays the emails.

**Testing on Windows.** Run tests from a terminal whose current folder starts with an upper-case `C:\`. From a lower-case `c:\` (as VS Code sometimes opens it), Vitest loads itself twice and every test file fails to start with "Cannot read properties of undefined (reading 'config')".

**Database tables.** `users`, `verification_requests`, `student_profiles`, `alumni_profiles`, `resumes`, `referral_requests`, `interview_slots`, `mock_interviews`, and three tables needed by the setup above: `sessions` and `verification_tokens` (Auth.js) and `rate_limits`.
