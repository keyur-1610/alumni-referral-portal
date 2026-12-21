import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Whether a request may run a scheduled job. Callers send `Authorization: Bearer <secret>`,
 * which is what Vercel Cron sends when CRON_SECRET is set.
 */
export function checkCronRequest(
  request: Request,
  secret: string | undefined,
): "disabled" | "unauthorized" | "ok" {
  if (!secret) return "disabled";
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer (.+)$/.exec(header);
  if (!match?.[1]) return "unauthorized";
  // Hash both sides so they have the same length, then compare in constant time.
  const given = createHash("sha256").update(match[1]).digest();
  const expected = createHash("sha256").update(secret).digest();
  return timingSafeEqual(given, expected) ? "ok" : "unauthorized";
}

const NO_STORE = { "Cache-Control": "no-store" };

/** Runs `job` for an authorised cron request and returns its result as JSON. */
export async function runCronJob<T extends Record<string, unknown>>(
  name: string,
  request: Request,
  secret: string | undefined,
  job: () => Promise<T>,
): Promise<Response> {
  const check = checkCronRequest(request, secret);
  // Switched off: answer as if the route did not exist.
  if (check === "disabled") return new Response("Not found", { status: 404, headers: NO_STORE });
  if (check === "unauthorized") {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }
  const result = await job();
  console.info(`[cron] ${name}`, JSON.stringify(result));
  return Response.json(result, { headers: NO_STORE });
}
