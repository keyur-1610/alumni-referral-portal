import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { Resend } from "resend";
import { getEnv } from "@/lib/env";

export type EmailMessage = { to: string; subject: string; text: string; html: string };
export type SendEmail = (message: EmailMessage) => Promise<void>;

export const OUTBOX_FILE = path.join(process.cwd(), ".outbox", "emails.jsonl");

let resend: Resend | undefined;

/** Sends through Resend, or appends to the local outbox file in development and tests. */
export const sendEmail: SendEmail = async (message) => {
  const env = getEnv();
  if (env.EMAIL_TRANSPORT === "outbox") {
    await mkdir(path.dirname(OUTBOX_FILE), { recursive: true });
    await appendFile(
      OUTBOX_FILE,
      JSON.stringify({ ...message, sentAt: new Date().toISOString() }) + "\n",
      "utf8",
    );
    if (env.NODE_ENV === "development") {
      console.info(`[email outbox] to=${message.to} subject="${message.subject}"`);
    }
    return;
  }
  resend ??= new Resend(env.RESEND_API_KEY);
  const { error } = await resend.emails.send({
    from: env.EMAIL_FROM,
    to: message.to,
    subject: message.subject,
    text: message.text,
    html: message.html,
  });
  if (error) throw new Error(`Email send failed: ${error.name}`);
};
