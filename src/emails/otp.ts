import type { EmailMessage } from "@/lib/email";
import { OTP_TTL_SECONDS } from "@/lib/otp";
import { emailLayout, escapeHtml } from "./layout";

const minutes = OTP_TTL_SECONDS / 60;

function codeEmail(to: string, subject: string, intro: string, code: string): EmailMessage {
  return {
    to,
    subject,
    text: `${intro}\n\nYour code: ${code}\n\nIt expires in ${minutes} minutes. If you did not ask for this, ignore this email.`,
    html: emailLayout(
      subject,
      `<p>${escapeHtml(intro)}</p>
<p style="font-size:32px;font-weight:bold;letter-spacing:6px;margin:16px 0">${escapeHtml(code)}</p>
<p>It expires in ${minutes} minutes. If you did not ask for this, ignore this email.</p>`,
    ),
  };
}

export function loginCodeEmail(to: string, code: string): EmailMessage {
  return codeEmail(to, `${code} is your login code`, "Use this code to sign in.", code);
}

export function collegeCodeEmail(to: string, code: string): EmailMessage {
  return codeEmail(
    to,
    `${code} is your alumni verification code`,
    "Use this code to confirm your college email for alumni verification.",
    code,
  );
}
