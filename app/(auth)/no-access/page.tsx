import type { Metadata } from "next";
import { LogOut } from "lucide-react";
import { logout } from "@/app/actions/auth";
import { AuthHeading } from "@/components/auth/auth-forms";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "No workspace access" };

export default function Page() {
  return (
    <>
      <AuthHeading
        title="No workspace yet"
        description="Your account isn't an active member of any organization. Ask your Client Admin to invite you, or to reactivate your membership."
      />
      <form action={logout}>
        <Button type="submit" variant="secondary" className="w-full">
          <LogOut aria-hidden className="size-4" /> Log out
        </Button>
      </form>
    </>
  );
}
