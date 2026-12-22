import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthHeading, UpdatePasswordForm } from "@/components/auth/auth-forms";
import { FormAlert } from "@/components/ui/form";
import { peekToken } from "@/lib/auth/tokens";

export const metadata: Metadata = { title: "Choose a password" };

// Reached from an invitation or password-reset email: /update-password?token=…
export default function Page({ searchParams }: PageProps<"/update-password">) {
  return (
    <Suspense fallback={<AuthHeading title="Choose a password" />}>
      <ChoosePassword searchParams={searchParams} />
    </Suspense>
  );
}

async function ChoosePassword({ searchParams }: { searchParams: PageProps<"/update-password">["searchParams"] }) {
  const raw = (await searchParams).token;
  const token = Array.isArray(raw) ? raw[0] : raw;
  const usable = await peekToken(token, ["reset_password", "invite"]).catch(() => null);
  if (!token || !usable) {
    return (
      <>
        <AuthHeading title="This link has expired" />
        <FormAlert tone="error">The link has expired or was already used. Request a new one to continue.</FormAlert>
        <Link href="/forgot-password" className="mt-6 inline-block text-sm font-semibold text-navy underline underline-offset-2">
          Request a new link
        </Link>
      </>
    );
  }
  return <UpdatePasswordForm token={token} invite={usable.purpose === "invite"} />;
}
