import { expect, test } from "@playwright/test";
import { E2E_OVERVIEW_ADMIN_EMAIL } from "../../playwright.config";
import { alumnusOpenToReferrals, expectAccessible, signIn, studentWithResume } from "./helpers";

test("an admin looks through referral requests with filters", async ({ browser }) => {
  test.setTimeout(120_000);
  const company = `Umbrella ${Date.now()}`;
  const alumnus = await alumnusOpenToReferrals(browser, E2E_OVERVIEW_ADMIN_EMAIL, company);
  const student = await studentWithResume(browser);

  await student.goto(`/alumni?company=${encodeURIComponent(company)}`);
  await student.getByRole("link", { name: "Ask for a referral from Referral Alumnus" }).click();
  await student.getByLabel(`Role at ${company}`).fill("QA Intern");
  await student
    .getByLabel("Message")
    .fill("I automated the test suite for our college fest app and would love this role.");
  await student.getByRole("button", { name: "Send request" }).click();
  await expect(student).toHaveURL(/\/referrals\?sent=1/);

  // The admin dashboard links to the page.
  const admin = await (await browser.newContext()).newPage();
  await signIn(admin, E2E_OVERVIEW_ADMIN_EMAIL);
  await admin.goto("/dashboard");
  await admin.getByRole("link", { name: "View requests" }).click();
  await expect(admin).toHaveURL(/\/admin\/referrals/);
  await expect(admin.getByRole("heading", { name: "Referral requests", level: 1 })).toBeVisible();
  await expectAccessible(admin);

  // Filtering by company finds the request; its details include the message and resume.
  await admin.getByLabel("Company").fill(company);
  await admin.getByRole("button", { name: "Filter" }).click();
  await expect(admin).toHaveURL(/company=/);
  await expect(admin.getByText("1 request found.")).toBeVisible();
  const card = admin.getByRole("listitem").filter({ hasText: `QA Intern at ${company}` });
  await expect(card.getByText("Waiting for reply")).toBeVisible();
  // Name and email of each side (the resume's file name also contains the student's name).
  await expect(card.getByRole("definition").filter({ hasText: "Referral Student" })).toHaveCount(1);
  await expect(card.getByRole("definition").filter({ hasText: "Referral Alumnus" })).toHaveCount(1);
  await card.getByText("Details").click();
  await expect(card.getByText("I automated the test suite")).toBeVisible();
  const href = await card.getByRole("link", { name: /Download resume/ }).getAttribute("href");
  expect((await admin.request.get(href!)).status()).toBe(200);
  await expectAccessible(admin);

  // Other filters narrow it down, and the person filter matches either side.
  await admin.getByLabel("Status").selectOption("REFERRED");
  await admin.getByRole("button", { name: "Filter" }).click();
  await expect(admin.getByText("No requests found.")).toBeVisible();
  await admin.getByLabel("Status").selectOption("");
  await admin.getByLabel("Only requests waiting more than 7 days for a reply").check();
  await admin.getByRole("button", { name: "Filter" }).click();
  await expect(admin.getByText("No requests found.")).toBeVisible();
  await admin.getByRole("link", { name: "Clear filters" }).click();
  await expect(admin).toHaveURL(/\/admin\/referrals$/);
  await expect(
    admin.getByLabel("Only requests waiting more than 7 days for a reply"),
  ).not.toBeChecked();
  await admin.getByLabel("Company").fill(company);
  await admin.getByLabel("Student or alumnus").fill("referral alumnus");
  await admin.getByRole("button", { name: "Filter" }).click();
  await expect(admin.getByText("1 request found.")).toBeVisible();

  // The page is for admins only.
  await student.goto("/admin/referrals");
  await expect(student).toHaveURL(/\/forbidden/);
  await alumnus.goto("/admin/referrals");
  await expect(alumnus).toHaveURL(/\/forbidden/);

  await admin.context().close();
  await student.context().close();
  await alumnus.context().close();
});
