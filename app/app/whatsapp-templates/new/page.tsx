import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { createTemplate } from "@/app/actions/templates";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { AccessDenied, PageLoading } from "@/components/ui/states";
import { ActionForm } from "@/components/workspace/action-form";
import { TemplateFields, type TemplateValues } from "@/components/workspace/template-fields";
import { LiveTemplatePreview } from "@/components/workspace/template-preview";
import { hasPermission, requireWorkspace } from "@/lib/auth/workspace";

export const metadata: Metadata = { title: "New template" };

const BLANK: TemplateValues = {
  name: "",
  category: "utility",
  language: "en_GB",
  header: null,
  body: "Hi {{1}}, thanks for calling. How can we help?",
  footer: null,
  variables: ["customer_name"],
  status: "draft",
};

export default function Page() {
  return (
    <Suspense fallback={<PageLoading />}>
      <NewTemplate />
    </Suspense>
  );
}

async function NewTemplate() {
  const ws = await requireWorkspace();
  if (!hasPermission(ws, "manage_whatsapp")) return <AccessDenied permission="Manage WhatsApp" />;
  return (
    <>
      <Link href="/app/whatsapp-templates" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-navy/65 hover:text-navy">
        <ArrowLeft aria-hidden className="size-4" /> WhatsApp Templates
      </Link>
      <PageHeader title="New template" />
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <Card>
          <CardBody>
            <ActionForm action={createTemplate}>
              <TemplateFields values={BLANK} submitLabel="Create template" />
            </ActionForm>
          </CardBody>
        </Card>
        <Card className="h-fit lg:sticky lg:top-20">
          <CardHeader title="Preview" />
          <CardBody>
            <LiveTemplatePreview initial={BLANK} />
          </CardBody>
        </Card>
      </div>
    </>
  );
}
