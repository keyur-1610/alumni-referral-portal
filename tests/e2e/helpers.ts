import { readFile } from "node:fs/promises";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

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
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(
    results.violations.map(
      (v) => `${v.id}: ${v.help} [${v.nodes.map((n) => n.target.join(" ")).join(", ")}]`,
    ),
  ).toEqual([]);
}
