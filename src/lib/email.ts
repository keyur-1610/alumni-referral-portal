import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
import nodemailer, { type SendMailOptions } from "nodemailer";
import type SMTPTransport from "nodemailer/lib/smtp-transport";
import { Resend } from "resend";
import { type Env, getEnv } from "@/lib/env";

export type EmailMessage = { to: string; subject: string; text: string; html: string };
export type SendEmail = (message: EmailMessage) => Promise<void>;

export const OUTBOX_FILE = path.join(process.cwd(), ".outbox", "emails.jsonl");

let resend: Resend | undefined;
let smtp: SendEmail | undefined;

/** Connection settings for EMAIL_TRANSPORT=smtp. */
export function smtpOptions(
  env: Pick<Env, "SMTP_HOST" | "SMTP_PORT" | "SMTP_USER" | "SMTP_PASS">,
): SMTPTransport.Options {
  const implicitTls = env.SMTP_PORT === 465;
  return {
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    // 465 speaks TLS from the first byte; other ports must upgrade with STARTTLS or fail.
    secure: implicitTls,
    requireTLS: !implicitTls,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
    // Fail fast: someone is waiting on the login page for this code.
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  };
}

type SmtpTransporter = { sendMail(mail: SendMailOptions): Promise<unknown> };

/** Sends each message through an SMTP transporter (Nodemailer). */
export function smtpSender(transporter: SmtpTransporter, from: string): SendEmail {
  return async (message) => {
    try {
      await transporter.sendMail({
        from,
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
      });
    } catch (error) {
      // Only the code (e.g. EAUTH, ETIMEDOUT): the full error can echo server replies.
      const code = (error as { code?: unknown }).code;
      throw new Error(`Email send failed: ${typeof code === "string" ? code : "SMTP error"}`, {
        cause: error,
      });
    }
  };
}

/** Sends through Resend or SMTP, or appends to the local outbox file in development and tests. */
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
  if (env.EMAIL_TRANSPORT === "smtp") {
    smtp ??= smtpSender(nodemailer.createTransport(smtpOptions(env)), env.EMAIL_FROM);
    return smtp(message);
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
