import { Inject, Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createTransport, type Transporter } from "nodemailer";

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transport: Transporter | null;

  constructor(@Inject(ConfigService) private readonly config: ConfigService) {
    const url = config.get<string>("SMTP_URL");
    this.transport = url ? createTransport(url) : null;
  }

  sendVerification(to: string, token: string): void {
    this.sendLink(to, "Verify your OliveTrack account", "verify-email", token);
  }

  sendPasswordReset(to: string, token: string): void {
    this.sendLink(to, "Reset your OliveTrack password", "reset-password", token);
  }

  sendInvitation(to: string, token: string): void {
    this.sendLink(to, "You have been invited to OliveTrack", "accept-invitation", token);
  }

  sendAccountExists(to: string): void {
    this.send(
      to,
      "You already have an OliveTrack account",
      "Someone tried to register with this address. If it was you, sign in or reset your password.",
    );
  }

  private sendLink(to: string, subject: string, path: string, token: string): void {
    const origin = this.config.get<string>("WEB_ORIGIN") ?? "http://localhost:5173";
    // The token goes in the fragment so that it does not reach web server logs.
    this.send(to, subject, `${subject}:\n\n${origin}/${path}#token=${token}`);
  }

  /** Not awaited: a delivery failure must not fail or slow down the request (users can resend). */
  private send(to: string, subject: string, text: string): void {
    if (!this.transport) {
      this.logger.warn(`SMTP_URL is not set, email not sent: ${subject}`);
      return;
    }
    const from = this.config.get<string>("MAIL_FROM") ?? "OliveTrack <no-reply@olivetrack.local>";
    this.transport
      .sendMail({ from, to, subject, text })
      .catch((error: Error) => this.logger.error(`Email delivery failed: ${error.message}`));
  }
}
