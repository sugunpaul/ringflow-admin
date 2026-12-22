"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { acceptInvitations, recordSignIn } from "@/lib/auth/account";
import { actionFailure, zodFailure } from "@/lib/auth/action";
import { getDummyHash, hashPassword, verifyPassword } from "@/lib/auth/crypto";
import { can, type MemberRole, type Permission } from "@/lib/auth/permissions";
import { createSession, destroyAllSessions, destroySession } from "@/lib/auth/session";
import { consumeToken, issueToken } from "@/lib/auth/tokens";
import { findUserByEmail, setPasswordAndVerify } from "@/lib/auth/users";
import { ACTIVE_ORG_COOKIE, getWorkspace } from "@/lib/auth/workspace";
import { env } from "@/lib/env";
import { serverEnv } from "@/lib/env.server";
import type { FormState } from "@/lib/form-state";
import { sendAccountEmail } from "@/lib/mail";
import { forgotPasswordSchema, loginSchema, safeNextPath, updatePasswordSchema } from "@/lib/validation/auth";

/** `email` echoes the submitted address so the form can keep it after React resets the form. Never the password. */
export type LoginState = FormState & { unverifiedEmail?: string; email?: string };

const BAD_CREDENTIALS = "That email and password don't match an account. Check them and try again.";

/** Role-based landing page: admins get the dashboard; staff land on their main work queue. */
function landingPath(role: MemberRole, permissions: readonly Permission[]): string {
  if (role === "client_admin") return "/app/dashboard";
  const member = { role, permissions };
  if (can(member, "view_enquiries")) return "/app/enquiries";
  if (can(member, "view_calls")) return "/app/calls";
  return "/app/dashboard";
}

const link = (path: string, token: string) => new URL(`${path}?token=${encodeURIComponent(token)}`, env.appUrl).toString();

// --- Login -------------------------------------------------------------------

export async function login(prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "").trim().slice(0, 254);
  return { ...(await attemptLogin(prev, form)), email };
}

async function attemptLogin(_prev: LoginState, form: FormData): Promise<LoginState> {
  const parsed = loginSchema.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return zodFailure(parsed.error);

  let destination: string;
  try {
    const user = await findUserByEmail(parsed.data.email);
    // Same work whether or not the email exists, so timing doesn't reveal accounts.
    const ok = await verifyPassword(parsed.data.password, user?.passwordHash ?? (await getDummyHash()));
    if (!user || !ok) return { status: "error", message: BAD_CREDENTIALS };
    if (!user.emailVerifiedAt) {
      return { status: "error", message: "Please verify your email address first. We can send you a new verification link.", unverifiedEmail: user.email };
    }

    await createSession(user._id);
    await acceptInvitations(user._id);
    await recordSignIn(user._id);

    const ws = await getWorkspace();
    destination = !ws?.member ? "/no-access" : (safeNextPath(form.get("next")) ?? landingPath(ws.member.role, ws.member.permissions));
  } catch (error) {
    return actionFailure(error, "login");
  }
  redirect(destination);
}

export async function resendVerification(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = forgotPasswordSchema.safeParse({ email: form.get("email") });
  if (!parsed.success) return zodFailure(parsed.error);
  try {
    const user = await findUserByEmail(parsed.data.email);
    if (user && !user.emailVerifiedAt) {
      await sendAccountEmail("verify_email", { email: user.email, name: user.fullName }, link("/auth/verify", await issueToken(user._id, "verify_email")));
    }
  } catch (error) {
    console.error("[auth] resend verification failed", error instanceof Error ? error.message : error);
  }
  // Same answer whether or not the account exists.
  return { status: "success", message: "If that account needs verifying, a new link is on its way." };
}

// --- Logout ------------------------------------------------------------------

export async function logout(): Promise<void> {
  try {
    await destroySession();
  } catch (error) {
    console.error("[auth] logout failed", error instanceof Error ? error.message : error);
  }
  (await cookies()).delete(ACTIVE_ORG_COOKIE);
  redirect("/login?signed_out=1");
}

// --- Forgot / choose password -----------------------------------------------

export async function requestPasswordReset(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = forgotPasswordSchema.safeParse({ email: form.get("email") });
  if (!parsed.success) return zodFailure(parsed.error);
  try {
    const user = await findUserByEmail(parsed.data.email);
    if (user) {
      await sendAccountEmail("reset_password", { email: user.email, name: user.fullName }, link("/update-password", await issueToken(user._id, "reset_password")));
    }
  } catch (error) {
    if (!serverEnv.isProduction) console.error("[auth] reset email failed", error instanceof Error ? error.message : error);
    return actionFailure(error, "password reset");
  }
  // Same response whether or not the account exists, so the form can't be used to discover emails.
  return { status: "success", message: parsed.data.email };
}

/**
 * Sets a password from a reset or invitation link. The link proves the
 * person controls the email, so it also verifies it and activates any
 * pending invitations. Every other session for the account is signed out.
 */
export async function updatePassword(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = updatePasswordSchema.safeParse({ password: form.get("password"), confirmPassword: form.get("confirmPassword") });
  if (!parsed.success) return zodFailure(parsed.error);
  const token = String(form.get("token") ?? "");
  try {
    const used = await consumeToken(token, ["reset_password", "invite"]);
    if (!used) return { status: "error", message: "This link has expired or was already used. Request a new one to continue." };
    await setPasswordAndVerify(used.userId, await hashPassword(parsed.data.password));
    await destroyAllSessions(used.userId);
    await acceptInvitations(used.userId);
    await createSession(used.userId);
    await recordSignIn(used.userId);
  } catch (error) {
    return actionFailure(error, "update password");
  }
  redirect("/app/dashboard?password_updated=1");
}

// --- Organization switcher -----------------------------------------------------

/**
 * Opens another organization. The id is only accepted if it is one of the
 * user's own active memberships; anything else is ignored.
 */
export async function switchOrganization(form: FormData): Promise<void> {
  const requested = String(form.get("organizationId") ?? "");
  const ws = await getWorkspace();
  if (!ws) redirect("/login");
  if (ws.memberships.some((m) => m.organization.id === requested)) {
    (await cookies()).set(ACTIVE_ORG_COOKIE, requested, { httpOnly: true, sameSite: "lax", secure: serverEnv.isProduction, path: "/", maxAge: 60 * 60 * 24 * 180 });
  }
  redirect("/app/dashboard");
}
