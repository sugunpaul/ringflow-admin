import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { updateCall } from "@/app/actions/calls";
import { SampleBadge, StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader, DetailList } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { AccessDenied, EmptyState, ErrorState, PageLoading } from "@/components/ui/states";
import { SubmitButton } from "@/components/ui/submit-button";
import { ActionForm, FieldError } from "@/components/workspace/action-form";
import { hasPermission, isAdmin, requireWorkspace } from "@/lib/auth/workspace";
import { getCall } from "@/lib/data/calls";
import { getMemberDirectory, getOrgTimezone, idParam } from "@/lib/data/common";
import { formatDateTime, formatTime } from "@/lib/dates";
import { formatDuration, formatPhone, titleCase } from "@/lib/utils";

export const metadata: Metadata = { title: "Call details" };

export default function Page({ params }: PageProps<"/app/calls/[callId]">) {
  return (
    <Suspense fallback={<PageLoading label="Loading call…" />}>
      <CallDetail params={params} />
    </Suspense>
  );
}

async function CallDetail({ params }: { params: Promise<{ callId: string }> }) {
  const ws = await requireWorkspace();
  if (!hasPermission(ws, "view_calls")) return <AccessDenied permission="View calls" />;
  const id = idParam((await params).callId);
  if (!id) notFound();

  const tz = await getOrgTimezone(ws);
  let detail: Awaited<ReturnType<typeof getCall>>;
  let directory: Awaited<ReturnType<typeof getMemberDirectory>>;
  try {
    [detail, directory] = await Promise.all([getCall(ws, id), getMemberDirectory(ws)]);
  } catch (error) {
    console.error("[call]", error);
    return <ErrorState />;
  }
  // Not found, another organization's call, or not assigned to this staff member: all look the same.
  if (!detail) notFound();
  const { call, events, consent, enquiries, messages } = detail;
  const admin = isAdmin(ws);
  const canEdit = hasPermission(ws, "manage_calls") && (admin || call.assigned_to === ws.user.id);
  const activeMembers = [...directory.entries()].filter(([, m]) => m.status === "active");

  return (
    <>
      <Link href="/app/calls" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-navy/65 hover:text-navy">
        <ArrowLeft aria-hidden className="size-4" /> All calls
      </Link>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">{call.caller_name ?? "Unknown caller"}</h1>
        <StatusBadge kind="call" status={call.status} />
        {call.is_sample ? <SampleBadge /> : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader title="Call details" />
            <CardBody>
              <DetailList
                items={[
                  { label: "Caller number", value: formatPhone(call.caller_number) },
                  { label: "Business number", value: call.phone_numbers ? `${call.phone_numbers.label} (${formatPhone(call.phone_numbers.e164)})` : "—" },
                  { label: "Direction", value: titleCase(call.direction) },
                  { label: "Started", value: formatDateTime(call.started_at, tz) },
                  { label: "Answered", value: call.answered_at ? formatDateTime(call.answered_at, tz) : "Not answered" },
                  { label: "Ended", value: call.ended_at ? formatDateTime(call.ended_at, tz) : call.status === "in_progress" ? "Still in progress" : "—" },
                  { label: "Duration", value: formatDuration(call.duration_seconds) },
                  { label: "Workflow", value: call.call_workflows?.name ?? "—" },
                  { label: "Assigned to", value: call.assigned_to ? (directory.get(call.assigned_to)?.name ?? "Team member") : "Unassigned" },
                ]}
              />
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Call events" description="What happened during the call" />
            {events.length ? (
              <ol className="relative space-y-4 px-5 py-5">
                {events.map((e, i) => (
                  <li key={e.id} className="relative flex gap-3 pl-1">
                    <span className="relative flex flex-col items-center">
                      <span className="mt-1 size-2.5 rounded-full bg-teal ring-4 ring-teal-50" />
                      {i < events.length - 1 ? <span className="absolute top-4 h-[calc(100%+0.5rem)] w-px bg-line" /> : null}
                    </span>
                    <span>
                      <span className="block text-sm font-medium">{e.label}</span>
                      <span className="block text-xs text-navy/55">
                        {formatTime(e.occurred_at, tz)} · <code className="text-[11px]">{e.event_type}</code>
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <EmptyState title="No events recorded" />
            )}
          </Card>

          <Card>
            <CardHeader title="WhatsApp messages" description="Linked to this call" />
            {messages.length ? (
              <ul className="space-y-3 p-5">
                {messages.map((m) => (
                  <li key={m.id} className={m.direction === "inbound" ? "mr-12" : "ml-12"}>
                    <div className={m.direction === "inbound" ? "rounded-xl rounded-tl-sm bg-navy-50 p-3" : "rounded-xl rounded-tr-sm bg-teal-50 p-3"}>
                      <p className="text-sm">{m.content}</p>
                    </div>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-navy/55">
                      {m.direction === "inbound" ? "Customer" : "Business"} · {formatDateTime(m.created_at, tz)}
                      <StatusBadge kind="message" status={m.status} />
                      {m.failure_reason ? <span className="text-red-700">{m.failure_reason}</span> : null}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No WhatsApp messages" description="No messages you can see are linked to this call." />
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Consent" />
            {consent.length ? (
              <ul className="divide-y divide-line">
                {consent.map((c) => (
                  <li key={c.id} className="px-5 py-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{titleCase(c.channel)} follow-up</span>
                      <StatusBadge kind="consent" status={c.status} />
                    </div>
                    <p className="mt-0.5 text-xs text-navy/55">
                      {titleCase(c.captured_via)} · {formatDateTime(c.captured_at, tz)}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No consent recorded" description="The caller wasn't asked, or didn't respond." />
            )}
          </Card>

          <Card>
            <CardHeader title="Associated enquiries" />
            {enquiries.length ? (
              <ul className="divide-y divide-line">
                {enquiries.map((e) => (
                  <li key={e.id}>
                    <Link href={`/app/enquiries/${e.id}`} className="flex items-center justify-between gap-2 px-5 py-3 hover:bg-navy-50">
                      <span className="text-sm font-medium">{e.customer_name}</span>
                      <StatusBadge kind="enquiry" status={e.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No enquiries" description="No enquiry you can see was created from this call." />
            )}
          </Card>

          {canEdit ? (
            <Card>
              <CardHeader title="Update call" />
              <CardBody>
                <ActionForm action={updateCall} className="space-y-4">
                  <input type="hidden" name="callId" value={call.id} />
                  <Field id="callerName" label="Caller name" optional>
                    <Input id="callerName" defaultValue={call.caller_name ?? ""} maxLength={120} />
                    <FieldError name="callerName" />
                  </Field>
                  {admin ? (
                    <Field id="assignedTo" label="Assigned to">
                      <Select
                        id="assignedTo"
                        defaultValue={call.assigned_to ?? ""}
                        placeholder="Unassigned"
                        options={activeMembers.map(([uid, m]) => ({ value: uid, label: m.name }))}
                      />
                    </Field>
                  ) : null}
                  <Field id="notes" label="Notes" optional>
                    <Textarea id="notes" defaultValue={call.notes ?? ""} maxLength={4000} />
                    <FieldError name="notes" />
                  </Field>
                  <SubmitButton>Save</SubmitButton>
                </ActionForm>
              </CardBody>
            </Card>
          ) : call.notes ? (
            <Card>
              <CardHeader title="Notes" />
              <CardBody>
                <p className="text-sm whitespace-pre-wrap">{call.notes}</p>
              </CardBody>
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}
