import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { createEnquiry } from "@/app/actions/enquiries";
import { Card, CardBody } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { AccessDenied, PageLoading } from "@/components/ui/states";
import { SubmitButton } from "@/components/ui/submit-button";
import { ActionForm } from "@/components/workspace/action-form";
import { EnquiryFields } from "@/components/workspace/enquiry-fields";
import { hasPermission, isAdmin, requireWorkspace } from "@/lib/auth/workspace";
import { getMemberDirectory } from "@/lib/data/common";

export const metadata: Metadata = { title: "New enquiry" };

export default function Page() {
  return (
    <Suspense fallback={<PageLoading />}>
      <NewEnquiry />
    </Suspense>
  );
}

async function NewEnquiry() {
  const ws = await requireWorkspace();
  if (!hasPermission(ws, "manage_enquiries")) return <AccessDenied permission="Manage enquiries" />;
  const admin = isAdmin(ws);
  const directory = admin ? await getMemberDirectory(ws) : null;

  return (
    <>
      <Link href="/app/enquiries" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-navy/65 hover:text-navy">
        <ArrowLeft aria-hidden className="size-4" /> All enquiries
      </Link>
      <PageHeader
        title="New enquiry"
        description={admin ? "Record an enquiry that came in by phone, email or in person." : "The enquiry will be assigned to you."}
      />
      <Card className="max-w-3xl">
        <CardBody>
          <ActionForm action={createEnquiry} className="space-y-5">
            <EnquiryFields
              defaults={{ source: "walk_in", status: "new" }}
              members={directory ? [...directory.entries()].filter(([, m]) => m.status === "active").map(([id, m]) => ({ id, name: m.name })) : undefined}
            />
            <SubmitButton pendingLabel="Creating…">Create enquiry</SubmitButton>
          </ActionForm>
        </CardBody>
      </Card>
    </>
  );
}
