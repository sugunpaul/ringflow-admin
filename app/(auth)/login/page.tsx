import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "@/components/auth/auth-forms";
import { FormAlert } from "@/components/ui/form";
import { isDatabaseConfigured } from "@/lib/db/mongodb";
import { safeNextPath } from "@/lib/validation/auth";

export const metadata: Metadata = { title: "Log in" };

export default function Page({ searchParams }: PageProps<"/login">) {
  return (
    <Suspense fallback={<LoginForm />}>
      <Login searchParams={searchParams} />
    </Suspense>
  );
}

async function Login({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const params = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const notice = !isDatabaseConfigured
    ? undefined
    : one(params.error) === "link"
      ? ({ tone: "error", text: "That link has expired or was already used. Request a new one or log in." } as const)
      : one(params.verified)
        ? ({ tone: "success", text: "Your email address is verified. You can log in now." } as const)
        : one(params.signed_out)
          ? ({ tone: "info", text: "You've been logged out." } as const)
          : undefined;
  return (
    <>
      {!isDatabaseConfigured ? (
        <div className="mb-6">
          <FormAlert tone="error">
            The workspace isn&apos;t connected to its database yet. Set <code>MONGODB_URI</code> in <code>.env.local</code>, or run{" "}
            <code>npm run db:local</code> for a local demo database.
          </FormAlert>
        </div>
      ) : null}
      <LoginForm next={safeNextPath(one(params.next)) ?? undefined} notice={notice} />
    </>
  );
}
