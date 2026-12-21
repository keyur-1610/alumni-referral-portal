import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import pg from "pg";
import { E2E_EXPIRY_ADMIN_EMAIL } from "../../playwright.config";
import { alumnusOpenToReferrals, expectAccessible, studentWithResume } from "./helpers";

const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgresql://portal:portal@localhost:5433/alumni_portal_test";

/** Makes the request for this role look 15 days old. */
async function backdate(roleTitle: string): Promise<void> {
  const client = new pg.Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  try {
    const result = await client.query(
      `UPDATE referral_requests SET created_at = now() - interval '15 days' WHERE role_title = $1`,
      [roleTitle],
    );
    expect(result.rowCount).toBe(1);
  } finally {
    await client.end();
  }
}

test("an unanswered request expires after 14 days, and the student can ask again", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const company = `Wayne ${Date.now()}`;
  const role = `Cloud Intern ${Date.now()}`;
  const alumnus = await alumnusOpenToReferrals(browser, E2E_EXPIRY_ADMIN_EMAIL, company);
  const student = await studentWithResume(browser);

  await student.goto(`/alumni?company=${encodeURIComponent(company)}`);
  await student.getByRole("link", { name: "Ask for a referral from Referral Alumnus" }).click();
  await student.getByLabel(`Role at ${company}`).fill(role);
  await student
    .getByLabel("Message")
    .fill("I deployed three side projects on AWS and would love to grow on your cloud team.");
  await student.getByRole("button", { name: "Send request" }).click();
  await expect(student).toHaveURL(/\/referrals\?sent=1/);

  await alumnus.goto("/referrals/inbox");
  const inboxCard = alumnus.getByRole("listitem").filter({ hasText: "Referral Student" });
  const resumeHref = await inboxCard
    .getByRole("link", { name: /Download resume/ })
    .getAttribute("href");

  const studentEmail = await student.request
    .get("/api/auth/session")
    .then((r) => r.json() as Promise<{ user: { email: string } }>)
    .then((session) => session.user.email);

  // Two weeks pass with no answer.
  await backdate(role);
  const since = new Date(Date.now() - 1000);

  await student.reload();
  const card = student.getByRole("listitem").filter({ hasText: `${role} at ${company}` });
  await expect(card.getByText("Expired", { exact: true })).toBeVisible();
  await expect(card.getByText("did not answer within 14 days")).toBeVisible();
  await expect(card.getByRole("button", { name: /Withdraw/ })).toHaveCount(0);
  await expectAccessible(student);

  // The student was emailed once.
  const outbox = await readFile(path.join(process.cwd(), ".outbox", "emails.jsonl"), "utf8");
  const expiredEmails = outbox
    .split("\n")
    .filter(Boolean)
    .map(
      (line) => JSON.parse(line) as { to: string; subject: string; sentAt: string; text: string },
    )
    // Only emails to the student: the alumnus's "new request" email mentions the role too.
    .filter((e) => new Date(e.sentAt) >= since && e.text.includes(role) && e.to === studentEmail);
  expect(expiredEmails.map((e) => e.subject)).toEqual([
    "Your referral request to Referral Alumnus expired",
  ]);

  // The alumnus no longer sees it or the resume.
  await alumnus.reload();
  await expect(alumnus.getByText("No requests yet")).toBeVisible();
  expect((await alumnus.request.get(resumeHref!)).status()).toBe(404);

  // The student can ask the same alumnus again.
  await card.getByRole("link", { name: /Ask again/ }).click();
  await expect(student).toHaveURL(/\/referrals\/new\?to=/);
  await expect(student.getByLabel(`Role at ${company}`)).toBeVisible();

  await student.context().close();
  await alumnus.context().close();
});
