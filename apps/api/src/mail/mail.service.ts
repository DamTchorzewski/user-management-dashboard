import { Injectable, Logger } from "@nestjs/common";
import nodemailer, { type Transporter } from "nodemailer";
import { type Env, loadEnv } from "../config/env.js";

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

/** A short e-mail with one button, as plain text and HTML. */
export function linkEmail(input: {
  to: string;
  subject: string;
  greeting: string;
  lines: string[];
  action: string;
  url: string;
  footer: string;
}): MailMessage {
  const text = [
    input.greeting,
    "",
    ...input.lines,
    "",
    `${input.action}: ${input.url}`,
    "",
    input.footer,
  ].join("\n");
  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#111">
<p>${escapeHtml(input.greeting)}</p>
${input.lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("\n")}
<p><a href="${escapeHtml(input.url)}" style="display:inline-block;padding:10px 16px;background:#4338ca;color:#fff;border-radius:6px;text-decoration:none">${escapeHtml(input.action)}</a></p>
<p style="font-size:13px;color:#555">${escapeHtml(input.footer)}</p>
</body></html>`;
  return { to: input.to, subject: input.subject, text, html };
}

/**
 * Sends e-mail over SMTP (`SMTP_URL`, Mailpit in development). In tests without `SMTP_URL` the messages stay in
 * `outbox` instead.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly env: Env = loadEnv();
  private readonly transport: Transporter | null;
  readonly outbox: MailMessage[] = [];

  constructor() {
    const url =
      this.env.SMTP_URL ?? (this.env.NODE_ENV === "test" ? undefined : "smtp://localhost:1025");
    this.transport = url ? nodemailer.createTransport(url) : null;
  }

  /** Sends, or logs the failure: a mail server outage never fails the request (the link can be sent again). */
  async send(message: MailMessage): Promise<boolean> {
    if (!this.transport) {
      this.outbox.push(message);
      return true;
    }
    try {
      await this.transport.sendMail({ from: this.env.MAIL_FROM, ...message });
      return true;
    } catch (error) {
      this.logger.error(`Could not send "${message.subject}": ${(error as Error).message}`);
      return false;
    }
  }

  /** A link into the web app. */
  link(path: string): string {
    return new URL(path, this.env.APP_URL).toString();
  }
}
