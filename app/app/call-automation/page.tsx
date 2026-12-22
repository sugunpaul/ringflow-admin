import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Clock, MessageCircle, PhoneForwarded, Plus, Workflow } from "lucide-react";
import { setWorkflowActive } from "@/app/actions/workflows";
import { Badge, SampleBadge, StatusBadge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { AccessDenied, EmptyState, ErrorState, PageLoading } from "@/components/ui/states";
import { SubmitButton } from "@/components/ui/submit-button";
import { SampleDataBanner } from "@/components/workspace/sample-data-banner";
import { hasPermission, requireWorkspace } from "@/lib/auth/workspace";
import { getOrgTimezone } from "@/lib/data/common";
import { listWorkflows } from "@/lib/data/workflows";
import { formatDateTime } from "@/lib/dates";
import { HOURS_MODES, ROUTING_STRATEGIES } from "@/lib/validation/workflow";

export const metadata: Metadata = { title: "Call Automation" };

export default function Page() {
  return (
    <Suspense fallback={<PageLoading label="Loading workflows…" />}>
      <Workflows />
    </Suspense>
  );
}

async function Workflows() {
  const ws = await requireWorkspace();
  if (!hasPermission(ws, "manage_workflows")) return <AccessDenied permission="Manage workflows" />;
  let rows: Awaited<ReturnType<typeof listWorkflows>>;
  let tz: string;
  try {
    [rows, tz] = await Promise.all([listWorkflows(ws), getOrgTimezone(ws)]);
  } catch (error) {
    console.error("[workflows]", error);
    return <ErrorState />;
  }

  return (
    <>
      <PageHeader
        title="Call Automation"
        description="Decide how calls are answered, routed and followed up. Workflows are checked in priority order."
        actions={
          <ButtonLink href="/app/call-automation/new">
            <Plus aria-hidden className="size-4" /> New workflow
          </ButtonLink>
        }
      />
      {ws.org.isSample ? <SampleDataBanner /> : null}
      <div className="mb-5">
        <Badge tone="warning">Preview: workflows are saved but don&apos;t run until a call provider is connected</Badge>
      </div>

      {rows.length === 0 ? (
        <Card>
          <EmptyState
            icon={Workflow}
            title="No workflows yet"
            description="Create your first workflow to greet callers and follow up missed calls on WhatsApp."
            action={<ButtonLink href="/app/call-automation/new">Create a workflow</ButtonLink>}
          />
        </Card>
      ) : (
        <ul className="space-y-4">
          {rows.map((w) => (
            <li key={w.id}>
              <Card as="article" className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-navy-50 px-1.5 py-0.5 text-xs font-semibold text-navy/60 tabular-nums">#{w.priority}</span>
                      <Link href={`/app/call-automation/${w.id}`} className="font-display text-lg font-semibold hover:text-teal-700 hover:underline">
                        {w.name}
                      </Link>
                      <StatusBadge kind="workflow" status={w.is_active ? "active" : "inactive"} />
                      {w.is_sample ? <SampleBadge /> : null}
                    </div>
                    {w.description ? <p className="mt-1 text-sm text-navy/65">{w.description}</p> : null}
                    <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-navy/65">
                      <li className="flex items-center gap-1.5">
                        <Clock aria-hidden className="size-3.5" />
                        {HOURS_MODES.find((m) => m.value === w.config.business_hours.mode)?.label}
                      </li>
                      <li className="flex items-center gap-1.5">
                        <PhoneForwarded aria-hidden className="size-3.5" />
                        {ROUTING_STRATEGIES.find((s) => s.value === w.config.routing.strategy)?.label}
                      </li>
                      <li className="flex items-center gap-1.5">
                        <MessageCircle aria-hidden className="size-3.5" />
                        {w.config.missed_call.send_whatsapp ? `Missed calls get "${w.config.missed_call.template_name}"` : "No WhatsApp follow-up"}
                      </li>
                    </ul>
                    <p className="mt-2 text-xs text-navy/45">
                      {w.phone_numbers ? `${w.phone_numbers.label} · ` : "All numbers · "}Updated {formatDateTime(w.updated_at, tz)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <form action={setWorkflowActive}>
                      <input type="hidden" name="workflowId" value={w.id} />
                      <input type="hidden" name="active" value={w.is_active ? "false" : "true"} />
                      <SubmitButton variant="secondary" size="sm" pendingLabel="…">
                        {w.is_active ? "Deactivate" : "Activate"}
                      </SubmitButton>
                    </form>
                    <ButtonLink href={`/app/call-automation/${w.id}`} variant="ghost" size="sm">
                      Edit
                    </ButtonLink>
                  </div>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
