import { readFile } from "node:fs/promises";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { type Browser, expect, type Page } from "@playwright/test";

const OUTBOX = path.join(process.cwd(), ".outbox", "emails.jsonl");

type OutboxEmail = { to: string; subject: string; text: string; sentAt: string };

/** Waits for the newest email to `to` sent after `since`, and returns its 6-digit code. */
export async function codeSentTo(to: string, since: Date): Promise<string> {
  let code: string | undefined;
  await expect
    .poll(
      async () => {
        const raw = await readFile(OUTBOX, "utf8").catch(() => "");
        const emails = raw
          .split("\n")
          .filter(Boolean)
          .map((line) => JSON.parse(line) as OutboxEmail)
          .filter((e) => e.to === to && new Date(e.sentAt) >= since);
        code = emails.at(-1)?.text.match(/\b(\d{6})\b/)?.[1];
        return code;
      },
      { message: `waiting for a code email to ${to}`, timeout: 10_000 },
    )
    .toBeTruthy();
  return code!;
}

/** Unique address per test run, so runs never collide. */
export function uniqueEmail(prefix: string): string {
  return `${prefix}.${Date.now()}.${Math.floor(Math.random() * 1e6)}@example.com`;
}

export function uniqueCollegeEmail(): string {
  const digits = `${Date.now()}${Math.floor(Math.random() * 10)}`.slice(-13).padStart(13, "1");
  return `${digits}@paruluniversity.ac.in`;
}

export async function signIn(page: Page, email: string): Promise<void> {
  // Each simulated user gets their own client IP, as real users would, so the
  // whole suite does not hit the per-IP limit on login codes.
  const octet = () => Math.floor(Math.random() * 254) + 1;
  await page.setExtraHTTPHeaders({
    "x-forwarded-for": `10.${octet()}.${octet()}.${octet()}`,
  });
  const since = new Date(Date.now() - 1000);
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Send me a code" }).click();
  await expect(page).toHaveURL(/\/login\/verify/);
  await page.getByLabel("6-digit code").fill(await codeSentTo(email, since));
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** Fails on any WCAG 2 A/AA violation found by axe. */
export async function expectAccessible(page: Page): Promise<void> {
  // Next.js streams <title> after the first paint; wait for it before auditing.
  await expect(page).toHaveTitle(/\S/);
  // A button still fading back from its disabled (pending) state fails the contrast check
  // at random. Settle every transition so axe sees the final colours.
  await page.addStyleTag({
    content: "*, *::before, *::after { transition: none !important; animation: none !important; }",
  });
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(
    results.violations.map(
      (v) => `${v.id}: ${v.help} [${v.nodes.map((n) => n.target.join(" ")).join(", ")}]`,
    ),
  ).toEqual([]);
}

export const PDF = Buffer.from("%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n");

/** Signs up an alumnus, has `adminEmail` approve them, and returns their page. */
export async function approvedAlumnus(browser: Browser, adminEmail: string): Promise<Page> {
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
  await signIn(admin, adminEmail);
  await admin.goto("/admin/verifications");
  const card = admin.getByRole("listitem").filter({ hasText: collegeEmail });
  await card.getByRole("button", { name: /^Approve/ }).click();
  await expect(card).toHaveCount(0);
  await admin.context().close();
  return page;
}

export async function newStudent(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await signIn(page, uniqueCollegeEmail());
  await page.getByLabel("I am a student").check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/profile/);
  return page;
}
