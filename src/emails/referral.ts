import type { EmailMessage } from "@/lib/email";
import { emailLayout, escapeHtml } from "./layout";

/** To the alumnus: a student asked them for a referral. */
export function newReferralRequestEmail(
  to: string,
  request: { studentName: string; roleTitle: string; company: string; message: string },
  appUrl: string,
): EmailMessage {
  const inbox = `${appUrl}/referrals/inbox`;
  const subject = `${request.studentName} asked you for a referral`;
  const summary = `${request.studentName} asked you for a referral for the ${request.roleTitle} role at ${request.company}.`;
  return {
    to,
    subject,
    text: `${summary}\n\nTheir message:\n${request.message}\n\nOpen the request to see their profile and resume: ${inbox}`,
    html: emailLayout(
      subject,
      `<p>${escapeHtml(summary)}</p>
<p><strong>Their message:</strong></p>
<p style="white-space:pre-wrap">${escapeHtml(request.message)}</p>
<p><a href="${escapeHtml(inbox)}">See their profile and resume</a></p>`,
    ),
  };
}

const UPDATE_TEXT = {
  ACCEPTED: {
    subject: "accepted your referral request",
    text: "agreed to refer you. They will mark the request as referred once they submit it.",
  },
  DECLINED: {
    subject: "declined your referral request",
    text: "cannot refer you this time. You can ask other alumni.",
  },
  REFERRED: {
    subject: "referred you",
    text: "submitted your referral. Watch your inbox for a message from the company.",
  },
} as const;

/** To the student: the alumnus changed the status of their request. */
export function referralUpdateEmail(
  to: string,
  update: {
    alumnusName: string;
    status: keyof typeof UPDATE_TEXT;
    roleTitle: string;
    company: string;
    note?: string;
  },
  appUrl: string,
): EmailMessage {
  const page = `${appUrl}/referrals`;
  const copy = UPDATE_TEXT[update.status];
  const subject = `${update.alumnusName} ${copy.subject}`;
  const summary = `${update.alumnusName} ${copy.text}`;
  const role = `Role: ${update.roleTitle} at ${update.company}`;
  const noteText = update.note ? `\n\nTheir note:\n${update.note}` : "";
  const noteHtml = update.note
    ? `<p><strong>Their note:</strong></p><p style="white-space:pre-wrap">${escapeHtml(update.note)}</p>`
    : "";
  return {
    to,
    subject,
    text: `${summary}\n\n${role}${noteText}\n\nSee all your requests: ${page}`,
    html: emailLayout(
      subject,
      `<p>${escapeHtml(summary)}</p>
<p>${escapeHtml(role)}</p>
${noteHtml}
<p><a href="${escapeHtml(page)}">See all your requests</a></p>`,
    ),
  };
}
