import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, PhoneCall } from "lucide-react";
import { updateEnquiry } from "@/app/actions/enquiries";
import { SampleBadge, StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader, DetailList } from "@/components/ui/card";
import { AccessDenied, EmptyState, ErrorState, PageLoading } from "@/components/ui/states";
import { SubmitButton } from "@/components/ui/submit-button";
import { ActionForm } from "@/components/workspace/action-form";
import { EnquiryFields } from "@/components/workspace/enquiry-fields";
import { hasPermission, isAdmin, requireWorkspace } from "@/lib/auth/workspace";
import { getMemberDirectory, getOrgTimezone, idParam } from "@/lib/data/common";
import { getEnquiry } from "@/lib/data/enquiries";
import { formatDateTime, formatDay } from "@/lib/dates";
import { formatPhone, titleCase } from "@/lib/utils";

export const metadata: Metadata = { title: "Enquiry" };

export default function Page({ params }: PageProps<"/app/enquiries/[enquiryId]">) {
  return (
    <Suspense fallback={<PageLoading label="Loading enquiry…" />}>
      <EnquiryDetail params={params} />
    </Suspense>
  );
}

async function EnquiryDetail({ params }: { params: Promise<{ enquiryId: string }> }) {
  const ws = await requireWorkspace();
  if (!hasPermission(ws, "view_enquiries")) return <AccessDenied permission="View enquiries" />;
  const id = idParam((await params).enquiryId);
  if (!id) notFound();

  const tz = await getOrgTimezone(ws);
  let detail: Awaited<ReturnType<typeof getEnquiry>>;
  let directory: Awaited<ReturnType<typeof getMemberDirectory>>;
  try {
    [detail, directory] = await Promise.all([getEnquiry(ws, id), getMemberDirectory(ws)]);
  } catch (error) {
    console.error("[enquiry]", error);
    return <ErrorState />;
  }
  if (!detail) notFound();
  const { enquiry: e, messages, consent, history } = detail;
  const admin = isAdmin(ws);
  const canEdit = hasPermission(ws, "manage_enquiries") && (admin || e.assigned_to === ws.user.id);

  return (
    <>
      <Link href="/app/enquiries" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-navy/65 hover:text-navy">
        <ArrowLeft aria-hidden className="size-4" /> All enquiries
      </Link>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">{e.customer_name}</h1>
        <StatusBadge kind="enquiry" status={e.status} />
        {e.is_sample ? <SampleBadge /> : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {canEdit ? (
            <Card>
              <CardHeader title="Update enquiry" description={admin ? undefined : "You can update enquiries assigned to you."} />
              <CardBody>
                <ActionForm action={updateEnquiry} className="space-y-5">
                  <input type="hidden" name="enquiryId" value={e.id} />
                  <EnquiryFields
                    defaults={e}
                    members={admin ? [...directory.entries()].filter(([, m]) => m.status === "active").map(([uid, m]) => ({ id: uid, name: m.name })) : undefined}
                  />
                  <SubmitButton>Save enquiry</SubmitButton>
                </ActionForm>
              </CardBody>
            </Card>
          ) : (
            <Card>
              <CardHeader title="Enquiry" />
              <CardBody>
                <DetailList
                  items={[
                    { label: "Phone", value: formatPhone(e.phone) },
                    { label: "Email", value: e.email ?? "—" },
                    { label: "Source", value: titleCase(e.source) },
                    { label: "Follow-up date", value: e.follow_up_date ? formatDay(e.follow_up_date) : "—" },
                    { label: "Notes", value: <span className="whitespace-pre-wrap">{e.notes ?? "—"}</span> },
                  ]}
                />
              </CardBody>
            </Card>
          )}

          <Card>
            <CardHeader title="WhatsApp conversation" />
            {messages.length ? (
              <ul className="space-y-3 p-5">
                {messages.map((m) => (
                  <li key={m.id} className={m.direction === "inbound" ? "mr-12" : "ml-12"}>
                    <div className={m.direction === "inbound" ? "rounded-xl rounded-tl-sm bg-navy-50 p-3" : "rounded-xl rounded-tr-sm bg-teal-50 p-3"}>
                      <p className="text-sm">{m.content}</p>
                    </div>
                    <p className="mt-1 flex items-center gap-2 text-xs text-navy/55">
                      {m.direction === "inbound" ? "Customer" : "Business"} · {formatDateTime(m.created_at, tz)}
                      <StatusBadge kind="message" status={m.status} />
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No WhatsApp messages" description="No messages are linked to this enquiry yet." />
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Summary" />
            <CardBody>
              <DetailList
                items={[
                  { label: "Received", value: formatDateTime(e.created_at, tz) },
                  { label: "Last updated", value: formatDateTime(e.updated_at, tz) },
                  { label: "Assigned staff", value: e.assigned_to ? (directory.get(e.assigned_to)?.name ?? "Team member") : "Unassigned" },
                  {
                    label: "Consent",
                    value: consent.length ? <StatusBadge kind="consent" status={consent.at(-1)!.status} /> : "Not recorded",
                  },
                ]}
              />
              {e.call_id && hasPermission(ws, "view_calls") ? (
                <Link href={`/app/calls/${e.call_id}`} className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 hover:underline">
                  <PhoneCall aria-hidden className="size-4" /> View the original call
                </Link>
              ) : null}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Activity" />
            {history.length ? (
              <ul className="divide-y divide-line">
                {history.map((h) => (
                  <li key={h.id} className="px-5 py-3 text-sm">
                    <p className="font-medium">
                      {h.actor_id ? (directory.get(h.actor_id)?.name ?? "Team member") : "System"}{" "}
                      <span className="font-normal text-navy/65">{h.action.endsWith("insert") ? "created this enquiry" : "updated"}</span>
                    </p>
                    {h.details?.changed?.length ? (
                      <p className="text-xs text-navy/55">{h.details.changed.map(titleCase).join(", ")}</p>
                    ) : null}
                    <p className="text-xs text-navy/45">{formatDateTime(h.created_at, tz)}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No changes yet" />
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
