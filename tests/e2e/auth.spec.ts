import { expect, test } from "@playwright/test";
import { codeSentTo, expectAccessible, signIn, uniqueCollegeEmail, uniqueEmail } from "./helpers";

test("a student signs in with their college email and chooses the student role", async ({
  page,
}) => {
  await page.goto("/login");
  await expectAccessible(page);

  await signIn(page, uniqueCollegeEmail());
  await expect(page).toHaveURL(/\/onboarding\/role/);
  await expectAccessible(page);

  await page.getByLabel("I am a student").check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByRole("heading", { name: "Student account" })).toBeVisible();
  await expectAccessible(page);
});

test("someone with a personal email cannot choose the student role", async ({ page }) => {
  await signIn(page, uniqueEmail("personal"));
  await expect(page.getByLabel("I am a student")).toBeDisabled();
  await expect(page.getByLabel("I am an alumnus / alumna")).toBeEnabled();
});

test("a wrong login code shows a clear error", async ({ page }) => {
  const email = uniqueEmail("wrong-code");
  const since = new Date(Date.now() - 1000);
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Send me a code" }).click();
  await expect(page).toHaveURL(/\/login\/verify/);
  await expectAccessible(page);

  const code = await codeSentTo(email, since);
  await page.getByLabel("6-digit code").fill(code === "000000" ? "111111" : "000000");
  await page.getByRole("button", { name: "Sign in" }).click();
  // Next.js renders its own empty role="alert" route announcer, so match ours by text.
  await expect(page.getByRole("alert").filter({ hasText: "wrong or has expired" })).toBeVisible();

  // The right code still works after one wrong try.
  await page.getByLabel("6-digit code").fill(code);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/onboarding\/role/);
});

test("an invalid email is rejected with a field error", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email address").fill("not-an-email");
  await page.getByRole("button", { name: "Send me a code" }).click();
  await expect(page.getByText("Enter a valid email address").first()).toBeVisible();
  await expect(page.getByLabel("Email address")).toHaveAttribute("aria-invalid", "true");
});

test("signed-out visitors are sent to login", async ({ page }) => {
  await page.goto("/admin/verifications");
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);
});

test("a student cannot open the admin queue", async ({ page }) => {
  await signIn(page, uniqueCollegeEmail());
  await page.getByLabel("I am a student").check();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.goto("/admin/verifications");
  await expect(page).toHaveURL(/\/forbidden/);
  await expect(page.getByRole("heading", { name: /do not have access/ })).toBeVisible();
});
