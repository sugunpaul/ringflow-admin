import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, Headset } from "lucide-react";
import { replyToTicket, updateTicket } from "@/app/actions/support";
import { SampleBadge, StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader, DetailList } from "@/components/ui/card";
import { Field, Select, Textarea } from "@/components/ui/form";
import { ErrorState, PageLoading } from "@/components/ui/states";
import { SubmitButton } from "@/components/ui/submit-button";
import { ActionForm, FieldError } from "@/components/workspace/action-form";
import { requireWorkspace } from "@/lib/auth/workspace";
import { getOrgTimezone, idParam } from "@/lib/data/common";
import { formatDateTime } from "@/lib/dates";
import { getTicket } from "@/lib/data/support";
import { cn, initials, titleCase } from "@/lib/utils";
import { TICKET_PRIORITIES } from "@/lib/validation/support";

export const metadata: Metadata = { title: "Support ticket" };

export default function Page({ params }: PageProps<"/app/support/[ticketId]">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <Ticket params={params} />
    </Suspense>
  );
}

async function Ticket({ params }: { params: Promise<{ ticketId: string }> }) {
  const ws = await requireWorkspace();
  const id = idParam((await params).ticketId);
  if (!id) notFound();
  let found: Awaited<ReturnType<typeof getTicket>>;
  let tz: string;
  try {
    [found, tz] = await Promise.all([getTicket(ws, id), getOrgTimezone(ws)]);
  } catch (error) {
    console.error("[ticket]", error instanceof Error ? error.message : error);
    return <ErrorState />;
  }
  if (!found) notFound();
  const { ticket: t, replies } = found;
  const closed = t.status === "closed";

  return (
    <>
      <Link href="/app/support" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-navy/65 hover:text-navy">
        <ArrowLeft aria-hidden className="size-4" /> Support
      </Link>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">
          <span className="text-navy/50">#{t.number}</span> {t.subject}
        </h1>
        <StatusBadge kind="ticket" status={t.status} />
        <StatusBadge kind="priority" status={t.priority} />
        {t.is_sample ? <SampleBadge /> : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-4">
          <Card>
            <CardBody>
              <p className="mb-2 text-xs text-navy/55">Opened {formatDateTime(t.created_at, tz)}</p>
              <p className="text-sm whitespace-pre-wrap">{t.description}</p>
            </CardBody>
          </Card>
          <ol className="space-y-3" aria-label="Conversation">
            {replies.map((r) => {
              const support = r.author_type === "support";
              return (
                <li key={r.id} className={cn("flex gap-3", support ? "" : "flex-row-reverse")}>
                  <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-bold", support ? "bg-teal-100 text-teal-800" : "bg-navy-100")}>
                    {support ? <Headset aria-hidden className="size-4" /> : initials(r.author_name || "You")}
                  </span>
                  <div className={cn("max-w-[85%] rounded-xl border px-4 py-3", support ? "border-teal-100 bg-teal-50" : "border-line bg-white")}>
                    <p className="mb-1 text-xs text-navy/55">
                      <strong className="font-semibold text-navy">{support ? "RingFlow Support" : r.author_name || "Your team"}</strong> · {formatDateTime(r.created_at, tz)}
                    </p>
                    <p className="text-sm whitespace-pre-wrap">{r.body}</p>
                  </div>
                </li>
              );
            })}
          </ol>
          <Card>
            <CardBody>
              <ActionForm action={replyToTicket} resetOnSuccess className="space-y-3">
                <input type="hidden" name="ticketId" value={t.id} />
                <Field id="body" label="Reply" hint={closed ? "This ticket is closed. Reopen it if you need more help." : undefined}>
                  <Textarea id="body" rows={4} maxLength={5000} required />
                  <FieldError name="body" />
                </Field>
                <SubmitButton pendingLabel="Sending…">Send reply</SubmitButton>
              </ActionForm>
            </CardBody>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Details" />
            <CardBody>
              <DetailList
                items={[
                  { label: "Category", value: titleCase(t.category) },
                  { label: "Status", value: <StatusBadge kind="ticket" status={t.status} /> },
                  { label: "Last updated", value: formatDateTime(t.updated_at, tz) },
                ]}
              />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Update ticket" />
            <CardBody>
              <ActionForm action={updateTicket} className="space-y-3">
                <input type="hidden" name="ticketId" value={t.id} />
                <Field id="priority" label="Priority">
                  <Select id="priority" defaultValue={t.priority} options={TICKET_PRIORITIES.map((p) => ({ value: p, label: titleCase(p) }))} />
                </Field>
                <Field id="status" label="Status">
                  <Select
                    id="status"
                    defaultValue="keep"
                    options={[
                      { value: "keep", label: `Keep: ${titleCase(t.status)}` },
                      closed ? { value: "open", label: "Reopen ticket" } : { value: "closed", label: "Close ticket" },
                    ]}
                  />
                </Field>
                <SubmitButton variant="secondary">Save</SubmitButton>
              </ActionForm>
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
