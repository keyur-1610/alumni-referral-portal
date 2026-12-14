import { expect, test } from "@playwright/test";
import { E2E_ADMIN_EMAIL } from "../../playwright.config";
import { codeSentTo, expectAccessible, signIn, uniqueCollegeEmail, uniqueEmail } from "./helpers";

test("alumnus verifies college email, admin approves, alumnus is verified", async ({ browser }) => {
  const alumniContext = await browser.newContext();
  const alumni = await alumniContext.newPage();
  const collegeEmail = uniqueCollegeEmail();

  // Alumnus signs in with a personal email and picks the alumni role.
  await signIn(alumni, uniqueEmail("alumnus"));
  await alumni.getByLabel("I am an alumnus / alumna").check();
  await alumni.getByRole("button", { name: "Continue" }).click();
  await expect(alumni).toHaveURL(/\/alumni\/verify/);
  await expectAccessible(alumni);

  // A non-college email is rejected.
  await alumni.getByLabel("College email", { exact: true }).fill("me@gmail.com");
  await alumni.getByRole("button", { name: "Send code" }).click();
  await expect(alumni.getByText(/13-digit enrollment number, e\.g\./).first()).toBeVisible();

  // Confirms the college email with the emailed code.
  const since = new Date(Date.now() - 1000);
  await alumni.getByLabel("College email", { exact: true }).fill(collegeEmail);
  await alumni.getByRole("button", { name: "Send code" }).click();
  await expect(alumni.getByText(`We sent a code to ${collegeEmail}`)).toBeVisible();
  await alumni.getByLabel("6-digit code").fill(await codeSentTo(collegeEmail, since));
  await alumni.getByRole("button", { name: "Confirm code" }).click();
  await expect(alumni.getByText("Waiting for admin approval")).toBeVisible();

  // Admin approves from the queue.
  const adminContext = await browser.newContext();
  const admin = await adminContext.newPage();
  await signIn(admin, E2E_ADMIN_EMAIL);
  await admin.goto("/admin/verifications");
  const card = admin.getByRole("listitem").filter({ hasText: collegeEmail });
  await expect(card).toBeVisible();
  await expectAccessible(admin);
  await card.getByRole("button", { name: /^Approve/ }).click();
  await expect(card).toHaveCount(0);

  // Alumnus now shows as verified.
  await alumni.goto("/dashboard");
  await expect(alumni.getByText("Your alumni account is verified.")).toBeVisible();

  await alumniContext.close();
  await adminContext.close();
});

test("admin rejects with a reason and the alumnus sees it", async ({ browser }) => {
  const alumniContext = await browser.newContext();
  const alumni = await alumniContext.newPage();
  const collegeEmail = uniqueCollegeEmail();

  await signIn(alumni, uniqueEmail("rejected"));
  await alumni.getByLabel("I am an alumnus / alumna").check();
  await alumni.getByRole("button", { name: "Continue" }).click();
  await expect(alumni).toHaveURL(/\/alumni\/verify/);
  const since = new Date(Date.now() - 1000);
  await alumni.getByLabel("College email", { exact: true }).fill(collegeEmail);
  await alumni.getByRole("button", { name: "Send code" }).click();
  await alumni.getByLabel("6-digit code").fill(await codeSentTo(collegeEmail, since));
  await alumni.getByRole("button", { name: "Confirm code" }).click();
  await expect(alumni.getByText("Waiting for admin approval")).toBeVisible();

  const adminContext = await browser.newContext();
  const admin = await adminContext.newPage();
  await signIn(admin, E2E_ADMIN_EMAIL);
  await admin.goto("/admin/verifications");
  const card = admin.getByRole("listitem").filter({ hasText: collegeEmail });
  await card.getByRole("button", { name: /^Reject/ }).click();
  await card.getByRole("button", { name: "Confirm reject" }).click();
  await expect(card.getByText(/Give a reason|at least 5/).first()).toBeVisible();
  await card.getByLabel(/Reason for rejecting/).fill("Could not find you in the graduate records.");
  await card.getByRole("button", { name: "Confirm reject" }).click();
  await expect(card).toHaveCount(0);

  await alumni.reload();
  await expect(alumni.getByText("Could not find you in the graduate records.")).toBeVisible();
  await expect(alumni.getByLabel("College email", { exact: true })).toBeVisible();

  await alumniContext.close();
  await adminContext.close();
});
