import { expect, test } from "@playwright/test";
import { E2E_CRON_SECRET } from "../../playwright.config";

test("the expiry job runs only with the cron secret", async ({ request }) => {
  const url = "/api/cron/expire-referrals";

  const anonymous = await request.get(url);
  expect(anonymous.status()).toBe(401);
  const wrong = await request.get(url, { headers: { authorization: "Bearer not-the-secret" } });
  expect(wrong.status()).toBe(401);

  const ok = await request.get(url, { headers: { authorization: `Bearer ${E2E_CRON_SECRET}` } });
  expect(ok.status()).toBe(200);
  expect(ok.headers()["cache-control"]).toContain("no-store");
  const body = (await ok.json()) as { expired: unknown };
  expect(typeof body.expired).toBe("number");
});
