import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, Trash2 } from "lucide-react";
import { deleteTemplate, updateTemplate } from "@/app/actions/templates";
import { SampleBadge, StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { FormAlert } from "@/components/ui/form";
import { AccessDenied, ErrorState, PageLoading } from "@/components/ui/states";
import { ActionForm } from "@/components/workspace/action-form";
import { TemplateFields } from "@/components/workspace/template-fields";
import { LiveTemplatePreview } from "@/components/workspace/template-preview";
import { hasPermission, requireWorkspace } from "@/lib/auth/workspace";
import { param, idParam, type SearchParams } from "@/lib/data/common";
import { getTemplate } from "@/lib/data/templates";

export const metadata: Metadata = { title: "Edit template" };

export default function Page({ params, searchParams }: PageProps<"/app/whatsapp-templates/[templateId]">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <EditTemplate params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function EditTemplate({ params, searchParams }: { params: Promise<{ templateId: string }>; searchParams: Promise<SearchParams> }) {
  const ws = await requireWorkspace();
  if (!hasPermission(ws, "manage_whatsapp")) return <AccessDenied permission="Manage WhatsApp" />;
  const id = idParam((await params).templateId);
  if (!id) notFound();
  const saved = param(await searchParams, "saved");

  let t: Awaited<ReturnType<typeof getTemplate>>;
  try {
    t = await getTemplate(ws, id);
  } catch (error) {
    console.error("[template]", error instanceof Error ? error.message : error);
    return <ErrorState />;
  }  if (!t) notFound();
  const deletable = ["draft", "paused", "rejected", "submitted"].includes(t.status);

  return (
    <>
      <Link href="/app/whatsapp-templates" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-navy/65 hover:text-navy">
        <ArrowLeft aria-hidden className="size-4" /> WhatsApp Templates
      </Link>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="font-mono text-xl font-bold">{t.name}</h1>
        <StatusBadge kind="template" status={t.status} />
        {t.is_sample ? <SampleBadge /> : null}
      </div>
      {saved ? (
        <div className="mb-4">
          <FormAlert tone="success">Template created.</FormAlert>
        </div>
      ) : null}
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          <Card>
            <CardBody>
              <ActionForm action={updateTemplate}>
                <input type="hidden" name="templateId" value={t.id} />
                <TemplateFields values={t} submitLabel="Save template" />
              </ActionForm>
            </CardBody>
          </Card>
          {deletable ? (
            <Card className="border-red-200">
              <CardHeader title="Delete template" description="Workflows using it will stop sending a follow-up." />
              <CardBody>
                <form action={deleteTemplate}>
                  <input type="hidden" name="templateId" value={t.id} />
                  <ConfirmSubmit variant="danger" message={`Delete the template "${t.name}"?`} pendingLabel="Deleting…">
                    <Trash2 aria-hidden className="size-4" /> Delete template
                  </ConfirmSubmit>
                </form>
              </CardBody>
            </Card>
          ) : null}
        </div>
        <Card className="h-fit lg:sticky lg:top-20">
          <CardHeader title="Preview" />
          <CardBody>
            <LiveTemplatePreview initial={t} />
          </CardBody>
        </Card>
      </div>
    </>
  );
}
