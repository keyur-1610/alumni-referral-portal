import { type Browser, expect, type Page, test } from "@playwright/test";
import { E2E_DIRECTORY_ADMIN_EMAIL } from "../../playwright.config";
import { codeSentTo, expectAccessible, signIn, uniqueCollegeEmail, uniqueEmail } from "./helpers";

const PDF = Buffer.from("%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n");

/** Signs up an alumnus, has the admin approve them, and returns their page. */
async function approvedAlumnus(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  const collegeEmail = uniqueCollegeEmail();
  await signIn(page, uniqueEmail("dir-alumnus"));
  await page.getByLabel("I am an alumnus / alumna").check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/alumni\/verify/);
  const since = new Date(Date.now() - 1000);
  await page.getByLabel("College email", { exact: true }).fill(collegeEmail);
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill(await codeSentTo(collegeEmail, since));
  await page.getByRole("button", { name: "Confirm code" }).click();
  await expect(page.getByText("Waiting for admin approval")).toBeVisible();

  const admin = await (await browser.newContext()).newPage();
  await signIn(admin, E2E_DIRECTORY_ADMIN_EMAIL);
  await admin.goto("/admin/verifications");
  const card = admin.getByRole("listitem").filter({ hasText: collegeEmail });
  await card.getByRole("button", { name: /^Approve/ }).click();
  await expect(card).toHaveCount(0);
  await admin.context().close();
  return page;
}

async function newStudent(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await signIn(page, uniqueCollegeEmail());
  await page.getByLabel("I am a student").check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/profile/);
  return page;
}

test("a student fills in their profile and manages their resume", async ({ browser }) => {
  test.setTimeout(60_000);
  const page = await newStudent(browser);
  await expectAccessible(page);

  // Errors are shown next to the fields, and typed values are kept.
  await page.getByLabel("Full name").fill("Test Student");
  await page.getByLabel("LinkedIn (optional)").fill("https://example.com/me");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.locator("#branch-error")).toHaveText("Choose your branch");
  await expect(page.getByText("Use a link to your linkedin.com profile")).toBeVisible();
  await expect(page.getByLabel("Full name")).toHaveValue("Test Student");
  await expectAccessible(page);

  await page.getByLabel("Branch").selectOption("Information Technology");
  await page.getByLabel("Expected graduation year").fill(String(new Date().getFullYear() + 1));
  await page.getByLabel("Skills (optional)").fill("Python, SQL");
  await page.getByLabel("LinkedIn (optional)").fill("linkedin.com/in/test-student");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile saved.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Skills (optional)")).toHaveValue("Python, SQL");

  // A file that is not really a PDF is refused.
  await page.getByLabel("Upload a PDF").setInputFiles({
    name: "resume.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("<html>not a pdf</html>"),
  });
  await page.getByRole("button", { name: "Upload resume" }).click();
  await expect(page.getByText("Upload your resume as a PDF file")).toBeVisible();

  await page.getByLabel("Upload a PDF").setInputFiles({
    name: "Test Student CV.pdf",
    mimeType: "application/pdf",
    buffer: PDF,
  });
  await page.getByRole("button", { name: "Upload resume" }).click();
  await expect(page.getByText("Resume uploaded.")).toBeVisible();
  await expect(page.getByText("Test Student CV.pdf")).toBeVisible();
  await expectAccessible(page);

  // The owner can download it; another student cannot.
  const href = await page.getByRole("link", { name: "Download" }).getAttribute("href");
  const own = await page.request.get(href!);
  expect(own.status()).toBe(200);
  expect(own.headers()["content-type"]).toBe("application/pdf");
  expect(own.headers()["content-disposition"]).toContain("attachment");
  expect((await own.body()).subarray(0, 5).toString()).toBe("%PDF-");
  const other = await newStudent(browser);
  expect((await other.request.get(href!)).status()).toBe(404);
  await other.context().close();

  // Deleting asks for confirmation, then removes it.
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("Resume deleted.")).toBeVisible();
  await expect(page.getByText("You have not uploaded a resume yet.")).toBeVisible();
  expect((await page.request.get(href!)).status()).toBe(404);

  await page.context().close();
});

test("students find verified alumni by company and skill", async ({ browser }) => {
  // Signs up an alumnus, an admin and a student: slower than the default timeout allows.
  test.setTimeout(90_000);
  const company = `Acme ${Date.now()}`;
  const skill = `Rust${Math.floor(Math.random() * 1e6)}`;

  const alumnus = await approvedAlumnus(browser);
  await alumnus.goto("/profile");
  await alumnus.getByLabel("Full name").fill("Directory Alumnus");
  await alumnus.getByLabel("Branch").selectOption("Computer Science and Engineering");
  await alumnus.getByLabel("Graduation year").fill("2020");
  await alumnus.getByLabel("Current company").fill(company);
  await alumnus.getByLabel("Job title").fill("Engineer");
  await alumnus.getByLabel("Skills (optional)").fill(`${skill}, Go`);
  await expect(alumnus.getByLabel("Open to referrals")).toBeChecked();
  await alumnus.getByRole("button", { name: "Save profile" }).click();
  await expect(alumnus.getByText("Profile saved.")).toBeVisible();
  await expectAccessible(alumnus);

  // Alumni cannot browse the directory.
  await alumnus.goto("/alumni");
  await expect(alumnus).toHaveURL(/\/forbidden/);
  await alumnus.context().close();

  const student = await newStudent(browser);
  await student.getByRole("link", { name: "Find alumni" }).click();
  await expect(student).toHaveURL(/\/alumni$/);

  await student.getByLabel("Company", { exact: true }).fill(company.toLowerCase());
  await student.getByLabel("Skill", { exact: true }).fill(skill.toUpperCase());
  await student.getByRole("button", { name: "Search" }).click();
  const card = student.getByRole("listitem").filter({ hasText: "Directory Alumnus" });
  await expect(card).toBeVisible();
  await expect(card.getByText("Open to referrals")).toBeVisible();
  await expect(student.getByText("1 alumnus found.")).toBeVisible();
  await expectAccessible(student);

  // A skill is matched whole, not as part of a word.
  await student.getByLabel("Skill", { exact: true }).fill(skill.slice(0, -1));
  await student.getByRole("button", { name: "Search" }).click();
  await expect(student.getByText("No alumni found.")).toBeVisible();

  await student.getByRole("link", { name: "Clear filters" }).click();
  await expect(student).toHaveURL(/\/alumni$/);
  await student.context().close();
});
