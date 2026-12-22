import { SearchX } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";

/** Also shown for records in another organization: they are indistinguishable from missing ones. */
export default function NotFound() {
  return (
    <div className="mx-auto max-w-lg rounded-xl border border-line bg-white shadow-xs">
      <EmptyState
        icon={SearchX}
        title="We couldn't find that"
        description="It may have been deleted, or it isn't available to your account."
        action={<ButtonLink href="/app/dashboard" variant="secondary">Back to dashboard</ButtonLink>}
      />
    </div>
  );
}
