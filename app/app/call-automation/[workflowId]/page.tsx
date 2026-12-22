import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, Trash2 } from "lucide-react";
import { deleteWorkflow, updateWorkflow } from "@/app/actions/workflows";
import { SampleBadge, StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { FormAlert } from "@/components/ui/form";
import { AccessDenied, ErrorState, PageLoading } from "@/components/ui/states";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { ActionForm } from "@/components/workspace/action-form";
import { WorkflowFields } from "@/components/workspace/workflow-form";
import { hasPermission, requireWorkspace } from "@/lib/auth/workspace";
import { param, idParam, type SearchParams } from "@/lib/data/common";
import { getWorkflow, getWorkflowOptions } from "@/lib/data/workflows";

export const metadata: Metadata = { title: "Edit workflow" };

export default function Page({ params, searchParams }: PageProps<"/app/call-automation/[workflowId]">) {
  return (
    <Suspense fallback={<PageLoading label="Loading workflow…" />}>
      <EditWorkflow params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function EditWorkflow({ params, searchParams }: { params: Promise<{ workflowId: string }>; searchParams: Promise<SearchParams> }) {
  const ws = await requireWorkspace();
  if (!hasPermission(ws, "manage_workflows")) return <AccessDenied permission="Manage workflows" />;
  const id = idParam((await params).workflowId);
  if (!id) notFound();
  const saved = param(await searchParams, "saved");

  let workflow: Awaited<ReturnType<typeof getWorkflow>>;
  let options: Awaited<ReturnType<typeof getWorkflowOptions>>;
  try {
    [workflow, options] = await Promise.all([getWorkflow(ws, id), getWorkflowOptions(ws)]);
  } catch (error) {
    console.error("[workflow]", error);
    return <ErrorState />;
  }
  if (!workflow) notFound();

  return (
    <>
      <Link href="/app/call-automation" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-navy/65 hover:text-navy">
        <ArrowLeft aria-hidden className="size-4" /> Call Automation
      </Link>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">{workflow.name}</h1>
        <StatusBadge kind="workflow" status={workflow.is_active ? "active" : "inactive"} />
        {workflow.is_sample ? <SampleBadge /> : null}
      </div>
      {saved ? (
        <div className="mb-4 max-w-4xl">
          <FormAlert tone="success">Workflow created.</FormAlert>
        </div>
      ) : null}
      <Card className="max-w-4xl">
        <CardBody>
          <ActionForm action={updateWorkflow}>
            <input type="hidden" name="workflowId" value={workflow.id} />
            <WorkflowFields submitLabel="Save workflow" numbers={options.numbers} templates={options.templates} values={workflow} />
          </ActionForm>
        </CardBody>
      </Card>
      <Card className="mt-6 max-w-4xl border-red-200">
        <CardHeader title="Delete workflow" description="Calls already handled keep their history. This can't be undone." />
        <CardBody>
          <form action={deleteWorkflow}>
            <input type="hidden" name="workflowId" value={workflow.id} />
            <ConfirmSubmit variant="danger" pendingLabel="Deleting…" message={`Delete the workflow "${workflow.name}"? This can't be undone.`}>
              <Trash2 aria-hidden className="size-4" /> Delete workflow
            </ConfirmSubmit>
          </form>
        </CardBody>
      </Card>
    </>
  );
}
