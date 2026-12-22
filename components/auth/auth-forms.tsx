"use client";

import Link from "next/link";
import { useActionState } from "react";
import { login, requestPasswordReset, resendVerification, updatePassword, type LoginState } from "@/app/actions/auth";
import { Field, FormAlert, Input } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { IDLE, type FormState } from "@/lib/form-state";

export function AuthHeading({ title, description }: { title: string; description?: React.ReactNode }) {
  return (
    <div className="mb-8">
      <h1 className="text-3xl font-bold">{title}</h1>
      {description ? <p className="mt-2 text-navy/65">{description}</p> : null}
    </div>
  );
}

const err = (s: FormState, key: string) => (s.status === "error" ? s.fieldErrors?.[key] : undefined);

export function LoginForm({ next, notice }: { next?: string; notice?: { tone: "info" | "error" | "success"; text: string } }) {
  const [state, action] = useActionState<LoginState, FormData>(login, IDLE);
  return (
    <>
      <AuthHeading title="Log in to your workspace" description="For Client Admins and staff of RingFlow businesses." />
      <form action={action} noValidate className="space-y-5">
        {state.status === "error" ? <FormAlert tone="error">{state.message}</FormAlert> : notice ? <FormAlert tone={notice.tone}>{notice.text}</FormAlert> : null}
        <input type="hidden" name="next" value={next ?? ""} />
        <Field id="email" label="Email" error={err(state, "email")}>
          <Input id="email" type="email" autoComplete="email" inputMode="email" required defaultValue={state.email} error={err(state, "email")} />
        </Field>
        <Field id="password" label="Password" error={err(state, "password")}>
          <Input id="password" type="password" autoComplete="current-password" required error={err(state, "password")} />
        </Field>
        <div className="flex justify-end">
          <Link href="/forgot-password" className="text-sm font-medium text-navy/70 hover:text-navy hover:underline">
            Forgot password?
          </Link>
        </div>
        <SubmitButton size="lg" className="w-full" pendingLabel="Logging in…">
          Log in
        </SubmitButton>
      </form>
      {state.status === "error" && "unverifiedEmail" in state && state.unverifiedEmail ? (
        <ResendVerification email={state.unverifiedEmail} />
      ) : null}
    </>
  );
}

function ResendVerification({ email }: { email: string }) {
  const [state, action] = useActionState(resendVerification, IDLE);
  return (
    <form action={action} className="mt-4 space-y-3">
      <input type="hidden" name="email" value={email} />
      {state.status === "success" ? <FormAlert tone="success">{state.message}</FormAlert> : null}
      <SubmitButton variant="secondary" className="w-full" pendingLabel="Sending…">
        Resend verification email
      </SubmitButton>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [state, action] = useActionState(requestPasswordReset, IDLE);
  if (state.status === "success") {
    return (
      <>
        <AuthHeading title="Check your email" />
        <FormAlert tone="success">
          If an account exists for <strong>{state.message}</strong>, we&apos;ve sent a link to reset your password. It expires in one hour.
        </FormAlert>
        <Link href="/login" className="mt-6 inline-block text-sm font-semibold text-navy underline underline-offset-2">
          Back to log in
        </Link>
      </>
    );
  }
  return (
    <>
      <AuthHeading title="Reset your password" description="Enter the email you use for RingFlow and we'll send you a reset link." />
      <form action={action} noValidate className="space-y-5">
        {state.status === "error" ? <FormAlert tone="error">{state.message}</FormAlert> : null}
        <Field id="email" label="Email" error={err(state, "email")}>
          <Input id="email" type="email" autoComplete="email" required error={err(state, "email")} />
        </Field>
        <SubmitButton size="lg" className="w-full" pendingLabel="Sending…">
          Send reset link
        </SubmitButton>
        <p className="text-center text-sm">
          <Link href="/login" className="font-medium text-navy/70 hover:text-navy hover:underline">
            Back to log in
          </Link>
        </p>
      </form>
    </>
  );
}

export function UpdatePasswordForm({ token, invite = false }: { token: string; invite?: boolean }) {
  const [state, action] = useActionState(updatePassword, IDLE);
  return (
    <>
      <AuthHeading
        title={invite ? "Welcome to RingFlow" : "Choose a new password"}
        description={`${invite ? "Choose a password to join your team. " : ""}Use at least 8 characters, with a letter and a number.`}
      />
      <form action={action} noValidate className="space-y-5">
        {state.status === "error" ? <FormAlert tone="error">{state.message}</FormAlert> : null}
        <input type="hidden" name="token" value={token} />
        <Field id="password" label="New password" error={err(state, "password")}>
          <Input id="password" type="password" autoComplete="new-password" required error={err(state, "password")} />
        </Field>
        <Field id="confirmPassword" label="Confirm password" error={err(state, "confirmPassword")}>
          <Input id="confirmPassword" type="password" autoComplete="new-password" required error={err(state, "confirmPassword")} />
        </Field>
        <SubmitButton size="lg" className="w-full" pendingLabel="Saving…">
          Save password
        </SubmitButton>
      </form>
    </>
  );
}
