"use server";

import { AuthError } from "next-auth";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { EMAIL_PROVIDER_ID, signIn } from "@/auth";
import type { FormState } from "@/lib/form-state";
import { OTP_TTL_SECONDS } from "@/lib/otp";
import { consumeRateLimit, minutesUntil, RATE_LIMITS } from "@/lib/rate-limit";
import { emailSchema } from "@/lib/validation/auth";
import { LOGIN_EMAIL_COOKIE } from "./constants";

/** Client IP. On Vercel, x-forwarded-for is set by the platform and cannot be spoofed. */
async function clientIp(): Promise<string> {
  const forwarded = (await headers()).get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || "unknown";
}

export async function requestLoginCode(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = emailSchema.safeParse(formData.get("email"));
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? "Enter a valid email address";
    return { status: "error", message, fieldErrors: { email: message } };
  }
  const email = parsed.data;

  const [byEmail, byIp] = await Promise.all([
    consumeRateLimit(`login-code:email:${email}`, RATE_LIMITS.loginCodeByEmail),
    consumeRateLimit(`login-code:ip:${await clientIp()}`, RATE_LIMITS.loginCodeByIp),
  ]);
  const blocked = [byEmail, byIp].find((r) => !r.allowed);
  if (blocked) {
    return {
      status: "error",
      message: `Too many code requests. Try again in ${minutesUntil(blocked.retryAfterSeconds)} minutes.`,
    };
  }

  try {
    await signIn(EMAIL_PROVIDER_ID, { email, redirect: false, redirectTo: "/dashboard" });
  } catch (error) {
    // AccessDenied (e.g. a deleted account) is treated like success, so the
    // form never reveals which accounts exist.
    if (!(error instanceof AuthError) || error.type !== "AccessDenied") {
      if (error instanceof AuthError) {
        // Auth.js keeps our error under cause.err, e.g. "Email send failed: EAUTH".
        const cause = (error.cause as { err?: unknown } | undefined)?.err;
        console.error(
          "Login code request failed",
          error.type,
          cause instanceof Error ? cause.message : "",
        );
        return { status: "error", message: "We could not send the code. Please try again." };
      }
      throw error;
    }
  }

  (await cookies()).set(LOGIN_EMAIL_COOKIE, email, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: OTP_TTL_SECONDS,
    path: "/",
  });
  redirect("/login/verify");
}
