import type { EmailMessage } from "@/lib/email";
import { emailLayout, escapeHtml } from "./layout";

export function verificationResultEmail(
  to: string,
  result: { approved: true } | { approved: false; note: string },
  appUrl: string,
): EmailMessage {
  const dashboard = `${appUrl}/dashboard`;
  if (result.approved) {
    const subject = "Your alumni account is approved";
    return {
      to,
      subject,
      text: `An admin approved your alumni verification. You can now use alumni features: ${dashboard}`,
      html: emailLayout(
        subject,
        `<p>An admin approved your alumni verification. You can now use alumni features.</p>
<p><a href="${escapeHtml(dashboard)}">Open your dashboard</a></p>`,
      ),
    };
  }
  const subject = "Your alumni verification was not approved";
  return {
    to,
    subject,
    text: `An admin did not approve your alumni verification.\n\nReason: ${result.note}\n\nYou can submit a new request: ${dashboard}`,
    html: emailLayout(
      subject,
      `<p>An admin did not approve your alumni verification.</p>
<p><strong>Reason:</strong> ${escapeHtml(result.note)}</p>
<p><a href="${escapeHtml(dashboard)}">You can submit a new request</a></p>`,
    ),
  };
}
