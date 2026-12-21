import { type Browser, expect, type Page, test } from "@playwright/test";
import { E2E_REFERRAL_ADMIN_EMAIL } from "../../playwright.config";
import { approvedAlumnus, expectAccessible, newStudent, PDF } from "./helpers";

async function alumnusOpenToReferrals(browser: Browser, company: string): Promise<Page> {
  const page = await approvedAlumnus(browser, E2E_REFERRAL_ADMIN_EMAIL);
  await page.goto("/profile");
  await page.getByLabel("Full name").fill("Referral Alumnus");
  await page.getByLabel("Branch").selectOption("Computer Science and Engineering");
  await page.getByLabel("Graduation year").fill("2019");
  await page.getByLabel("Current company").fill(company);
  await page.getByLabel("Job title").fill("Senior Engineer");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile saved.")).toBeVisible();
  return page;
}

async function studentWithResume(browser: Browser): Promise<Page> {
  const page = await newStudent(browser);
  await page.getByLabel("Full name").fill("Referral Student");
  await page.getByLabel("Branch").selectOption("Information Technology");
  await page.getByLabel("Expected graduation year").fill(String(new Date().getFullYear() + 1));
  await page.getByLabel("Skills (optional)").fill("TypeScript, SQL");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile saved.")).toBeVisible();
  await page.getByLabel("Upload a PDF").setInputFiles({
    name: "Referral Student CV.pdf",
    mimeType: "application/pdf",
    buffer: PDF,
  });
  await page.getByRole("button", { name: "Upload resume" }).click();
  await expect(page.getByText("Resume uploaded.")).toBeVisible();
  return page;
}

test("a student asks an alumnus for a referral and follows it to the end", async ({ browser }) => {
  // Signs up an alumnus, an admin and a student: slower than the default timeout allows.
  test.setTimeout(120_000);
  const company = `Globex ${Date.now()}`;
  const alumnus = await alumnusOpenToReferrals(browser, company);
  const student = await studentWithResume(browser);

  // The student finds the alumnus and opens the request form from their card.
  await student.goto(`/alumni?company=${encodeURIComponent(company)}`);
  await student.getByRole("link", { name: "Ask for a referral from Referral Alumnus" }).click();
  await expect(student).toHaveURL(/\/referrals\/new\?to=/);
  await expect(
    student.getByRole("heading", { name: "Ask Referral Alumnus for a referral" }),
  ).toBeVisible();
  await expectAccessible(student);

  // Errors are shown next to the fields, and typed values are kept.
  await student.getByLabel(`Role at ${company}`).fill("Backend Intern");
  await student.getByLabel("Message").fill("Too short");
  await student.getByRole("button", { name: "Send request" }).click();
  await expect(student.locator("#message-error")).toContainText("at least 30 characters");
  await expect(student.getByLabel(`Role at ${company}`)).toHaveValue("Backend Intern");
  await expectAccessible(student);

  await student.getByLabel("Link to the job posting (optional)").fill("jobs.example.com/42");
  await student
    .getByLabel("Message")
    .fill("I built a payments API in TypeScript and SQL and would love to join your team.");
  await student.getByRole("button", { name: "Send request" }).click();
  await expect(student).toHaveURL(/\/referrals\?sent=1/);
  await expect(student.getByText("Request sent. We emailed the alumnus.")).toBeVisible();
  const sent = student.getByRole("listitem").filter({ hasText: `Backend Intern at ${company}` });
  await expect(sent.getByText("Waiting for reply")).toBeVisible();
  await expectAccessible(student);

  // A second request to the same alumnus is blocked while the first is open.
  await student.goto(`/alumni?company=${encodeURIComponent(company)}`);
  await student.getByRole("link", { name: "Ask for a referral from Referral Alumnus" }).click();
  await expect(
    student.getByText("You already have an open request with this alumnus."),
  ).toBeVisible();

  // The alumnus sees the request, can download the attached resume, and accepts it.
  await alumnus.goto("/dashboard");
  await expect(alumnus.getByText("1 student is waiting for your answer.")).toBeVisible();
  await alumnus.getByRole("link", { name: "Open requests" }).click();
  await expect(alumnus).toHaveURL(/\/referrals\/inbox/);
  const card = alumnus.getByRole("listitem").filter({ hasText: "Referral Student" });
  await expect(card.getByText("Backend Intern")).toBeVisible();
  await expect(card.getByText("https://jobs.example.com/42")).toBeVisible();
  const resumeHref = await card.getByRole("link", { name: /Download resume/ }).getAttribute("href");
  const download = await alumnus.request.get(resumeHref!);
  expect(download.status()).toBe(200);
  expect((await download.body()).subarray(0, 5).toString()).toBe("%PDF-");
  await expectAccessible(alumnus);

  await card.getByLabel(/Note to Referral Student/).fill("Happy to help, submitting this week.");
  await card.getByRole("button", { name: "Accept" }).click();
  await expect(card.getByText("Request accepted. The student has been told.")).toBeVisible();
  await expect(card.getByText("Accepted", { exact: true })).toBeVisible();
  await card.getByRole("button", { name: "Mark as referred" }).click();
  await expect(card.getByText("Marked as referred. The student has been told.")).toBeVisible();
  await expect(card.getByRole("button", { name: "Mark as referred" })).toHaveCount(0);
  await expectAccessible(alumnus);

  // The student sees the outcome and the alumnus's note; a closed request cannot be withdrawn.
  await student.goto("/referrals");
  await expect(sent.getByText("Referred", { exact: true })).toBeVisible();
  await expect(sent.getByText("Happy to help, submitting this week.")).toBeVisible();
  await expect(sent.getByRole("button", { name: /Withdraw/ })).toHaveCount(0);

  // Students cannot open the alumni inbox, and alumni cannot send requests.
  await student.goto("/referrals/inbox");
  await expect(student).toHaveURL(/\/forbidden/);
  await alumnus.goto("/referrals");
  await expect(alumnus).toHaveURL(/\/forbidden/);

  await student.context().close();
  await alumnus.context().close();
});

test("a student withdraws a request, and the alumnus loses access to the resume", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const company = `Initech ${Date.now()}`;
  const alumnus = await alumnusOpenToReferrals(browser, company);
  const student = await studentWithResume(browser);

  await student.goto(`/alumni?company=${encodeURIComponent(company)}`);
  await student.getByRole("link", { name: "Ask for a referral from Referral Alumnus" }).click();
  await student.getByLabel(`Role at ${company}`).fill("Data Analyst");
  await student
    .getByLabel("Message")
    .fill("I have two years of SQL projects and a published dashboard I would love to show.");
  await student.getByRole("button", { name: "Send request" }).click();
  await expect(student).toHaveURL(/\/referrals\?sent=1/);

  await alumnus.goto("/referrals/inbox");
  const card = alumnus.getByRole("listitem").filter({ hasText: "Referral Student" });
  const resumeHref = await card.getByRole("link", { name: /Download resume/ }).getAttribute("href");
  expect((await alumnus.request.get(resumeHref!)).status()).toBe(200);

  const sent = student.getByRole("listitem").filter({ hasText: `Data Analyst at ${company}` });
  await sent.getByRole("button", { name: `Withdraw Data Analyst at ${company}` }).click();
  await sent.getByRole("button", { name: "Yes, withdraw" }).click();
  await expect(sent.getByText("Withdrawn", { exact: true })).toBeVisible();

  await alumnus.reload();
  await expect(alumnus.getByText("No requests yet")).toBeVisible();
  expect((await alumnus.request.get(resumeHref!)).status()).toBe(404);

  await student.context().close();
  await alumnus.context().close();
});
