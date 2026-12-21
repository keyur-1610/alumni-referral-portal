import type { EmailMessage } from "@/lib/email";
import { formatTimeRange } from "@/lib/time";
import { INTERVIEW_TYPES, type InterviewTypeKey } from "@/lib/validation/interview";
import { emailLayout, escapeHtml } from "./layout";

type When = { startsAt: Date; endsAt: Date };

/** To the student or the alumnus: an interview was booked. */
export function interviewBookedEmail(
  to: string,
  booking: When & {
    recipient: "STUDENT" | "ALUMNI";
    otherName: string;
    type: InterviewTypeKey;
    meetingUrl: string;
    focusNote?: string;
  },
  appUrl: string,
): EmailMessage {
  const page = `${appUrl}/interviews`;
  const when = formatTimeRange(booking.startsAt, booking.endsAt);
  const kind = `${INTERVIEW_TYPES[booking.type]} mock interview`;
  const subject =
    booking.recipient === "ALUMNI"
      ? `${booking.otherName} booked a mock interview with you`
      : `Your mock interview with ${booking.otherName} is booked`;
  const summary =
    booking.recipient === "ALUMNI"
      ? `${booking.otherName} booked a ${kind} with you.`
      : `You booked a ${kind} with ${booking.otherName}.`;
  const noteText = booking.focusNote ? `\n\nWhat they want to practise:\n${booking.focusNote}` : "";
  const noteHtml = booking.focusNote
    ? `<p><strong>What they want to practise:</strong></p><p style="white-space:pre-wrap">${escapeHtml(booking.focusNote)}</p>`
    : "";
  return {
    to,
    subject,
    text: `${summary}\n\nWhen: ${when}\nMeeting link: ${booking.meetingUrl}${noteText}\n\nSee or cancel it: ${page}`,
    html: emailLayout(
      subject,
      `<p>${escapeHtml(summary)}</p>
<p><strong>When:</strong> ${escapeHtml(when)}<br><strong>Meeting link:</strong> <a href="${escapeHtml(booking.meetingUrl)}">${escapeHtml(booking.meetingUrl)}</a></p>
${noteHtml}
<p><a href="${escapeHtml(page)}">See or cancel it</a></p>`,
    ),
  };
}

/** To the other person: an interview was cancelled. */
export function interviewCancelledEmail(
  to: string,
  cancel: When & { byName: string; reason?: string },
  appUrl: string,
): EmailMessage {
  const page = `${appUrl}/interviews`;
  const when = formatTimeRange(cancel.startsAt, cancel.endsAt);
  const subject = `${cancel.byName} cancelled your mock interview`;
  const summary = `${cancel.byName} cancelled the mock interview on ${when}.`;
  const reasonText = cancel.reason ? `\n\nTheir reason:\n${cancel.reason}` : "";
  const reasonHtml = cancel.reason
    ? `<p><strong>Their reason:</strong></p><p style="white-space:pre-wrap">${escapeHtml(cancel.reason)}</p>`
    : "";
  return {
    to,
    subject,
    text: `${summary}${reasonText}\n\nSee your interviews: ${page}`,
    html: emailLayout(
      subject,
      `<p>${escapeHtml(summary)}</p>
${reasonHtml}
<p><a href="${escapeHtml(page)}">See your interviews</a></p>`,
    ),
  };
}

/** To the student: the alumnus left feedback. The feedback itself stays on the site. */
export function interviewFeedbackEmail(
  to: string,
  feedback: When & { alumnusName: string },
  appUrl: string,
): EmailMessage {
  const page = `${appUrl}/interviews`;
  const when = formatTimeRange(feedback.startsAt, feedback.endsAt);
  const subject = `${feedback.alumnusName} left feedback on your mock interview`;
  const summary = `${feedback.alumnusName} left feedback on your mock interview on ${when}.`;
  return {
    to,
    subject,
    text: `${summary}\n\nRead it: ${page}`,
    html: emailLayout(
      subject,
      `<p>${escapeHtml(summary)}</p>
<p><a href="${escapeHtml(page)}">Read the feedback</a></p>`,
    ),
  };
}
