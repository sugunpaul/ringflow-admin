import "server-only";

import { createTransport } from "nodemailer";
import { serverEnv } from "@/lib/env.server";

let transport: ReturnType<typeof createTransport> | null = null;
function getTransport() {
  if (!serverEnv.smtpUrl) return null;
  transport ??= createTransport(serverEnv.smtpUrl);
  return transport;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

const TEMPLATES = {
  verify_email: {
    subject: "Verify your RingFlow email address",
    intro: "Confirm your email address to log in to your RingFlow workspace. The link expires in 24 hours.",
    button: "Verify email",
  },
  reset_password: {
    subject: "Reset your RingFlow password",
    intro: "Use the button below to choose a new password. The link expires in 1 hour and can be used once.",
    button: "Choose a new password",
  },
  invite: {
    subject: "You've been invited to a RingFlow workspace",
    intro: "You've been invited to join your team on RingFlow. Choose a password to get started. The link expires in 7 days.",
    button: "Accept invitation",
  },
} as const;

/**
 * Sends an account email (same transport as Phase 1). Without SMTP settings,
 * development prints the link to the server console; production throws.
 */
export async function sendAccountEmail(kind: keyof typeof TEMPLATES, to: { email: string; name: string }, link: string, extra?: string): Promise<void> {
  const t = getTransport();
  const tpl = TEMPLATES[kind];
  if (!t || !serverEnv.mailFrom) {
    if (serverEnv.isProduction) throw new Error("Email is not configured (SMTP_URL / MAIL_FROM)");
    console.info(`\n[mail:dev] ${tpl.subject} — ${to.email}\n${link}\n`);
    return;
  }
  const name = to.name || "there";
  await t.sendMail({
    from: serverEnv.mailFrom,
    to: to.email,
    subject: tpl.subject,
    text: `Hi ${name},\n\n${extra ? `${extra}\n\n` : ""}${tpl.intro}\n\n${link}\n\nIf you weren't expecting this email, you can ignore it.\n\nRingFlow`,
    html: `<div style="font-family:Arial,sans-serif;color:#1B274A;max-width:520px">
  <p>Hi ${escapeHtml(name)},</p>
  ${extra ? `<p>${escapeHtml(extra)}</p>` : ""}
  <p>${escapeHtml(tpl.intro)}</p>
  <p style="margin:28px 0"><a href="${escapeHtml(link)}" style="background:#0b7a70;color:#ffffff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold">${escapeHtml(tpl.button)}</a></p>
  <p style="color:#5a6380;font-size:13px">If you weren't expecting this email, you can ignore it.</p>
</div>`,
  });
}
