import NextAuth from "next-auth";
import type { EmailConfig } from "next-auth/providers";
import { loginCodeEmail } from "@/emails/otp";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { getEnv } from "@/lib/env";
import { generateOtp, OTP_TTL_SECONDS } from "@/lib/otp";
import { createAuthAdapter } from "@/server/auth/adapter";

export const EMAIL_PROVIDER_ID = "email-otp";

const env = getEnv();

/** Email provider that sends a 6-digit code instead of a magic link. */
const emailOtpProvider: EmailConfig = {
  id: EMAIL_PROVIDER_ID,
  type: "email",
  name: "Email code",
  from: env.EMAIL_FROM,
  maxAge: OTP_TTL_SECONDS,
  generateVerificationToken: generateOtp,
  async sendVerificationRequest({ identifier, token }) {
    await sendEmail(loginCodeEmail(identifier, token));
  },
  options: {},
};

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: createAuthAdapter(db, env.ADMIN_EMAILS),
  providers: [emailOtpProvider],
  session: { strategy: "database", maxAge: 30 * 24 * 60 * 60, updateAge: 24 * 60 * 60 },
  pages: {
    signIn: "/login",
    verifyRequest: "/login/verify",
    error: "/login/verify",
  },
  callbacks: {
    /** Soft-deleted accounts can neither request a code nor sign in. */
    async signIn({ user }) {
      if (!user.email) return false;
      const existing = await db.user.findUnique({
        where: { email: user.email.toLowerCase() },
        select: { deletedAt: true },
      });
      return !existing?.deletedAt;
    },
    session({ session, user }) {
      session.user.id = user.id;
      session.user.role = user.role;
      return session;
    },
  },
});
