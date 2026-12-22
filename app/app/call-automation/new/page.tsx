import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { createWorkflow } from "@/app/actions/workflows";
import { Card, CardBody } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { AccessDenied, PageLoading } from "@/components/ui/states";
import { ActionForm } from "@/components/workspace/action-form";
import { WorkflowFields } from "@/components/workspace/workflow-form";
import { hasPermission, requireWorkspace } from "@/lib/auth/workspace";
import { getWorkflowOptions } from "@/lib/data/workflows";
import { DEFAULT_WORKFLOW_CONFIG } from "@/lib/validation/workflow";

export const metadata: Metadata = { title: "New workflow" };

export default function Page() {
  return (
    <Suspense fallback={<PageLoading />}>
      <NewWorkflow />
    </Suspense>
  );
}

async function NewWorkflow() {
  const ws = await requireWorkspace();
  if (!hasPermission(ws, "manage_workflows")) return <AccessDenied permission="Manage workflows" />;
  const options = await getWorkflowOptions(ws);
  const approved = options.templates.find((t) => t.status === "approved")?.name ?? "";
  return (
    <>
      <Link href="/app/call-automation" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-navy/65 hover:text-navy">
        <ArrowLeft aria-hidden className="size-4" /> Call Automation
      </Link>
      <PageHeader title="New workflow" description="New workflows start inactive so you can review them first." />
      <Card className="max-w-4xl">
        <CardBody>
          <ActionForm action={createWorkflow}>
            <WorkflowFields
              submitLabel="Create workflow"
              numbers={options.numbers}
              templates={options.templates}
              values={{
                name: "",
                description: "",
                is_active: false,
                priority: 100,
                phone_number_id: null,
                config: { ...DEFAULT_WORKFLOW_CONFIG, missed_call: { ...DEFAULT_WORKFLOW_CONFIG.missed_call, template_name: approved } },
              }}
            />
          </ActionForm>
        </CardBody>
      </Card>
    </>
  );
}
