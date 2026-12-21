import { getEnv } from "@/lib/env";
import { runCronJob } from "@/server/cron";
import { expireOverdueReferrals } from "@/server/referral";

/**
 * Daily job (see vercel.json): expires referral requests with no answer in 14 days and
 * emails the students. Pages also expire them on read, so a missed run only delays emails.
 */
export async function GET(request: Request): Promise<Response> {
  return runCronJob("expire-referrals", request, getEnv().CRON_SECRET, async () => ({
    expired: await expireOverdueReferrals(),
  }));
}
