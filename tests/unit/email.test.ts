import nodemailer, { type SendMailOptions } from "nodemailer";
import { describe, expect, it } from "vitest";
import { smtpOptions, smtpSender } from "@/lib/email";
import { envSchema } from "@/lib/env";

const message = {
  to: "student@example.com",
  subject: "123456 is your login code",
  text: "Your code: 123456",
  html: "<p>Your code: <b>123456</b></p>",
};

describe("SMTP settings", () => {
  const base = {
    DATABASE_URL: "postgresql://x",
    AUTH_SECRET: "a".repeat(32),
    APP_URL: "http://localhost:3000",
    EMAIL_FROM: "Parul Alumni Connect <portal@example.com>",
  };
  const smtp = {
    EMAIL_TRANSPORT: "smtp",
    SMTP_HOST: "smtp.gmail.com",
    SMTP_USER: "portal@example.com",
    SMTP_PASS: "abcd efgh ijkl mnop",
  };
  const problems = (env: Record<string, string>) => {
    const result = envSchema.safeParse(env);
    return result.success ? [] : result.error.issues.map((issue) => issue.path.join("."));
  };

  it("accepts smtp with host, user and password, defaulting to port 465", () => {
    expect(envSchema.parse({ ...base, ...smtp })).toMatchObject({ SMTP_PORT: 465 });
    expect(envSchema.parse({ ...base, ...smtp, SMTP_PORT: "587" })).toMatchObject({
      SMTP_PORT: 587,
    });
  });

  it("needs host, user and password for smtp; empty values count as missing", () => {
    expect(problems({ ...base, EMAIL_TRANSPORT: "smtp", SMTP_HOST: "" }).sort()).toEqual([
      "SMTP_HOST",
      "SMTP_PASS",
      "SMTP_USER",
    ]);
  });

  it("rejects a port that is not a number in range", () => {
    expect(problems({ ...base, ...smtp, SMTP_PORT: "abc" })).toEqual(["SMTP_PORT"]);
    expect(problems({ ...base, ...smtp, SMTP_PORT: "70000" })).toEqual(["SMTP_PORT"]);
  });

  it("does not ask for SMTP settings with the other transports", () => {
    expect(problems({ ...base, EMAIL_TRANSPORT: "outbox" })).toEqual([]);
  });

  it("uses TLS from the start on 465 and requires STARTTLS on other ports", () => {
    const env = { SMTP_HOST: "smtp.gmail.com", SMTP_USER: "u", SMTP_PASS: "p" };
    expect(smtpOptions({ ...env, SMTP_PORT: 465 })).toMatchObject({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      requireTLS: false,
      auth: { user: "u", pass: "p" },
    });
    expect(smtpOptions({ ...env, SMTP_PORT: 587 })).toMatchObject({
      port: 587,
      secure: false,
      requireTLS: true,
    });
  });
});

describe("smtpSender", () => {
  it("builds the message with the sender, recipient, subject, text and HTML", async () => {
    let sent: { envelope: { from: string; to: string[] }; message: string } | undefined;
    const json = nodemailer.createTransport({ jsonTransport: true });
    const transporter = {
      async sendMail(mail: SendMailOptions) {
        sent = (await json.sendMail(mail)) as unknown as typeof sent;
      },
    };

    await smtpSender(transporter, "Parul Alumni Connect <portal@example.com>")(message);

    expect(sent!.envelope).toEqual({ from: "portal@example.com", to: ["student@example.com"] });
    expect(JSON.parse(sent!.message)).toMatchObject({
      from: { address: "portal@example.com", name: "Parul Alumni Connect" },
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
  });

  it("reports only the error code when the server refuses", async () => {
    const transporter = {
      async sendMail(): Promise<never> {
        throw Object.assign(new Error("535-5.7.8 Username and Password not accepted"), {
          code: "EAUTH",
        });
      },
    };

    const send = smtpSender(transporter, "portal@example.com");
    await expect(send(message)).rejects.toThrow(/^Email send failed: EAUTH$/);
  });
});
